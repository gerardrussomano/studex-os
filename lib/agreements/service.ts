import "server-only";
import { and, eq, isNull, lt, sql } from "drizzle-orm";
import {
  company,
  contacts,
  files,
  projects,
  quotes,
  quoteSigners,
  type SignedStatement,
  termsVersions,
  tradeNames,
  users,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { moveLead, soleLead } from "@/lib/crm/service";
import { amsterdamToUtc } from "@/lib/dates";
import { db, type Tx } from "@/lib/db";
import { sendCustomerEmail } from "@/lib/email/customer";
import type { Attachment } from "@/lib/email/send";
import { fillEmail } from "@/lib/email/templates";
import { UserError } from "@/lib/errors";
import { retainUntil } from "@/lib/files/retention";
import { readFileContent, saveFile } from "@/lib/files/service";
import { storage } from "@/lib/files/storage";
import { acceptedType, MAX_UPLOAD_BYTES } from "@/lib/files/types";
import { formatMoney, todayInAmsterdam } from "@/lib/format";
import { docTranslator, formatDocDate } from "@/lib/i18n/documents";
import { formatDocumentNumber, takeNextNumber } from "@/lib/invoices/numbering";
import { sha256Bytes } from "@/lib/links";
import { notifyTeam } from "@/lib/notifications/team";
import { type PdfSignature, renderAgreement } from "@/lib/pdf/agreement";
import { getSetting } from "@/lib/settings";
import { accepted, type ClientRole, statementTexts } from "./labels";
import { addCopyDays, agreementUrl, extendLinks, newLink, readLink, revokeLinks } from "./links";
import { draftAgreement, type QuoteRow, type SignerRow, signersOf } from "./model";
import { draftForPayments } from "./payments";
import { withdrawUntil } from "./period";
import { readSignature, signatureSvg, type Strokes } from "./signature";

/** Out to be signed and not complete yet. */
export const OPEN = ["sent", "viewed", "partially_signed"] as const;
export const isOpen = (status: string) => (OPEN as readonly string[]).includes(status);

export async function lockAgreement(tx: Tx, id: string): Promise<QuoteRow> {
  const [q] = await tx.select().from(quotes).where(eq(quotes.id, id)).for("update");
  if (!q || q.deletedAt) throw new UserError("common.notFound");
  if (q.flow !== "contract") throw new UserError("agreements.errors.notContract");
  return q;
}
const brandOf = async (tx: Tx | typeof db, q: QuoteRow) =>
  (await tx.select().from(tradeNames).where(eq(tradeNames.id, q.tradeNameId)))[0];
const auditQuote = (
  tx: Tx,
  userId: string | null,
  before: QuoteRow,
  after: QuoteRow,
  action: "update" | "issue" = "update",
) => recordAudit({ userId, action, entityType: "quote", entityId: before.id, before, after }, tx);

/** Asked for before sending: it decides whether a guardian has to sign too. */
export async function setBirthDate(contactId: string, dateOfBirth: string, userId: string) {
  await db.transaction(async (tx) => {
    const [before] = await tx
      .select()
      .from(contacts)
      .where(eq(contacts.id, contactId))
      .for("update");
    if (!before || before.deletedAt || before.anonymisedAt) throw new UserError("common.notFound");
    const [after] = await tx
      .update(contacts)
      .set({ dateOfBirth })
      .where(eq(contacts.id, contactId))
      .returning();
    await recordAudit(
      { userId, action: "update", entityType: "contact", entityId: contactId, before, after },
      tx,
    );
  });
}

// --- Sending ----------------------------------------------------------------
/** Freezes the contract with its number, PDF and signers. Nothing has gone out yet. */
async function freeze(tx: Tx, id: string, userId: string, today: string) {
  const before = await lockAgreement(tx, id);
  if (before.status !== "draft") throw new UserError("quotes.errors.sent");
  const d = await draftAgreement(tx, before, today);
  if (d.blockers.length || !d.terms) throw new UserError("agreements.errors.blocked");
  let numbered: Partial<QuoteRow> = {};
  if (!before.number) {
    const year = Number(today.slice(0, 4));
    const n = await takeNextNumber(tx, before.tradeNameId, "quote", year);
    numbered = {
      seriesYear: year,
      sequenceNumber: n,
      number: formatDocumentNumber(d.tradeName.quotePrefix, year, n),
    };
  }
  const number = numbered.number ?? before.number!;
  const data = new Uint8Array(
    await renderAgreement({ brand: d.brand, lang: before.language, number, contract: d.contract }),
  );
  const file = await saveFile(
    {
      name: `${number}.pdf`,
      data,
      contentType: "application/pdf",
      entityType: "quote",
      entityId: id,
      userId,
    },
    tx,
  );
  await tx.delete(quoteSigners).where(eq(quoteSigners.quoteId, id));
  await tx.insert(quoteSigners).values([
    {
      quoteId: id,
      role: "student",
      contactId: d.student.id,
      name: d.contract.student.name,
      email: d.contract.student.email,
    },
    ...(d.guardian && d.contract.guardian
      ? [
          {
            quoteId: id,
            role: "guardian" as const,
            contactId: d.guardian.id,
            name: d.contract.guardian.name,
            email: d.contract.guardian.email,
          },
        ]
      : []),
  ]);
  const { subtotalExclCents, totalInclCents } = d.contract;
  const [after] = await tx
    .update(quotes)
    .set({
      ...numbered,
      status: "sent",
      issueDate: today,
      sellerSnapshot: d.contract.seller,
      customerSnapshot: {
        name: d.contract.student.name,
        addressLines: d.contract.student.addressLines,
        country: d.contract.student.country,
        email: d.contract.student.email,
      },
      legalNotes: d.contract.legalNotes,
      subtotalExclCents,
      totalInclCents,
      vatTotalCents: totalInclCents - subtotalExclCents,
      termsVersionId: d.terms.id,
      contractSnapshot: d.contract,
      documentSha256: file.sha256,
      pdfFileId: file.id,
    })
    .where(eq(quotes.id, id))
    .returning();
  await auditQuote(tx, userId, before, after, "issue");
  return { quote: after, tradeName: d.tradeName, pdf: Buffer.from(data) };
}
/** It never left: back to a draft that can be changed. */
async function thaw(id: string) {
  await db.transaction(async (tx) => {
    const q = await lockAgreement(tx, id);
    if (q.status !== "sent" || q.sentAt) return;
    await revokeLinks(tx, id);
    await tx
      .update(quotes)
      .set({
        status: "draft",
        contractSnapshot: null,
        documentSha256: null,
        pdfFileId: null,
        termsVersionId: null,
      })
      .where(eq(quotes.id, id));
  });
}
/** From here on nothing in it can change, and an earlier version can't be signed. */
async function wentOut(id: string, userId: string) {
  const q = await db.transaction(async (tx) => {
    const now = new Date();
    const [row] = await tx.update(quotes).set({ sentAt: now }).where(eq(quotes.id, id)).returning();
    await tx
      .update(termsVersions)
      .set({ firstSentAt: now })
      .where(and(eq(termsVersions.id, row.termsVersionId!), isNull(termsVersions.firstSentAt)));
    if (row.replacesQuoteId) await retireOpen(tx, row, userId);
    return row;
  });
  const lead = await soleLead({ contactId: q.customerContactId, organisationId: null }, [
    "new",
    "call_booked",
    "call_done",
  ]);
  if (lead) await moveLead({ id: lead, stage: "proposal_sent", reason: null }, userId);
}
/** The version before this one. A complete contract stays in force until the new one is. */
async function retireOpen(tx: Tx, q: QuoteRow, userId: string | null, complete = false) {
  const [old] = await tx
    .select()
    .from(quotes)
    .where(eq(quotes.id, q.replacesQuoteId!))
    .for("update");
  if (!old || old.customerContactId !== q.customerContactId) return;
  const open = isOpen(old.status) || old.status === "expired";
  if (!open && !(complete && old.flow === "contract" && old.status === "accepted")) return;
  await revokeLinks(tx, old.id);
  const [after] = await tx
    .update(quotes)
    .set({ status: "rejected" })
    .where(eq(quotes.id, old.id))
    .returning();
  await auditQuote(tx, userId, old, after);
}

async function emailSignLink(q: QuoteRow, signer: SignerRow, token: string, pdf: Buffer) {
  const tradeName = await brandOf(db, q);
  const text = await fillEmail("contract_sign", q.language, q.tradeNameId, {
    name: signer.name.split(" ")[0],
    number: q.number!,
    tradeName: tradeName.name,
    total: formatMoney(q.totalInclCents, { decimals: "always" }),
    validUntil: formatDocDate(q.validUntil!, q.language),
  });
  await sendCustomerEmail({
    tradeName,
    language: q.language,
    to: signer.email,
    ...text,
    cta: {
      label: docTranslator(q.language)("emails.cta.sign"),
      url: agreementUrl(token),
    },
    attachments: [{ filename: `${q.number}.pdf`, content: pdf }],
    templateKey: "contract_sign",
    entityType: "quote",
    entityId: q.id,
  });
}
/**
 * Sends everyone their own link. If the very first email fails, nothing went out and
 * it is a draft again; if a later one does, that person's link can be sent again.
 */
export async function sendAgreement(
  id: string,
  userId: string,
  today = todayInAmsterdam(),
): Promise<{ failed: string[] }> {
  const out = await db.transaction(async (tx) => {
    const frozen = await freeze(tx, id, userId, today);
    const links: { signer: SignerRow; token: string }[] = [];
    for (const signer of await signersOf(tx, id))
      links.push({
        signer,
        token: await newLink(tx, signer.id, "sign", frozen.quote.validUntil!),
      });
    return { ...frozen, links };
  });
  const failed: string[] = [];
  let reached = 0;
  for (const { signer, token } of out.links)
    try {
      await emailSignLink(out.quote, signer, token, out.pdf);
      reached++;
    } catch (e) {
      if (!reached) {
        await thaw(id);
        throw e;
      }
      failed.push(signer.name);
    }
  await wentOut(id, userId);
  return { failed };
}
/** Out another way (paper, in person): number, PDF and signers, without an email. */
export async function markAgreementSent(id: string, userId: string, today = todayInAmsterdam()) {
  await db.transaction((tx) => freeze(tx, id, userId, today));
  await wentOut(id, userId);
}

/** A signer who can still sign, with the quote locked. */
async function pendingSigner(tx: Tx, signerId: string) {
  const [found] = await tx.select().from(quoteSigners).where(eq(quoteSigners.id, signerId));
  if (!found || found.role === "studex") throw new UserError("common.notFound");
  const q = await lockAgreement(tx, found.quoteId);
  if (!isOpen(q.status)) throw new UserError("quotes.errors.closed");
  if (q.validUntil! < todayInAmsterdam()) throw new UserError("quotes.errors.validUntil");
  // Again, now that nobody else can be signing.
  const [signer] = await tx.select().from(quoteSigners).where(eq(quoteSigners.id, signerId));
  if (signer.signedAt) throw new UserError("agreements.errors.alreadySigned");
  return { quote: q, signer };
}
/** A new link for one person; the one they had stops working. */
export async function renewLink(signerId: string, userId: string, email: boolean) {
  const { quote, signer, token } = await db.transaction(async (tx) => {
    const s = await pendingSigner(tx, signerId);
    const fresh = await newLink(tx, signerId, "sign", s.quote.validUntil!);
    await recordAudit(
      {
        userId,
        action: "create",
        entityType: "quote_link",
        entityId: s.quote.id,
        after: { signer: s.signer.role, email },
      },
      tx,
    );
    return { ...s, token: fresh };
  });
  if (email) {
    const pdf = await readFileContent(quote.pdfFileId!);
    if (!pdf) throw new UserError("common.notFound");
    await emailSignLink(quote, signer, token, pdf.data);
  }
  return agreementUrl(token);
}
export async function cancelLinks(quoteId: string, userId: string) {
  await db.transaction(async (tx) => {
    const q = await lockAgreement(tx, quoteId);
    if (!isOpen(q.status)) throw new UserError("quotes.errors.closed");
    const gone = await revokeLinks(tx, quoteId);
    await recordAudit(
      {
        userId,
        action: "delete",
        entityType: "quote_link",
        entityId: quoteId,
        before: { links: gone.length },
      },
      tx,
    );
  });
}

// --- Signing ----------------------------------------------------------------
/** The customer opened their link. */
export async function markViewed(token: string) {
  await db.transaction(async (tx) => {
    const found = await readLink(token, tx);
    if (!found || found.state !== "ok") return;
    const q = await lockAgreement(tx, found.quote.id);
    if (!found.signer.firstViewedAt && !found.signer.signedAt)
      await tx
        .update(quoteSigners)
        .set({ firstViewedAt: new Date() })
        .where(and(eq(quoteSigners.id, found.signer.id), isNull(quoteSigners.signedAt)));
    if (q.status === "sent")
      await tx.update(quotes).set({ status: "viewed" }).where(eq(quotes.id, q.id));
  });
}

export type SignError = "name" | "signature" | "boxes" | "changed" | "closed";
export async function signOnline(
  token: string,
  v: { typedName: string; strokes: Strokes; accepted: string[]; documentSha256: string },
  now = new Date(),
): Promise<SignError | null> {
  const done = await db.transaction(async (tx) => {
    const first = await readLink(token, tx, now);
    if (!first) return "closed" as const;
    const q = await lockAgreement(tx, first.quote.id);
    // Read again behind the lock: it may have been cancelled or signed meanwhile.
    const { signer, state } = (await readLink(token, tx, now))!;
    const today = todayInAmsterdam(now);
    if (state !== "ok" || !isOpen(q.status) || q.validUntil! < today) return "closed" as const;
    if (signer.role === "studex") return "closed" as const;
    if (signer.signedAt) return null;
    if (v.documentSha256 !== q.documentSha256) return "changed" as const;
    const boxes = statementTexts(signer.role, q.language);
    if (boxes.some((b) => b.required && !v.accepted.includes(b.key))) return "boxes" as const;
    const statements: SignedStatement[] = boxes.map((b) => ({
      key: b.key,
      text: b.text,
      accepted: v.accepted.includes(b.key),
    }));
    const drawing = await saveFile(
      {
        name: `${q.number} ${signer.role}.svg`,
        data: new TextEncoder().encode(signatureSvg(v.strokes)),
        contentType: "image/svg+xml",
        entityType: "quote",
        entityId: q.id,
        userId: null,
      },
      tx,
    );
    await tx
      .update(quoteSigners)
      .set({
        signedAt: now,
        method: "online",
        typedName: v.typedName,
        signatureFileId: drawing.id,
        statements,
        termsVersionId: q.termsVersionId,
        documentSha256: q.documentSha256,
      })
      .where(eq(quoteSigners.id, signer.id));
    await clientSigned(tx, q, null);
    return { quote: q, signer };
  });
  if (!done || typeof done === "string") return done;
  await tellSigned(done.quote, done.signer.name);
  return null;
}
async function clientSigned(tx: Tx, q: QuoteRow, userId: string | null) {
  const [after] = await tx
    .update(quotes)
    .set({ status: "partially_signed" })
    .where(eq(quotes.id, q.id))
    .returning();
  await auditQuote(tx, userId, q, after);
}
async function tellSigned(q: QuoteRow, name: string) {
  const open = (await signersOf(db, q.id)).filter((s) => !s.signedAt).map((s) => s.name);
  await notifyTeam({
    type: "contract.signed",
    message: open.length ? "contract_signed_waiting" : "contract_signed_ours",
    values: { name, number: q.number!, missing: open.join(", ") },
    href: `/invoices/quotes/${q.id}`,
  });
}

/** A copy signed by hand, scanned. It counts for the people chosen in the form. */
export async function signOnPaper(
  v: {
    quoteId: string;
    signerIds: string[];
    signedOn: string;
    early: boolean;
    file: { name: string; type: string; data: Uint8Array };
  },
  userId: string,
  now = new Date(),
) {
  const today = todayInAmsterdam(now);
  if (v.file.data.byteLength > MAX_UPLOAD_BYTES) throw new UserError("files.tooBig");
  const contentType = acceptedType(v.file.type, v.file.name, v.file.data);
  if (!contentType || !["application/pdf", "image/jpeg", "image/png"].includes(contentType))
    throw new UserError("files.badType");
  await db.transaction(async (tx) => {
    const q = await lockAgreement(tx, v.quoteId);
    if (!isOpen(q.status)) throw new UserError("quotes.errors.closed");
    if (v.signedOn > today || v.signedOn < q.issueDate! || v.signedOn > q.validUntil!)
      throw new UserError("agreements.errors.paperDate", "signedOn");
    const chosen = (await signersOf(tx, q.id)).filter((s) => v.signerIds.includes(s.id));
    if (!chosen.length || chosen.some((s) => s.role === "studex" || s.signedAt))
      throw new UserError("agreements.errors.alreadySigned");
    const scan = await saveFile(
      {
        name: v.file.name,
        data: v.file.data,
        contentType,
        entityType: "quote",
        entityId: q.id,
        userId,
      },
      tx,
    );
    for (const s of chosen)
      await tx
        .update(quoteSigners)
        .set({
          signedAt: v.signedOn === today ? now : amsterdamToUtc(v.signedOn, "12:00"),
          method: "paper",
          typedName: s.name,
          signatureFileId: scan.id,
          statements: statementTexts(s.role as ClientRole, q.language).map((b) => ({
            key: b.key,
            text: b.text,
            accepted: b.required || v.early,
          })),
          termsVersionId: q.termsVersionId,
          documentSha256: q.documentSha256,
        })
        .where(eq(quoteSigners.id, s.id));
    await clientSigned(tx, q, userId);
  });
}

/** The last signature. It makes the final PDF, and the 14 days start to count. */
export async function signForStudex(quoteId: string, userId: string, now = new Date()) {
  const today = todayInAmsterdam(now);
  const links = await db.transaction(async (tx) => {
    const q = await lockAgreement(tx, quoteId);
    if (q.status !== "partially_signed") throw new UserError("agreements.errors.notReady");
    const clients = await signersOf(tx, quoteId);
    if (clients.some((s) => !s.signedAt)) throw new UserError("agreements.errors.notReady");
    const [me] = await tx.select().from(users).where(eq(users.id, userId));
    const name = me.name ?? me.email;
    const [ours] = await tx
      .insert(quoteSigners)
      .values({
        quoteId,
        role: "studex",
        userId,
        name,
        email: q.contractSnapshot!.seller.email ?? me.email,
        signedAt: now,
        method: "online",
        typedName: name,
        termsVersionId: q.termsVersionId,
        documentSha256: q.documentSha256,
      })
      .returning();
    const tradeName = await brandOf(tx, q);
    const signatures: PdfSignature[] = [];
    for (const s of [...clients, ours]) {
      const [stored] = s.signatureFileId
        ? await tx.select().from(files).where(eq(files.id, s.signatureFileId))
        : [];
      // Storage, not the database: this doesn't need a second connection.
      const drawing =
        stored && s.method === "online" ? await storage().get(stored.blobPathname) : null;
      signatures.push({
        role: s.role,
        name: s.name,
        typedName: s.typedName!,
        email: s.email,
        signedAt: s.signedAt!,
        method: s.method!,
        statements: s.statements,
        path: readSignature(drawing),
        scanSha256: s.method === "paper" ? stored?.sha256 : null,
      });
    }
    const data = new Uint8Array(
      await renderAgreement({
        brand: tradeName.brand,
        lang: q.language,
        number: q.number,
        contract: q.contractSnapshot!,
        signed: { signatures, documentSha256: q.documentSha256! },
      }),
    );
    // Seven years, counted from the end of the work when we know it.
    const [project] = q.projectId
      ? await tx.select().from(projects).where(eq(projects.id, q.projectId))
      : [];
    const end = project?.endDate && project.endDate > today ? project.endDate : today;
    const keep = retainUntil(end, await getSetting("retention.years", tx));
    const file = await saveFile(
      {
        name: `${q.number} ${docTranslator(q.language)("contract.signedSuffix")}.pdf`,
        data,
        contentType: "application/pdf",
        entityType: "quote",
        entityId: quoteId,
        userId,
        retainUntil: keep,
      },
      tx,
    );
    await tx
      .update(files)
      .set({ retainUntil: keep })
      .where(and(eq(files.entityType, "quote"), eq(files.entityId, quoteId)));
    const until = withdrawUntil(today);
    const [after] = await tx
      .update(quotes)
      .set({
        status: "accepted",
        acceptedAt: now,
        acceptedByName: clients.map((s) => s.name).join(", "),
        signedFileId: file.id,
        signedSha256: sha256Bytes(data),
        concludedOn: today,
        withdrawUntil: until,
        // Everyone who signs for the customer has to ask for it.
        earlyStart: clients.every((s) => accepted(s.statements, "early")),
      })
      .where(eq(quotes.id, quoteId))
      .returning();
    await auditQuote(tx, userId, q, after);
    if (q.replacesQuoteId) await retireOpen(tx, q, userId, true);
    await extendLinks(tx, quoteId, addCopyDays(until));
    await draftForPayments(tx, after, userId, today);
    const out: { signer: SignerRow; token: string }[] = [];
    for (const signer of clients)
      out.push({ signer, token: await newLink(tx, signer.id, "contract", addCopyDays(until)) });
    return out;
  });
  const failed = await emailCopies(quoteId, links);
  const [q] = await db.select().from(quotes).where(eq(quotes.id, quoteId));
  await notifyTeam({
    type: "contract.completed",
    values: { name: q.customerSnapshot!.name, number: q.number! },
    href: `/invoices/quotes/${quoteId}`,
  });
  return { failed };
}
/** The signed contract for everyone who signed it. Returns who didn't get it. */
async function emailCopies(quoteId: string, links: { signer: SignerRow; token: string }[]) {
  const [q] = await db.select().from(quotes).where(eq(quotes.id, quoteId));
  const tradeName = await brandOf(db, q);
  const pdf = await readFileContent(q.signedFileId!);
  const attachments: Attachment[] = pdf
    ? [{ filename: pdf.file.originalName, content: pdf.data }]
    : [];
  for (const id of new Set(
    links.flatMap((l) => (l.signer.method === "paper" ? (l.signer.signatureFileId ?? []) : [])),
  )) {
    const scan = await readFileContent(id);
    if (scan) attachments.push({ filename: scan.file.originalName, content: scan.data });
  }
  const failed: string[] = [];
  for (const { signer, token } of links)
    try {
      const text = await fillEmail("contract_signed", q.language, q.tradeNameId, {
        name: signer.name.split(" ")[0],
        number: q.number!,
        tradeName: tradeName.name,
        total: formatMoney(q.totalInclCents, { decimals: "always" }),
        withdrawUntil: formatDocDate(q.withdrawUntil!, q.language),
      });
      await sendCustomerEmail({
        tradeName,
        language: q.language,
        to: signer.email,
        ...text,
        cta: {
          label: docTranslator(q.language)("emails.cta.contract"),
          url: agreementUrl(token),
        },
        attachments,
        templateKey: "contract_signed",
        entityType: "quote",
        entityId: quoteId,
      });
    } catch (e) {
      console.error("contract copy failed", e instanceof Error ? e.message : e);
      failed.push(signer.name);
    }
  return failed;
}
export async function sendCopies(quoteId: string) {
  const links = await db.transaction(async (tx) => {
    const q = await lockAgreement(tx, quoteId);
    if (!q.signedFileId) throw new UserError("agreements.errors.notReady");
    const out: { signer: SignerRow; token: string }[] = [];
    for (const signer of (await signersOf(tx, quoteId)).filter((s) => s.role !== "studex"))
      out.push({
        signer,
        token: await newLink(tx, signer.id, "contract", addCopyDays(q.withdrawUntil!)),
      });
    return out;
  });
  const failed = await emailCopies(quoteId, links);
  if (failed.length === links.length) throw new UserError("invoices.errors.email");
  return { failed };
}

// --- Reading ----------------------------------------------------------------
/** The PDF as it stands: a preview, the one that was sent, or the signed one. */
export async function agreementPdf(
  id: string,
  version: "current" | "sent" = "current",
): Promise<{ name: string; data: Uint8Array }> {
  const [q] = await db
    .select()
    .from(quotes)
    .where(and(eq(quotes.id, id), isNull(quotes.deletedAt)));
  if (!q || q.flow !== "contract") throw new UserError("common.notFound");
  if (q.status === "draft" || !q.pdfFileId) {
    const d = await db.transaction((tx) => draftAgreement(tx, q, todayInAmsterdam()));
    const data = await renderAgreement({
      brand: d.brand,
      lang: q.language,
      number: q.number,
      contract: d.contract,
    });
    return { name: "borrador.pdf", data: new Uint8Array(data) };
  }
  const file = await readFileContent(
    version === "current" ? (q.signedFileId ?? q.pdfFileId) : q.pdfFileId,
  );
  if (!file) throw new UserError("common.notFound");
  return { name: file.file.originalName, data: new Uint8Array(file.data) };
}
/** Contracts nobody finished signing in time. One that only waits for us doesn't expire. */
export const expireAgreements = (today = todayInAmsterdam()) =>
  db
    .update(quotes)
    .set({ status: "expired" })
    .where(
      and(
        eq(quotes.flow, "contract"),
        sql`${quotes.status} in ('sent', 'viewed', 'partially_signed')`,
        lt(quotes.validUntil, today),
        isNull(quotes.deletedAt),
        sql`exists (select 1 from ${quoteSigners} s where s.quote_id = ${quotes.id} and s.signed_at is null)`,
      ),
    )
    .returning({ id: quotes.id });

/** Whether the founder who is about to sign is the owner of the business. */
export async function signingPower(userId: string) {
  const [c] = await db.select().from(company);
  if (!c || c.legalForm !== "eenmanszaak" || !c.soleProprietorUserId) return null;
  if (c.soleProprietorUserId === userId) return null;
  const [owner] = await db.select().from(users).where(eq(users.id, c.soleProprietorUserId));
  return owner?.name ?? null;
}
