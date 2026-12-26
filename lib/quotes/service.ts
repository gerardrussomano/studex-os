import "server-only";
import { and, asc, count, desc, eq, ilike, inArray, isNull, lt, or } from "drizzle-orm";
import {
  contacts,
  organisations,
  projects,
  quoteLines,
  quotePayments,
  quotes,
  quoteSigners,
  tradeNames,
} from "@/db/schema";
import { revokeLinks } from "@/lib/agreements/links";
import { catalogueTexts, flowFor, guardianOf, paymentsOf, signersOf } from "@/lib/agreements/model";
import { defaultSchedule, type SchedulePart } from "@/lib/agreements/schedule";
import { expireAgreements } from "@/lib/agreements/service";
import { recordAudit } from "@/lib/audit";
import type { BrandFilter } from "@/lib/brand-filter";
import { missingInvoiceFields } from "@/lib/company/completeness";
import { like, moveLead, soleLead } from "@/lib/crm/service";
import { addDays } from "@/lib/dates";
import { db, type Tx } from "@/lib/db";
import { sendCustomerEmail } from "@/lib/email/customer";
import type { EmailLook } from "@/lib/email/customer-html";
import { fillEmail } from "@/lib/email/templates";
import { UserError } from "@/lib/errors";
import { retainUntil } from "@/lib/files/retention";
import { readFileContent, saveFile } from "@/lib/files/service";
import { formatMoney, todayInAmsterdam } from "@/lib/format";
import { docTranslator, formatDocDate } from "@/lib/i18n/documents";
import { localText } from "@/lib/i18n/local-text";
import { noStorage } from "@/lib/invoices/issue";
import { documentProblems } from "@/lib/invoices/check";
import { priceLines } from "@/lib/invoices/lines";
import { formatDocumentNumber, takeNextNumber } from "@/lib/invoices/numbering";
import { billTo, legalNotesFor, readParty, readSeller, vatContext } from "@/lib/invoices/party";
import type { QuoteValues } from "@/lib/invoices/schemas";
import {
  createDraft,
  customerColumns,
  customerName,
  customerRef,
  type DraftLine,
  typedLines,
} from "@/lib/invoices/service";
import { invoiceOfQuote } from "@/lib/invoices/sources";
import { quoteToken, quoteUrl, sha256 } from "@/lib/links";
import { notifyTeam } from "@/lib/notifications/team";
import { type DocumentModel, renderDocument } from "@/lib/pdf/document";
import { getSetting } from "@/lib/settings";

export type QuoteRow = typeof quotes.$inferSelect;
type QuoteLine = typeof quoteLines.$inferSelect;
export const PAGE_SIZE = 25;
export const QUOTE_STATUSES = [
  "draft",
  "sent",
  "viewed",
  "partially_signed",
  "accepted",
  "converted",
  "rejected",
  "expired",
  "withdrawn",
] as const;
/** Out and not answered yet. */
const WAITING = ["sent", "viewed", "partially_signed", "expired"];

const linesOf = (tx: Tx | typeof db, id: string) =>
  tx.select().from(quoteLines).where(eq(quoteLines.quoteId, id)).orderBy(asc(quoteLines.sortOrder));

async function lock(tx: Tx, id: string): Promise<QuoteRow> {
  const [q] = await tx.select().from(quotes).where(eq(quotes.id, id)).for("update");
  if (!q || q.deletedAt) throw new UserError("common.notFound");
  return q;
}

async function writeLines(tx: Tx, q: QuoteRow, lines: DraftLine[], today: string) {
  const vat = await vatContext(tx, today, q.language);
  const { lines: priced, totals } = priceLines(lines, vat.rule);
  await tx.delete(quoteLines).where(eq(quoteLines.quoteId, q.id));
  await tx.insert(quoteLines).values(
    priced.map((l, sortOrder) => ({
      quoteId: q.id,
      serviceId: l.serviceId ?? null,
      description: l.description,
      quantity: String(l.quantity),
      unitPriceCents: l.unitPriceCents,
      unitPriceInclCents: l.unitPriceInclCents ?? null,
      vatCode: lines[sortOrder].vatCode,
      vatRateBp: l.vatRateBp,
      lineExclCents: l.lineExclCents,
      lineVatCents: l.lineVatCents,
      sortOrder,
    })),
  );
  const { vatBreakdown: _, ...sums } = totals;
  const [after] = await tx.update(quotes).set(sums).where(eq(quotes.id, q.id)).returning();
  return after;
}

/** What a quote that is signed as a contract has besides its lines. */
async function writeContractParts(
  tx: Tx,
  q: QuoteRow,
  v: { payments?: SchedulePart[]; guardianContactId?: string | null },
) {
  await tx.delete(quotePayments).where(eq(quotePayments.quoteId, q.id));
  await tx.delete(quoteSigners).where(eq(quoteSigners.quoteId, q.id));
  if (q.flow !== "contract") return;
  const t = docTranslator(q.language);
  const parts = v.payments?.length
    ? v.payments
    : defaultSchedule(q.totalInclCents, (n) => t("contract.paymentN", { n }));
  const sum = parts.reduce((n, p) => n + p.amountCents, 0);
  if (sum !== q.totalInclCents)
    throw new UserError("agreements.errors.paymentsTotal", "payments", {
      sum: formatMoney(sum, { decimals: "always" }),
      total: formatMoney(q.totalInclCents, { decimals: "always" }),
    });
  if (parts.length)
    await tx.insert(quotePayments).values(
      parts.map((p, sortOrder) => ({
        quoteId: q.id,
        sortOrder,
        label: p.label,
        amountCents: p.amountCents,
        trigger: p.trigger,
        dueDate: p.dueDate,
        milestone: p.milestone,
      })),
    );
  if (!v.guardianContactId) return;
  const [g] = await tx.select().from(contacts).where(eq(contacts.id, v.guardianContactId));
  if (!g || g.deletedAt || g.id === q.customerContactId)
    throw new UserError("agreements.errors.guardian", "guardianContactId");
  // Only who it is: name and email are copied when it goes out.
  await tx
    .insert(quoteSigners)
    .values({ quoteId: q.id, role: "guardian", contactId: g.id, name: "", email: "" });
}

export async function saveQuote(v: QuoteValues, userId: string): Promise<string> {
  const {
    id,
    customer,
    lines: typed,
    pricesIncludeVat,
    payments,
    guardianContactId,
    ...values
  } = v;
  const lines = typedLines(typed, pricesIncludeVat);
  const today = todayInAmsterdam();
  return db.transaction(async (tx) => {
    const before = id ? await lock(tx, id) : null;
    if (before && before.status !== "draft") throw new UserError("quotes.errors.sent");
    const ref = customerRef(customer);
    // A draft from before contracts stays as it was, unless it changes hands.
    const same =
      before?.tradeNameId === v.tradeNameId &&
      before.customerContactId === ref.customerContactId &&
      before.customerOrganisationId === ref.customerOrganisationId;
    const flow = same ? before.flow : await flowFor(tx, v.tradeNameId, ref.customerContactId);
    const texts =
      flow === "contract"
        ? await catalogueTexts(
            tx,
            lines.map((l) => l.serviceId),
            v.language,
          )
        : null;
    const set = {
      ...values,
      ...ref,
      flow,
      includesText: texts && (v.includesText === undefined ? texts.includesText : v.includesText),
      excludesText: texts && (v.excludesText === undefined ? texts.excludesText : v.excludesText),
    };
    const [row] = before
      ? await tx.update(quotes).set(set).where(eq(quotes.id, before.id)).returning()
      : await tx
          .insert(quotes)
          .values({ ...set, createdBy: userId })
          .returning();
    const after = await writeLines(tx, row, lines, today);
    await writeContractParts(tx, after, { payments, guardianContactId });
    await recordAudit(
      {
        userId,
        action: before ? "update" : "create",
        entityType: "quote",
        entityId: row.id,
        before,
        after,
      },
      tx,
    );
    return row.id;
  });
}

export async function deleteQuote(id: string, userId: string) {
  await db.transaction(async (tx) => {
    const before = await lock(tx, id);
    if (before.status !== "draft") throw new UserError("quotes.errors.sent");
    // Its number was given out: it is withdrawn instead, so the series has no gap.
    if (before.number) throw new UserError("quotes.errors.numbered");
    await tx.update(quotes).set({ deletedAt: new Date() }).where(eq(quotes.id, id));
    await recordAudit({ userId, action: "delete", entityType: "quote", entityId: id, before }, tx);
  });
}

/**
 * A new draft with the same content: how a quote that was sent is changed. The links to
 * sign the old one stop working right away. A contract that is complete stays in force
 * until its new version is signed (`version`); without that it is only a copy.
 */
export async function duplicateQuote(id: string, userId: string, version = true): Promise<string> {
  const today = todayInAmsterdam();
  return db.transaction(async (tx) => {
    const q = await lock(tx, id);
    const flow = await flowFor(tx, q.tradeNameId, q.customerContactId);
    const waiting = WAITING.includes(q.status);
    if (q.flow === "contract" && waiting) await revokeLinks(tx, id);
    const replaces = q.status !== "draft" && (q.flow === "simple" || waiting || version);
    const stored = await linesOf(tx, id);
    const texts =
      flow === "contract" && q.flow === "simple"
        ? await catalogueTexts(
            tx,
            stored.map((l) => l.serviceId),
            q.language,
          )
        : { includesText: q.includesText, excludesText: q.excludesText };
    const [row] = await tx
      .insert(quotes)
      .values({
        tradeNameId: q.tradeNameId,
        customerContactId: q.customerContactId,
        customerOrganisationId: q.customerOrganisationId,
        projectId: q.projectId,
        language: q.language,
        introText: q.introText,
        notes: q.notes,
        validUntil: addDays(today, 30),
        replacesQuoteId: replaces ? q.id : null,
        flow,
        ...(flow === "contract" ? texts : {}),
        createdBy: userId,
      })
      .returning();
    const lines = stored.map((l) => ({ ...l, quantity: Number(l.quantity) }));
    const after = await writeLines(tx, row, lines, today);
    const parts = await paymentsOf(tx, id);
    // The price can have changed with the VAT settings: then the plan starts again.
    const fits = parts.reduce((n, p) => n + p.amountCents, 0) === after.totalInclCents;
    const guardian = (await signersOf(tx, id)).find((s) => s.role === "guardian")?.contactId;
    await writeContractParts(tx, after, {
      payments: fits ? parts : [],
      guardianContactId: guardian,
    });
    await recordAudit(
      { userId, action: "create", entityType: "quote", entityId: row.id, after },
      tx,
    );
    return row.id;
  });
}

// --- The document -----------------------------------------------------------
/** What the PDF and the public page show. A draft is priced with today's settings. */
export async function quoteModel(id: string, today = todayInAmsterdam()) {
  return db.transaction(async (tx) => {
    const [q] = await tx.select().from(quotes).where(eq(quotes.id, id));
    if (!q || q.deletedAt) throw new UserError("common.notFound");
    return modelOf(tx, q, await linesOf(tx, id), today);
  });
}
async function modelOf(tx: Tx, q: QuoteRow, stored: QuoteLine[], today: string) {
  const date = q.status === "draft" ? today : (q.issueDate ?? today);
  const seller = await readSeller(tx, q.tradeNameId);
  const customer = await readParty(tx, q);
  const vat = await vatContext(tx, date, q.language);
  const numbers = stored.map((l) => ({ ...l, quantity: Number(l.quantity) }));
  const { lines, totals } = priceLines(
    numbers,
    q.status === "draft"
      ? vat.rule
      : // Sent: the rates on its lines. A rated line at 0 % was priced under the KOR.
        (code) => {
          const rateBp = numbers.find((l) => l.vatCode === code)!.vatRateBp;
          const kor = rateBp === 0 && (code === "standard_21" || code === "reduced_9");
          return { vatCode: kor ? "exempt" : code, vatRateBp: rateBp };
        },
  );
  const problems = documentProblems({
    kind: "quote",
    companyMissing: missingInvoiceFields(seller.company).filter((f) => f === "legalName"),
    customer: customer.fields,
    serviceDateFrom: null,
    lines,
    totalInclCents: totals.totalInclCents,
    kor: vat.kor,
    texts: vat.texts,
  });
  const model: DocumentModel = {
    kind: "quote",
    brand: seller.tradeName.brand,
    lang: q.language,
    number: q.number,
    issueDate: date,
    validUntil: q.validUntil,
    seller: seller.snapshot,
    customer: customer.snapshot,
    intro: q.introText,
    notes: q.notes,
    footer: localText(seller.tradeName.footer, q.language),
    lines,
    legalNotes: legalNotesFor(lines, vat),
    ...totals,
    // Once sent it says what the customer was sent, whatever changes later.
    ...(q.status !== "draft" && q.sellerSnapshot && q.customerSnapshot
      ? { seller: q.sellerSnapshot, customer: q.customerSnapshot, legalNotes: q.legalNotes }
      : {}),
  };
  return { quote: q, model, problems, tradeName: seller.tradeName, customer };
}

export async function quotePdf(id: string): Promise<{ name: string; data: Uint8Array }> {
  const { quote, model } = await quoteModel(id);
  if (quote.status === "draft")
    return { name: "borrador.pdf", data: new Uint8Array(await renderDocument(model)) };
  const name = `${quote.number}.pdf`;
  if (quote.pdfFileId) {
    const res = await readFileContent(quote.pdfFileId);
    if (res) return { name, data: new Uint8Array(res.data) };
  }
  const data = new Uint8Array(await renderDocument(model));
  const store = db.transaction(async (tx) => {
    const q = await lock(tx, id);
    if (q.pdfFileId || q.status === "draft") return;
    const file = await saveFile(
      {
        name,
        data,
        contentType: "application/pdf",
        entityType: "quote",
        entityId: id,
        userId: null,
        retainUntil: retainUntil(q.issueDate!, await getSetting("retention.years", tx)),
      },
      tx,
    );
    await tx.update(quotes).set({ pdfFileId: file.id }).where(eq(quotes.id, id));
  });
  await store.catch((e) => {
    if (!noStorage(e)) throw e;
  });
  return { name, data };
}

// --- Sending ----------------------------------------------------------------
/** Gives the quote its number and public link, and freezes it. */
async function finalise(id: string, userId: string, today: string) {
  await db.transaction(async (tx) => {
    const before = await lock(tx, id);
    if (before.status !== "draft") throw new UserError("quotes.errors.sent");
    // A contract only goes out to be signed, with its conditions and its own links.
    if (before.flow !== "simple") throw new UserError("agreements.errors.toSign");
    if (!before.validUntil || before.validUntil < today)
      throw new UserError("quotes.errors.validUntil");
    const stored = await linesOf(tx, id);
    const { problems, model } = await modelOf(tx, before, stored, today);
    if (problems.length) throw new UserError("invoices.errors.incomplete");
    await writeLines(
      tx,
      before,
      stored.map((l) => ({ ...l, quantity: Number(l.quantity) })),
      today,
    );
    // A quote whose email failed keeps the number it was given.
    let numbered = {};
    if (!before.number) {
      const year = Number(today.slice(0, 4));
      const [tn] = await tx.select().from(tradeNames).where(eq(tradeNames.id, before.tradeNameId));
      const n = await takeNextNumber(tx, before.tradeNameId, "quote", year);
      numbered = {
        seriesYear: year,
        sequenceNumber: n,
        number: formatDocumentNumber(tn.quotePrefix, year, n),
      };
    }
    const [after] = await tx
      .update(quotes)
      .set({
        ...numbered,
        status: "sent",
        issueDate: today,
        sellerSnapshot: model.seller,
        customerSnapshot: model.customer,
        legalNotes: model.legalNotes,
        acceptTokenHash: sha256(quoteToken(id)),
        pdfFileId: null,
      })
      .where(eq(quotes.id, id))
      .returning();
    await recordAudit(
      { userId, action: "issue", entityType: "quote", entityId: id, before, after },
      tx,
    );
  });
}
async function wentOut(q: QuoteRow, userId: string) {
  await db.transaction(async (tx) => {
    await tx.update(quotes).set({ sentAt: new Date() }).where(eq(quotes.id, q.id));
    if (!q.replacesQuoteId) return;
    // A new version for the same customer: the old link can no longer be accepted.
    const old = await lock(tx, q.replacesQuoteId).catch(() => null);
    if (
      !old ||
      (old.status !== "sent" && old.status !== "expired") ||
      old.customerContactId !== q.customerContactId ||
      old.customerOrganisationId !== q.customerOrganisationId
    )
      return;
    const [after] = await tx
      .update(quotes)
      .set({ status: "rejected" })
      .where(eq(quotes.id, old.id))
      .returning();
    await recordAudit(
      { userId, action: "update", entityType: "quote", entityId: old.id, before: old, after },
      tx,
    );
  });
  const lead = await soleLead(
    { contactId: q.customerContactId, organisationId: q.customerOrganisationId },
    ["new", "call_booked", "call_done"],
  );
  if (lead) await moveLead({ id: lead, stage: "proposal_sent", reason: null }, userId);
}

export async function quoteEmail(id: string) {
  const { quote, model, tradeName, customer } = await quoteModel(id);
  const text = await fillEmail("quote_sent", quote.language, quote.tradeNameId, {
    name: customer.greeting,
    // Given on sending; the dialog shows the text before that.
    number: quote.number ?? "{number}",
    tradeName: tradeName.name,
    total: formatMoney(model.totalInclCents, { decimals: "always" }),
    validUntil: quote.validUntil ? formatDocDate(quote.validUntil, quote.language) : "",
  });
  const look: EmailLook = {
    brand: tradeName.brand,
    tradeName: tradeName.name,
    language: quote.language,
    cta: { label: docTranslator(quote.language)("emails.cta.quote"), url: quoteUrl(id) },
  };
  return { ...text, to: customer.email ?? "", look };
}
export async function sendQuote(
  v: { id: string; to: string; subject: string; body: string },
  userId: string,
) {
  const [current] = await db.select().from(quotes).where(eq(quotes.id, v.id));
  const first = current?.status === "draft";
  if (first) await finalise(v.id, userId, todayInAmsterdam());
  let sent: QuoteRow;
  try {
    const pdf = await quotePdf(v.id);
    const { quote, tradeName } = await quoteModel(v.id);
    if (quote.status !== "sent") throw new UserError("quotes.errors.closed");
    const number = (s: string) => s.replaceAll("{number}", quote.number!);
    await sendCustomerEmail({
      tradeName,
      language: quote.language,
      to: v.to,
      subject: number(v.subject),
      body: number(v.body),
      cta: { label: docTranslator(quote.language)("emails.cta.quote"), url: quoteUrl(v.id) },
      attachments: [{ filename: pdf.name, content: Buffer.from(pdf.data) }],
      templateKey: "quote_sent",
      entityType: "quote",
      entityId: v.id,
    });
    sent = quote;
  } catch (e) {
    // It never went out: back to a draft that can still be changed.
    if (first)
      await db
        .update(quotes)
        .set({ status: "draft", pdfFileId: null, acceptTokenHash: null })
        .where(and(eq(quotes.id, v.id), eq(quotes.status, "sent")));
    throw e;
  }
  // The customer has it: whatever fails from here on, it stays sent.
  if (first) await wentOut(sent, userId);
}
/** Sent another way: number, PDF and link without an email. */
export async function markQuoteSent(id: string, userId: string) {
  await finalise(id, userId, todayInAmsterdam());
  const [q] = await db.select().from(quotes).where(eq(quotes.id, id));
  await wentOut(q, userId);
  await quotePdf(id);
}

// --- Answer -----------------------------------------------------------------
/** A quote by its public link. Drafts and unknown links give null. */
export async function quoteByToken(token: string) {
  if (!/^[\w-]{43}$/.test(token)) return null;
  const [q] = await db
    .select()
    .from(quotes)
    .where(and(eq(quotes.acceptTokenHash, sha256(token)), isNull(quotes.deletedAt)));
  return q ?? null;
}
export const isExpired = (q: Pick<QuoteRow, "status" | "validUntil">, today: string) =>
  q.status === "expired" || (q.status === "sent" && Boolean(q.validUntil && q.validUntil < today));

/** Accepts a quote and prepares the draft invoice. Accepting twice changes nothing. */
export async function acceptQuote(
  id: string,
  by: { name: string | null; ip: string | null; userId: string | null },
  today = todayInAmsterdam(),
) {
  const accepted = await db.transaction(async (tx) => {
    const before = await lock(tx, id);
    if (before.flow !== "simple") throw new UserError("agreements.errors.toSign");
    if (before.status === "accepted" || before.status === "converted") return null;
    // By hand we may also accept one that just expired: the customer said yes on the phone.
    const allowed = by.userId ? ["sent", "expired"] : ["sent"];
    if (!allowed.includes(before.status) || (!by.userId && isExpired(before, today)))
      throw new UserError("quotes.errors.closed");
    const [after] = await tx
      .update(quotes)
      .set({
        status: "accepted",
        acceptedAt: new Date(),
        acceptedByName: by.name,
        acceptedIp: by.ip,
      })
      .where(eq(quotes.id, id))
      .returning();
    await recordAudit(
      { userId: by.userId, action: "update", entityType: "quote", entityId: id, before, after },
      tx,
    );
    // Nothing to charge: there is no invoice to make.
    const invoiceId = after.totalInclCents ? await draftIn(tx, after, by.userId, today) : null;
    const party = await readParty(tx, after);
    return { quote: after, invoiceId, name: by.name ?? party.snapshot.name };
  });
  if (accepted && !by.userId)
    await notifyTeam({
      type: "quote.accepted",
      values: { name: accepted.name, number: accepted.quote.number! },
      href: accepted.invoiceId ? `/invoices/${accepted.invoiceId}` : `/invoices/quotes/${id}`,
    });
  return accepted;
}
async function draftIn(tx: Tx, q: QuoteRow, userId: string | null, today: string) {
  const existing = await invoiceOfQuote(tx, q.id);
  if (existing) return existing.id;
  const lines = await linesOf(tx, q.id);
  const { invoice } = await createDraft(
    tx,
    {
      ...(await billTo(tx, {
        customerContactId: q.customerContactId,
        customerOrganisationId: q.customerOrganisationId,
      })),
      tradeNameId: q.tradeNameId,
      projectId: q.projectId,
      quoteId: q.id,
      language: q.language,
      serviceDateFrom: today,
      notes: q.notes,
      lines: lines.map((l) => ({
        serviceId: l.serviceId,
        description: l.description,
        quantity: Number(l.quantity),
        unitPriceCents: l.unitPriceCents,
        unitPriceInclCents: l.unitPriceInclCents,
        vatCode: l.vatCode,
      })),
    },
    userId,
    today,
  );
  return invoice.id;
}
/** The invoice of an accepted quote; makes the draft again if it was deleted or credited. */
export const invoiceFromQuote = (id: string, userId: string) =>
  db.transaction(async (tx) => {
    const q = await lock(tx, id);
    if (q.flow !== "simple") throw new UserError("agreements.errors.perPayment");
    if (q.status !== "accepted" && q.status !== "converted")
      throw new UserError("quotes.errors.notAccepted");
    if (!q.totalInclCents) throw new UserError("quotes.errors.free");
    return draftIn(tx, q, userId, todayInAmsterdam());
  });

export async function rejectQuote(id: string, userId: string) {
  await db.transaction(async (tx) => {
    const before = await lock(tx, id);
    const numbered = before.status === "draft" && before.number;
    if (!WAITING.includes(before.status) && !numbered) throw new UserError("quotes.errors.closed");
    if (before.flow === "contract") await revokeLinks(tx, id);
    const [after] = await tx
      .update(quotes)
      .set({ status: "rejected" })
      .where(eq(quotes.id, id))
      .returning();
    await recordAudit(
      { userId, action: "update", entityType: "quote", entityId: id, before, after },
      tx,
    );
  });
}
export async function expireQuotes(today = todayInAmsterdam()) {
  const simple = await db
    .update(quotes)
    .set({ status: "expired" })
    .where(
      and(
        eq(quotes.flow, "simple"),
        eq(quotes.status, "sent"),
        lt(quotes.validUntil, today),
        isNull(quotes.deletedAt),
      ),
    )
    .returning({ id: quotes.id });
  return [...simple, ...(await expireAgreements(today))];
}

// --- Reading ----------------------------------------------------------------
export async function listQuotes(f: {
  q?: string;
  status?: string;
  brand?: BrandFilter;
  projectId?: string;
  page?: number;
}) {
  const status = QUOTE_STATUSES.find((s) => s === f.status);
  const where = and(
    isNull(quotes.deletedAt),
    status ? eq(quotes.status, status) : undefined,
    f.projectId ? eq(quotes.projectId, f.projectId) : undefined,
    f.brand && f.brand !== "all" ? eq(tradeNames.brand, f.brand) : undefined,
    f.q?.trim()
      ? or(
          ilike(quotes.number, like(f.q)),
          ilike(contacts.firstName, like(f.q)),
          ilike(contacts.lastName, like(f.q)),
          ilike(organisations.name, like(f.q)),
        )
      : undefined,
  );
  const page = f.page ?? 1;
  const [rows, [{ n }]] = await Promise.all([
    db
      .select({ quote: quotes, tradeName: tradeNames.name, ...customerColumns })
      .from(quotes)
      .innerJoin(tradeNames, eq(tradeNames.id, quotes.tradeNameId))
      .leftJoin(contacts, eq(contacts.id, quotes.customerContactId))
      .leftJoin(organisations, eq(organisations.id, quotes.customerOrganisationId))
      .where(where)
      .orderBy(desc(quotes.createdAt))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db
      .select({ n: count() })
      .from(quotes)
      .innerJoin(tradeNames, eq(tradeNames.id, quotes.tradeNameId))
      .leftJoin(contacts, eq(contacts.id, quotes.customerContactId))
      .leftJoin(organisations, eq(organisations.id, quotes.customerOrganisationId))
      .where(where),
  ]);
  return {
    rows: rows.map(({ quote, tradeName, ...c }) => ({
      ...quote,
      tradeName,
      customer: customerName(c),
    })),
    total: n,
    pages: Math.max(1, Math.ceil(n / PAGE_SIZE)),
  };
}
export async function getQuote(id: string) {
  const [row] = await db
    .select({ quote: quotes, projectName: projects.name })
    .from(quotes)
    .leftJoin(projects, eq(projects.id, quotes.projectId))
    .where(and(eq(quotes.id, id), isNull(quotes.deletedAt)));
  if (!row) return null;
  const old = row.quote.replacesQuoteId;
  const [lines, invoice, [replaces], payments, signers, guardianContactId] = await Promise.all([
    linesOf(db, id),
    invoiceOfQuote(db, id),
    old
      ? db
          .select()
          .from(quotes)
          .where(
            and(
              eq(quotes.id, old),
              inArray(quotes.status, [...WAITING, "accepted"] as QuoteRow["status"][]),
            ),
          )
      : [],
    paymentsOf(db, id),
    signersOf(db, id),
    row.quote.flow === "contract" ? guardianOf(db, row.quote) : null,
  ]);
  return {
    ...row,
    lines,
    invoice,
    /** The open quote it takes the place of. */
    replaces,
    payments,
    signers,
    guardianContactId,
  };
}
/** How a quote is accepted: with one click, or signed as a contract. */
export async function quoteFlow(id: string) {
  const [q] = await db.select({ flow: quotes.flow }).from(quotes).where(eq(quotes.id, id));
  return q?.flow ?? null;
}
