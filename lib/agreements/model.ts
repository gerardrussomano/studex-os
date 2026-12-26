import "server-only";
import { and, asc, desc, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import {
  contacts,
  type ContractPerson,
  type ContractSnapshot,
  quoteLines,
  quotePayments,
  quotes,
  quoteSigners,
  services,
  tradeNames,
} from "@/db/schema";
import { fullName } from "@/lib/crm/name";
import { db, type Tx } from "@/lib/db";
import { type DocLanguage, docTranslator, formatDocDate } from "@/lib/i18n/documents";
import { localText } from "@/lib/i18n/local-text";
import { documentProblems } from "@/lib/invoices/check";
import { priceLines } from "@/lib/invoices/lines";
import { legalNotesFor, readParty, readSeller, vatContext } from "@/lib/invoices/party";
import type { PdfBrand } from "@/lib/pdf/theme";
import { activeTerms, type TermsRow } from "@/lib/terms/service";
import { countryName, paymentMoment } from "./labels";
import { ageOn } from "./period";
import { mergeTerms, openGaps, type TermsField } from "./text";

type Reader = Tx | typeof db;
export type QuoteRow = typeof quotes.$inferSelect;
export type SignerRow = typeof quoteSigners.$inferSelect;
export type PaymentRow = typeof quotePayments.$inferSelect;

/** Something that has to be put right before a contract can go out to be signed. */
export interface Blocker {
  /** Message key under agreements.problems. */
  key: string;
  values?: Record<string, string>;
  href?: string;
}

/** Only new quotes of a trade name that signs contracts, and only for private persons. */
export async function flowFor(
  tx: Reader,
  tradeNameId: string,
  customerContactId: string | null,
): Promise<"simple" | "contract"> {
  if (!customerContactId) return "simple";
  const [name] = await tx.select().from(tradeNames).where(eq(tradeNames.id, tradeNameId));
  const [c] = await tx.select().from(contacts).where(eq(contacts.id, customerContactId));
  return name?.contractSigning && c && c.kind !== "business" ? "contract" : "simple";
}
/** What the chosen services cover, for somebody who doesn't write it out. */
export async function catalogueTexts(
  tx: Reader,
  serviceIds: (string | null | undefined)[],
  lang: DocLanguage,
) {
  const ids = [...new Set(serviceIds.filter((x): x is string => Boolean(x)))];
  const rows = ids.length ? await tx.select().from(services).where(inArray(services.id, ids)) : [];
  const all = (key: "includes" | "excludes") =>
    ids.flatMap((id) => localText(rows.find((r) => r.id === id)?.[key], lang) || []).join("\n") ||
    null;
  return { includesText: all("includes"), excludesText: all("excludes") };
}

export const paymentsOf = (tx: Reader, quoteId: string) =>
  tx
    .select()
    .from(quotePayments)
    .where(eq(quotePayments.quoteId, quoteId))
    .orderBy(asc(quotePayments.sortOrder));
export const signersOf = async (tx: Reader, quoteId: string) => {
  const order = ["student", "guardian", "studex"];
  const rows = await tx.select().from(quoteSigners).where(eq(quoteSigners.quoteId, quoteId));
  return rows.sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role));
};
/** Whoever was chosen as the guardian while the quote is a draft; else the parent who pays. */
export async function guardianOf(tx: Reader, q: QuoteRow): Promise<string | null> {
  const [chosen] = await tx
    .select()
    .from(quoteSigners)
    .where(and(eq(quoteSigners.quoteId, q.id), eq(quoteSigners.role, "guardian")));
  if (chosen?.contactId) return chosen.contactId;
  const [c] = await tx.select().from(contacts).where(eq(contacts.id, q.customerContactId!));
  return c?.payerContactId ?? null;
}

const blank = (v: string | null | undefined) => !v?.trim();
type Contact = typeof contacts.$inferSelect;
const personOf = (c: Contact, lang: DocLanguage): ContractPerson => ({
  name: fullName(c),
  email: c.email?.trim() ?? "",
  phone: c.phone ?? undefined,
  addressLines: [
    c.addressLine1,
    c.addressLine2,
    [c.postalCode, c.city].filter(Boolean).join(" "),
  ].filter((x): x is string => Boolean(x?.trim())),
  country: countryName(c.country, lang),
});

export interface AgreementDraft {
  contract: ContractSnapshot;
  blockers: Blocker[];
  terms: TermsRow | null;
  brand: PdfBrand;
  tradeName: typeof tradeNames.$inferSelect;
  student: Contact;
  guardian: Contact | null;
  minor: boolean;
}
/** The contract as it would go out today, and everything that still stops it. */
export async function draftAgreement(
  tx: Reader,
  q: QuoteRow,
  today: string,
): Promise<AgreementDraft> {
  const lang = q.language;
  const t = docTranslator(lang);
  const blockers: Blocker[] = [];
  const stop = (key: string, href?: string, values?: Record<string, string>) =>
    blockers.push({ key, href, values });
  const edit = `/invoices/quotes/${q.id}/edit`;

  // --- Studex
  const { tradeName, company, snapshot } = await readSeller(tx, q.tradeNameId);
  const settings = "/settings/company";
  const phone = company?.phone?.trim() || undefined;
  if (blank(company?.legalName)) stop("legalName", settings);
  if (!company?.legalForm) stop("legalForm", settings);
  if ([company?.addressLine1, company?.postalCode, company?.city].some(blank))
    stop("address", settings);
  if (blank(company?.kvkNumber)) stop("kvkNumber", settings);
  if (blank(company?.vatNumber) && !company?.vatNumberPendingBy) stop("vatNumber", settings);
  if (blank(snapshot.email)) stop("companyEmail", settings);
  if (!phone) stop("companyPhone", settings);

  // --- The customer
  const [student] = await tx.select().from(contacts).where(eq(contacts.id, q.customerContactId!));
  const contact = `/contacts/${student.id}/edit`;
  const who = { name: fullName(student) };
  const reachable = (c: Contact, href: string) => {
    const name = { name: fullName(c) };
    if (blank(c.lastName)) stop("personName", href, name);
    if (blank(c.email)) stop("personEmail", href, name);
    if ([c.addressLine1, c.postalCode, c.city].some(blank)) stop("personAddress", href, name);
  };
  reachable(student, contact);
  if (!student.dateOfBirth) stop("birth", contact, who);
  const minor = Boolean(student.dateOfBirth && ageOn(student.dateOfBirth, today) < 18);
  let guardian: Contact | null = null;
  if (minor) {
    const guardianId = await guardianOf(tx, q);
    if (guardianId)
      [guardian = null] = await tx.select().from(contacts).where(eq(contacts.id, guardianId));
    if (!guardian || guardian.id === student.id || guardian.deletedAt || guardian.anonymisedAt) {
      guardian = null;
      stop("guardian", edit, who);
    } else {
      const href = `/contacts/${guardian.id}/edit`;
      reachable(guardian, href);
      if (guardian.dateOfBirth && ageOn(guardian.dateOfBirth, today) < 18)
        stop("guardianMinor", edit, { name: fullName(guardian) });
      const same = (x: string | null) => x?.trim().toLowerCase();
      if (!blank(guardian.email) && same(guardian.email) === same(student.email))
        stop("sameEmail", href);
    }
  }

  // --- Service, price and payments
  const stored = (
    await tx
      .select()
      .from(quoteLines)
      .where(eq(quoteLines.quoteId, q.id))
      .orderBy(asc(quoteLines.sortOrder))
  ).map((l) => ({ ...l, quantity: Number(l.quantity) }));
  const vat = await vatContext(tx, today, lang);
  const { lines, totals } = priceLines(stored, vat.rule);
  const party = await readParty(tx, q);
  for (const p of documentProblems({
    kind: "quote",
    companyMissing: [],
    customer: party.fields,
    serviceDateFrom: null,
    lines,
    totalInclCents: totals.totalInclCents,
    kor: vat.kor,
    texts: vat.texts,
  }))
    stop(p, p.endsWith("Text") ? "/settings/tax" : edit);
  if (totals.totalInclCents === 0) stop("free", edit);
  if (blank(q.includesText)) stop("includes", edit);
  if (!q.validUntil || q.validUntil < today) stop("validUntil", edit);
  const payments = await paymentsOf(tx, q.id);
  if (payments.reduce((n, p) => n + p.amountCents, 0) !== totals.totalInclCents)
    stop("payments", edit);

  // --- General conditions
  const terms = await activeTerms(tx, q.tradeNameId, lang);
  if (!terms) stop("terms", `/settings/terms?brand=${tradeName.slug}&lang=${lang}`, { lang });
  const fields: Partial<Record<TermsField, string>> = {
    "terms.date": terms ? formatDocDate(terms.versionDate, lang) : "",
    "company.legalName": company?.legalName?.trim() ?? "",
    "company.legalForm": company?.legalForm ?? "",
    "company.address": snapshot.addressLines.join(", "),
    "company.kvkNumber": company?.kvkNumber ?? "",
    "company.vatNumber":
      company?.vatNumber || (company?.vatNumberPendingBy ? t("contract.vatPending") : ""),
    "company.phone": phone ?? "",
    "company.email": snapshot.email ?? "",
  };
  const body = mergeTerms(terms?.body ?? "", fields);
  const withdrawalForm = mergeTerms(terms?.withdrawalForm ?? "", fields);
  const gaps = openGaps(
    body,
    withdrawalForm,
    q.includesText,
    q.excludesText,
    q.introText,
    q.notes,
    ...lines.map((l) => l.description),
    ...payments.flatMap((p) => [p.label, p.milestone]),
  );
  if (gaps.length) stop("gaps", edit, { gaps: gaps.join(", ") });

  return {
    contract: {
      seller: {
        ...snapshot,
        legalForm: company?.legalForm ?? "",
        phone,
        country: countryName(snapshot.country, lang),
      },
      student: { ...personOf(student, lang), dateOfBirth: student.dateOfBirth ?? undefined },
      guardian: guardian ? personOf(guardian, lang) : undefined,
      issueDate: today,
      validUntil: q.validUntil ?? today,
      intro: q.introText ?? undefined,
      notes: q.notes ?? undefined,
      includes: q.includesText ?? "",
      excludes: q.excludesText ?? "",
      lines: lines.map((l) => ({
        description: l.description,
        quantity: l.quantity,
        totalInclCents: l.lineExclCents + l.lineVatCents,
      })),
      subtotalExclCents: totals.subtotalExclCents,
      totalInclCents: totals.totalInclCents,
      vatBreakdown: totals.vatBreakdown,
      legalNotes: legalNotesFor(lines, vat),
      payments: payments.map((p) => ({
        label: p.label,
        amountCents: p.amountCents,
        when: paymentMoment(p, lang),
      })),
      terms: {
        id: terms?.id ?? "",
        version: terms?.version ?? 0,
        date: terms?.versionDate ?? today,
        body,
        withdrawalForm,
      },
    },
    blockers,
    terms,
    brand: tradeName.brand,
    tradeName,
    student,
    guardian,
    minor,
  };
}

/** Contracts that went out in somebody's name or that they sign as a guardian. */
export async function contractsOf(contactId: string) {
  const mine = db
    .select({ id: quoteSigners.quoteId })
    .from(quoteSigners)
    .where(eq(quoteSigners.contactId, contactId));
  return db
    .select({
      id: quotes.id,
      number: quotes.number,
      status: quotes.status,
      totalInclCents: quotes.totalInclCents,
      signed: isNotNull(quotes.signedFileId),
    })
    .from(quotes)
    .where(
      and(
        eq(quotes.flow, "contract"),
        isNull(quotes.deletedAt),
        isNotNull(quotes.number),
        or(eq(quotes.customerContactId, contactId), inArray(quotes.id, mine)),
      ),
    )
    .orderBy(desc(quotes.createdAt));
}
