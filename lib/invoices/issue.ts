import "server-only";
import { and, eq, isNull, ne } from "drizzle-orm";
import { invoiceLines, invoices, quotes, type VatBreakdownRow } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { missingInvoiceFields } from "@/lib/company/completeness";
import { addDays } from "@/lib/dates";
import { db, type Tx } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { readFileContent, saveFile } from "@/lib/files/service";
import { todayInAmsterdam } from "@/lib/format";
import { localText } from "@/lib/i18n/local-text";
import { type DocumentModel, renderDocument } from "@/lib/pdf/document";
import { retainUntil } from "@/lib/files/retention";
import { getSetting } from "@/lib/settings";
import { sumLines } from "@/lib/vat";
import type { InvoiceRow } from "./balances";
import { creditOverrun, documentProblems, type Problem, settleVat } from "./check";
import { formatDocumentNumber, takeNextNumber } from "./numbering";
import { legalNotesFor, readParty, readSeller, vatContext } from "./party";
import { priceLines } from "./lines";
import { syncInvoice } from "./payments";
import { linesOf, lockDraft, releaseSources, ruleFor, writeLines } from "./service";

/** The other issued credit notes of an invoice. */
const notesOf = (tx: Tx | typeof db, invoiceId: string, except: string) =>
  tx
    .select()
    .from(invoices)
    .where(
      and(
        eq(invoices.creditedInvoiceId, invoiceId),
        ne(invoices.status, "draft"),
        ne(invoices.id, except),
        isNull(invoices.deletedAt),
      ),
    );

/**
 * A draft as it would be issued today: parties, VAT and totals worked out from
 * the current settings, and what is still missing.
 */
export async function prepare(tx: Tx, inv: InvoiceRow, today: string) {
  const seller = await readSeller(tx, inv.tradeNameId);
  const customer = await readParty(tx, inv);
  const vat = await vatContext(tx, today, inv.language);
  const stored = await linesOf(tx, inv.id);
  let { lines, totals } = priceLines(
    stored.map((l) => ({ ...l, quantity: Number(l.quantity) })),
    await ruleFor(tx, inv, today),
  );
  let legalNotes = legalNotesFor(lines, vat);
  let snapshot = customer.snapshot;
  let vatScheme = vat.kor ? ("kor" as const) : ("standard" as const);
  let corrects: DocumentModel["corrects"] = null;
  const problems: Problem[] = documentProblems({
    kind: inv.kind,
    companyMissing: missingInvoiceFields(seller.company),
    customer: customer.fields,
    serviceDateFrom: inv.serviceDateFrom,
    lines,
    totalInclCents: totals.totalInclCents,
    kor: vat.kor,
    texts: vat.texts,
  });
  if (inv.creditedInvoiceId) {
    const [original] = await tx
      .select()
      .from(invoices)
      .where(eq(invoices.id, inv.creditedInvoiceId));
    // It corrects a document that exists: same customer, same legal notes, same scheme.
    snapshot = original.customerSnapshot ?? snapshot;
    legalNotes = original.legalNotes;
    vatScheme = original.vatScheme;
    corrects = { number: original.number!, date: original.issueDate! };
    const others = (await notesOf(tx, original.id, inv.id)).map((n) => n.vatBreakdown);
    const own = new Set<Problem>(["company", "lines", "creditTotal"]);
    for (let i = problems.length - 1; i >= 0; i--) if (!own.has(problems[i])) problems.splice(i, 1);
    if (creditOverrun(original.vatBreakdown, [...others, totals.vatBreakdown]))
      problems.push("creditOverrun");
    lines = settleVat(original.vatBreakdown, others, lines);
    totals = sumLines(lines);
  }
  return { seller, customer, snapshot, lines, totals, legalNotes, vatScheme, corrects, problems };
}

/**
 * Gives a draft its number and locks it for good. Everything happens in one
 * transaction: the number, the frozen parties and amounts, and the status.
 * `expectedTotalCents` is what the person saw: if a setting changed since then,
 * nothing is issued.
 */
export async function issueInvoice(
  id: string,
  userId: string | null,
  o: { expectedTotalCents?: number; today?: string } = {},
) {
  const today = o.today ?? todayInAmsterdam();
  await db.transaction(async (tx) => {
    const before = await lockDraft(tx, id);
    if (before.creditedInvoiceId)
      // Two credit notes of one invoice are checked one after the other.
      await tx
        .select({ id: invoices.id })
        .from(invoices)
        .where(eq(invoices.id, before.creditedInvoiceId))
        .for("update");
    const p = await prepare(tx, before, today);
    if (p.problems.length) throw new UserError("invoices.errors.incomplete");
    if (o.expectedTotalCents !== undefined && o.expectedTotalCents !== p.totals.totalInclCents) {
      // Show the new amounts on the page, so the next attempt is an informed one.
      throw new UserError("invoices.errors.totalChanged");
    }
    for (const l of p.lines)
      await tx
        .update(invoiceLines)
        .set({
          unitPriceCents: l.unitPriceCents,
          vatCode: l.vatCode,
          vatRateBp: l.vatRateBp,
          lineExclCents: l.lineExclCents,
          lineVatCents: l.lineVatCents,
        })
        .where(eq(invoiceLines.id, l.id));
    const year = Number(today.slice(0, 4));
    const sequenceNumber = await takeNextNumber(tx, before.tradeNameId, before.kind, year);
    const prefix =
      before.kind === "invoice"
        ? p.seller.tradeName.invoicePrefix
        : p.seller.tradeName.creditNotePrefix;
    const [after] = await tx
      .update(invoices)
      .set({
        ...p.totals,
        status: "issued",
        seriesPrefix: prefix,
        seriesYear: year,
        sequenceNumber,
        number: formatDocumentNumber(prefix, year, sequenceNumber),
        issueDate: today,
        dueDate: before.kind === "invoice" ? addDays(today, before.paymentTermsDays) : null,
        sellerSnapshot: p.seller.snapshot,
        customerSnapshot: p.snapshot,
        vatScheme: p.vatScheme,
        legalNotes: p.legalNotes,
        issuedAt: new Date(),
        issuedBy: userId,
      })
      .where(eq(invoices.id, id))
      .returning();
    await recordAudit(
      { userId, action: "issue", entityType: "invoice", entityId: id, before, after },
      tx,
    );
    if (after.quoteId && after.kind === "invoice")
      await tx
        .update(quotes)
        .set({ status: "converted", convertedInvoiceId: id })
        // A contract has an invoice per payment and stays accepted.
        .where(and(eq(quotes.id, after.quoteId), eq(quotes.flow, "simple")));
    if (after.creditedInvoiceId) {
      await syncInvoice(tx, after.creditedInvoiceId, today);
      const [original] = await tx
        .select()
        .from(invoices)
        .where(eq(invoices.id, after.creditedInvoiceId));
      if (original.status === "credited") {
        // Fully undone: the hours, the instalment and the quote can be invoiced again.
        await releaseSources(tx, original.id);
        if (original.quoteId)
          await tx
            .update(quotes)
            .set({ status: "accepted", convertedInvoiceId: null })
            .where(and(eq(quotes.id, original.quoteId), eq(quotes.flow, "simple")));
      }
    }
  });
  // Outside the transaction: a slow PDF must not hold the number series. The daily run retries.
  await ensurePdf(id).catch((e) =>
    console.error("invoice PDF failed", e instanceof Error ? e.message : e),
  );
}

/** A draft credit note for the whole invoice; lines can be reduced or removed before issuing. */
export async function createCreditNote(invoiceId: string, userId: string): Promise<string> {
  return db.transaction(async (tx) => {
    const [inv] = await tx.select().from(invoices).where(eq(invoices.id, invoiceId)).for("update");
    if (!inv || inv.deletedAt) throw new UserError("common.notFound");
    if (inv.kind !== "invoice" || inv.status === "draft" || inv.status === "credited")
      throw new UserError("invoices.errors.cannotCredit");
    const [open] = await tx
      .select()
      .from(invoices)
      .where(
        and(
          eq(invoices.creditedInvoiceId, invoiceId),
          eq(invoices.status, "draft"),
          isNull(invoices.deletedAt),
        ),
      );
    if (open) return open.id;
    const [note] = await tx
      .insert(invoices)
      .values({
        kind: "credit_note",
        creditedInvoiceId: inv.id,
        tradeNameId: inv.tradeNameId,
        customerContactId: inv.customerContactId,
        customerOrganisationId: inv.customerOrganisationId,
        projectId: inv.projectId,
        language: inv.language,
        serviceDateFrom: inv.serviceDateFrom,
        serviceDateTo: inv.serviceDateTo,
        paymentTermsDays: inv.paymentTermsDays,
        createdBy: userId,
      })
      .returning();
    const lines = (await linesOf(tx, inv.id)).map((l) => ({
      serviceId: l.serviceId,
      description: l.description,
      quantity: -Number(l.quantity),
      unitPriceCents: l.unitPriceCents,
      unitPriceInclCents: l.unitPriceInclCents,
      vatCode: l.vatCode,
    }));
    const { invoice } = await writeLines(
      tx,
      note,
      lines,
      await ruleFor(tx, note, todayInAmsterdam()),
    );
    await recordAudit(
      { userId, action: "create", entityType: "invoice", entityId: note.id, after: invoice },
      tx,
    );
    return note.id;
  });
}

/** What the PDF prints. An issued document only uses what was frozen on it. */
export async function documentModel(id: string, today = todayInAmsterdam()) {
  return db.transaction(async (tx): Promise<{ inv: InvoiceRow; model: DocumentModel }> => {
    const [inv] = await tx.select().from(invoices).where(eq(invoices.id, id));
    if (!inv || inv.deletedAt) throw new UserError("common.notFound");
    const common = {
      kind: inv.kind,
      lang: inv.language,
      number: inv.number,
      subtitle: inv.instalmentLabel,
      serviceFrom: inv.serviceDateFrom,
      serviceTo: inv.serviceDateTo,
      paymentTermsDays: inv.paymentTermsDays,
      notes: inv.notes,
    };
    if (inv.status === "draft") {
      const p = await prepare(tx, inv, today);
      return {
        inv,
        model: {
          ...common,
          ...p.totals,
          brand: p.seller.tradeName.brand,
          footer: localText(p.seller.tradeName.footer, inv.language),
          issueDate: today,
          dueDate: inv.kind === "invoice" ? addDays(today, inv.paymentTermsDays) : null,
          seller: p.seller.snapshot,
          customer: p.snapshot,
          corrects: p.corrects,
          lines: p.lines,
          legalNotes: p.legalNotes,
        },
      };
    }
    const { tradeName } = await readSeller(tx, inv.tradeNameId);
    const [original] = inv.creditedInvoiceId
      ? await tx.select().from(invoices).where(eq(invoices.id, inv.creditedInvoiceId))
      : [];
    const lines = await linesOf(tx, id);
    return {
      inv,
      model: {
        ...common,
        brand: tradeName.brand,
        footer: localText(tradeName.footer, inv.language),
        issueDate: inv.issueDate!,
        dueDate: inv.dueDate,
        seller: inv.sellerSnapshot!,
        customer: inv.customerSnapshot!,
        corrects: original ? { number: original.number!, date: original.issueDate! } : null,
        lines: lines.map((l) => ({ ...l, quantity: Number(l.quantity) })),
        vatBreakdown: inv.vatBreakdown as VatBreakdownRow[],
        subtotalExclCents: inv.subtotalExclCents,
        totalInclCents: inv.totalInclCents,
        legalNotes: inv.legalNotes,
      },
    };
  });
}

/** The stored PDF of an issued document; makes it the first time. Never replaced. */
export async function ensurePdf(id: string): Promise<string> {
  const { inv, model } = await documentModel(id);
  if (inv.status === "draft") throw new UserError("payments.errors.draft");
  if (inv.pdfFileId) return inv.pdfFileId;
  const data = new Uint8Array(await renderDocument(model));
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(invoices).where(eq(invoices.id, id)).for("update");
    if (row.pdfFileId) return row.pdfFileId;
    const file = await saveFile(
      {
        name: `${row.number}.pdf`,
        data,
        contentType: "application/pdf",
        entityType: "invoice",
        entityId: id,
        userId: null,
        retainUntil: retainUntil(row.issueDate!, await getSetting("retention.years", tx)),
      },
      tx,
    );
    await tx.update(invoices).set({ pdfFileId: file.id }).where(eq(invoices.id, id));
    return file.id;
  });
}
/** Issued documents whose PDF failed the first time. */
export async function storeMissingPdfs() {
  const rows = await db
    .select({ id: invoices.id })
    .from(invoices)
    .where(and(ne(invoices.status, "draft"), isNull(invoices.pdfFileId)))
    .limit(20);
  for (const { id } of rows)
    await ensurePdf(id).catch((e) => {
      if (!noStorage(e)) throw e;
    });
}
export const noStorage = (e: unknown) =>
  e instanceof UserError && e.message === "files.notConfigured";

/** Bytes and name: the stored file, or a fresh preview of a draft. */
export async function invoicePdf(id: string): Promise<{ name: string; data: Uint8Array }> {
  const { inv, model } = await documentModel(id);
  if (inv.status === "draft")
    return { name: "borrador.pdf", data: new Uint8Array(await renderDocument(model)) };
  const name = `${inv.number}.pdf`;
  try {
    const res = await readFileContent(await ensurePdf(id));
    if (!res) throw new UserError("common.notFound");
    return { name, data: new Uint8Array(res.data) };
  } catch (e) {
    // Without file storage the frozen data still gives the same document each time.
    if (!noStorage(e)) throw e;
    return { name, data: new Uint8Array(await renderDocument(model)) };
  }
}
