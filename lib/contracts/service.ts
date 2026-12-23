import "server-only";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import {
  applications,
  contacts,
  contractTemplates,
  generatedDocuments,
  projects,
  tradeNames,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { fullName } from "@/lib/crm/name";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { readFileContent, saveFile } from "@/lib/files/service";
import { formatMoney, todayInAmsterdam } from "@/lib/format";
import { type DocLanguage, docTranslator, formatDocDate } from "@/lib/i18n/documents";
import { billTo, readParty, readSeller } from "@/lib/invoices/party";
import { typedFileName } from "@/lib/files/types";
import { renderContract } from "@/lib/pdf/contract";
import { printable, unprintable } from "@/lib/pdf/theme";
import type { ContractTemplateValues, ContractValues } from "./schemas";
import { signatureProvider } from "./signing";
import { type ContractField, mergeText, parseBlocks } from "./text";

export const listContractTemplates = () =>
  db
    .select({ template: contractTemplates, tradeName: tradeNames.name })
    .from(contractTemplates)
    .leftJoin(tradeNames, eq(tradeNames.id, contractTemplates.tradeNameId))
    .orderBy(desc(contractTemplates.active), asc(contractTemplates.name));

export async function getContractTemplate(id: string) {
  const [row] = await db.select().from(contractTemplates).where(eq(contractTemplates.id, id));
  return row ?? null;
}

export async function saveContractTemplate(v: ContractTemplateValues, userId: string) {
  const { id, ...values } = v;
  return db.transaction(async (tx) => {
    const [before] = id
      ? await tx.select().from(contractTemplates).where(eq(contractTemplates.id, id)).for("update")
      : [];
    if (id && !before) throw new UserError("common.notFound");
    const [after] = before
      ? await tx
          .update(contractTemplates)
          .set(values)
          .where(eq(contractTemplates.id, before.id))
          .returning()
      : await tx.insert(contractTemplates).values(values).returning();
    await recordAudit(
      {
        userId,
        action: before ? "update" : "create",
        entityType: "contract_template",
        entityId: after.id,
        before,
        after,
      },
      tx,
    );
    return after.id;
  });
}

/** What each field says for a project, in the language of the contract. */
export async function contractValues(
  projectId: string,
  lang: DocLanguage,
): Promise<Partial<Record<ContractField, string>>> {
  const [p] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), isNull(projects.deletedAt)));
  if (!p) throw new UserError("common.notFound");
  const [student] = await db
    .select({ contact: contacts })
    .from(applications)
    .innerJoin(contacts, eq(contacts.id, applications.studentContactId))
    .where(and(eq(applications.projectId, projectId), isNull(applications.deletedAt)))
    .limit(1);
  const [own] = p.customerContactId
    ? await db.select().from(contacts).where(eq(contacts.id, p.customerContactId))
    : [];
  const pupil = student?.contact ?? (own?.kind === "student" ? own : undefined);
  const customer = await readParty(db, await billTo(db, p));
  const seller = (await readSeller(db, p.tradeNameId)).snapshot;
  const address = (x: { addressLines: string[]; country?: string }) =>
    [...x.addressLines, x.country].filter(Boolean).join(", ");
  const date = (d: string | null | undefined) => (d ? formatDocDate(d, lang) : undefined);
  return {
    "customer.name": customer.snapshot.name,
    // The country alone is no address.
    "customer.address": customer.snapshot.addressLines.length
      ? address(customer.snapshot)
      : undefined,
    "customer.email": customer.snapshot.email,
    "customer.vatNumber": customer.snapshot.vatNumber,
    "student.name": pupil ? fullName(pupil) : undefined,
    "student.dateOfBirth": date(pupil?.dateOfBirth),
    "project.name": p.name,
    "project.price": p.fixedPriceCents === null ? undefined : formatMoney(p.fixedPriceCents),
    "project.startDate": date(p.startDate),
    "project.endDate": date(p.endDate),
    "company.legalName": seller.legalName,
    "company.tradeName": seller.tradeName,
    "company.address": seller.addressLines.length ? address(seller) : undefined,
    "company.kvkNumber": seller.kvkNumber,
    "company.vatNumber": seller.vatNumber,
    "company.iban": seller.iban,
    today: date(todayInAmsterdam()),
  };
}

export async function fillContract(templateId: string, projectId: string) {
  const template = await getContractTemplate(templateId);
  if (!template) throw new UserError("common.notFound");
  const values = await contractValues(projectId, template.language);
  return { template, ...mergeText(template.body, values) };
}

/** Makes the PDF from the text as it was checked, and files it with the project. */
export async function createContract(v: ContractValues, userId: string): Promise<string> {
  const template = await getContractTemplate(v.templateId);
  const [p] = await db
    .select({ project: projects, tradeName: tradeNames })
    .from(projects)
    .innerJoin(tradeNames, eq(tradeNames.id, projects.tradeNameId))
    .where(and(eq(projects.id, v.projectId), isNull(projects.deletedAt)));
  if (!template || !p) throw new UserError("common.notFound");
  const title = printable(v.title);
  const text = printable(v.text);
  for (const [field, value] of Object.entries({ title, text })) {
    const bad = await unprintable(p.tradeName.brand, value);
    if (bad.length)
      throw new UserError("contracts.errors.characters", field, {
        list: bad.slice(0, 10).join(" "),
      });
  }
  const t = docTranslator(template.language);
  const data = await renderContract({
    brand: p.tradeName.brand,
    lang: template.language,
    title,
    blocks: parseBlocks(text),
    footer: p.tradeName.name,
    pageLabel: (page, pages) => t("page", { page, pages }),
  });
  return db.transaction(async (tx) => {
    const file = await saveFile(
      {
        name: typedFileName(`${title}.pdf`),
        data: new Uint8Array(data),
        contentType: "application/pdf",
        entityType: "contract",
        entityId: v.projectId,
        userId,
      },
      tx,
    );
    const [doc] = await tx
      .insert(generatedDocuments)
      .values({
        templateId: template.id,
        projectId: v.projectId,
        fileId: file.id,
        mergeData: { title, text },
        createdBy: userId,
      })
      .returning();
    await recordAudit(
      {
        userId,
        action: "create",
        entityType: "contract",
        entityId: doc.id,
        after: { fileId: file.id, projectId: v.projectId, templateId: template.id },
      },
      tx,
    );
    return file.id;
  });
}

// --- E-signing (hook, see ./signing) -----------------------------------------
export async function requestSignature(
  documentId: string,
  signer: { name: string; email: string },
) {
  const provider = signatureProvider();
  if (!provider) throw new UserError("contracts.errors.noSigning");
  const [doc] = await db
    .select()
    .from(generatedDocuments)
    .where(eq(generatedDocuments.id, documentId));
  const content = doc ? await readFileContent(doc.fileId) : null;
  if (!content) throw new UserError("common.notFound");
  const { ref } = await provider.request({
    title: content.file.originalName,
    pdf: new Uint8Array(content.data),
    signer,
  });
  await db
    .update(generatedDocuments)
    .set({ signatureStatus: "pending", signatureProvider: provider.name, signatureRef: ref })
    .where(eq(generatedDocuments.id, documentId));
}
export const setSignatureStatus = (provider: string, ref: string, status: "signed" | "declined") =>
  db
    .update(generatedDocuments)
    .set({ signatureStatus: status })
    .where(
      and(
        eq(generatedDocuments.signatureProvider, provider),
        eq(generatedDocuments.signatureRef, ref),
      ),
    );
