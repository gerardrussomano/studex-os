import "server-only";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import {
  contacts,
  invoiceLines,
  invoices,
  organisations,
  payments,
  projectInstalments,
  projects,
  quotePayments,
  quotes,
  timeEntries,
  tradeNames,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import type { BrandFilter } from "@/lib/brand-filter";
import { fullName } from "@/lib/crm/name";
import { like } from "@/lib/crm/service";
import { quarterKey } from "@/lib/dates";
import { db, type Tx } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { todayInAmsterdam } from "@/lib/format";
import type { DocLanguage } from "@/lib/i18n/documents";
import { splitCustomer } from "@/lib/time/schemas";
import type { VatCode } from "@/lib/vat";
import { balancesOf, type InvoiceRow } from "./balances";
import { priceLines, type VatRule } from "./lines";
import { type CustomerRef, vatContext } from "./party";
import type { InvoiceValues } from "./schemas";
import type { InvoiceStatus } from "./status";

export interface DraftLine {
  id?: string | null;
  serviceId?: string | null;
  description: string;
  quantity: number;
  unitPriceCents: number;
  unitPriceInclCents?: number | null;
  vatCode: VatCode;
}
export const customerRef = (ref: string): CustomerRef => {
  const c = splitCustomer(ref);
  return { customerContactId: c.contactId, customerOrganisationId: c.organisationId };
};
export const customerKey = (r: CustomerRef) =>
  r.customerContactId
    ? `contact:${r.customerContactId}`
    : `organisation:${r.customerOrganisationId}`;

/** Reads the draft and locks it, so nobody issues or changes it meanwhile. */
export async function lockDraft(tx: Tx, id: string): Promise<InvoiceRow> {
  const [inv] = await tx.select().from(invoices).where(eq(invoices.id, id)).for("update");
  if (!inv || inv.deletedAt) throw new UserError("common.notFound");
  if (inv.status !== "draft") throw new UserError("invoices.errors.issued");
  return inv;
}
export const linesOf = (tx: Tx | typeof db, invoiceId: string) =>
  tx
    .select()
    .from(invoiceLines)
    .where(eq(invoiceLines.invoiceId, invoiceId))
    .orderBy(asc(invoiceLines.sortOrder));

/**
 * On a credit note every line keeps the VAT of the invoice it corrects,
 * whatever the settings say today.
 */
export async function ruleFor(tx: Tx, inv: InvoiceRow, today: string): Promise<VatRule> {
  if (inv.kind === "invoice") return (await vatContext(tx, today, inv.language)).rule;
  const [original] = await tx
    .select()
    .from(invoices)
    .where(eq(invoices.id, inv.creditedInvoiceId!));
  return (code) => {
    const row = original.vatBreakdown.find((b) => b.vatCode === code);
    if (!row) throw new UserError("invoices.errors.creditVat", "lines");
    return { vatCode: code, vatRateBp: row.rateBp };
  };
}

/** Stores the lines of a draft (keeping those with an id, so hours stay linked) and its totals. */
export async function writeLines(tx: Tx, inv: InvoiceRow, lines: DraftLine[], rule: VatRule) {
  const before = (await linesOf(tx, inv.id)).map((l) => l.id);
  const kept = new Set(lines.map((l) => l.id).filter((id) => id && before.includes(id)));
  const gone = before.filter((id) => !kept.has(id));
  if (gone.length) {
    await tx
      .update(timeEntries)
      .set({ invoiceLineId: null })
      .where(inArray(timeEntries.invoiceLineId, gone));
    await tx.delete(invoiceLines).where(inArray(invoiceLines.id, gone));
  }
  const { lines: priced, totals } = priceLines(lines, rule);
  const ids: string[] = [];
  for (const [sortOrder, l] of priced.entries()) {
    const values = {
      serviceId: l.serviceId ?? null,
      description: l.description,
      quantity: String(l.quantity),
      unitPriceCents: l.unitPriceCents,
      unitPriceInclCents: l.unitPriceInclCents ?? null,
      // The draft keeps the code that was chosen: the KOR is applied when it is issued.
      vatCode: lines[sortOrder].vatCode,
      vatRateBp: l.vatRateBp,
      lineExclCents: l.lineExclCents,
      lineVatCents: l.lineVatCents,
      sortOrder,
    };
    if (l.id && kept.has(l.id)) {
      await tx.update(invoiceLines).set(values).where(eq(invoiceLines.id, l.id));
      ids.push(l.id);
    } else {
      const [row] = await tx
        .insert(invoiceLines)
        .values({ ...values, invoiceId: inv.id })
        .returning({ id: invoiceLines.id });
      ids.push(row.id);
    }
  }
  const [after] = await tx.update(invoices).set(totals).where(eq(invoices.id, inv.id)).returning();
  return { invoice: after, lineIds: ids };
}

export interface DraftInput extends CustomerRef {
  tradeNameId: string;
  language: DocLanguage;
  lines: DraftLine[];
  projectId?: string | null;
  quoteId?: string | null;
  recurringInvoiceId?: string | null;
  autoDueAt?: Date | null;
  instalmentLabel?: string | null;
  serviceDateFrom?: string | null;
  serviceDateTo?: string | null;
  paymentTermsDays?: number;
  notes?: string | null;
}
/** Every way of making an invoice ends here: a draft, without a number. */
export async function createDraft(
  tx: Tx,
  input: DraftInput,
  userId: string | null,
  today = todayInAmsterdam(),
) {
  const { lines, ...values } = input;
  const [tradeName] = await tx
    .select()
    .from(tradeNames)
    .where(eq(tradeNames.id, input.tradeNameId));
  if (!tradeName) throw new UserError("common.required", "tradeNameId");
  const [row] = await tx
    .insert(invoices)
    .values({
      ...values,
      paymentTermsDays: input.paymentTermsDays ?? tradeName.paymentTermsDays,
      createdBy: userId,
    })
    .returning();
  const { invoice, lineIds } = await writeLines(tx, row, lines, await ruleFor(tx, row, today));
  await recordAudit(
    { userId, action: "create", entityType: "invoice", entityId: row.id, after: invoice },
    tx,
  );
  return { invoice, lineIds };
}

/** Lines as typed: with VAT included, the price somebody typed is the final one. */
export const typedLines = <L extends DraftLine>(lines: L[], pricesIncludeVat?: boolean): L[] =>
  lines.map((l) => ({ ...l, unitPriceInclCents: pricesIncludeVat ? l.unitPriceCents : null }));

export async function saveInvoice(v: InvoiceValues, userId: string): Promise<string> {
  const { id, customer, lines: typed, pricesIncludeVat, ...values } = v;
  const lines = typedLines(typed, pricesIncludeVat);
  return db.transaction(async (tx) => {
    const ref = customerRef(customer);
    if (!id) return (await createDraft(tx, { ...values, ...ref, lines }, userId)).invoice.id;
    const before = await lockDraft(tx, id);
    const linesBefore = await linesOf(tx, id);
    const [row] = await tx
      .update(invoices)
      .set(
        before.kind === "invoice"
          ? { ...values, ...ref }
          : // Who and what a credit note is about comes from the invoice it corrects.
            { notes: values.notes },
      )
      .where(eq(invoices.id, id))
      .returning();
    const { invoice: after } = await writeLines(
      tx,
      row,
      lines,
      await ruleFor(tx, row, todayInAmsterdam()),
    );
    await recordAudit(
      {
        userId,
        action: "update",
        entityType: "invoice",
        entityId: id,
        before: { ...before, lines: linesBefore },
        after: { ...after, lines: await linesOf(tx, id) },
      },
      tx,
    );
    return id;
  });
}

/** Hours and instalments on this document can be invoiced again. */
export async function releaseSources(tx: Tx, invoiceId: string) {
  const ids = (await linesOf(tx, invoiceId)).map((l) => l.id);
  if (ids.length)
    await tx
      .update(timeEntries)
      .set({ invoiceLineId: null })
      .where(inArray(timeEntries.invoiceLineId, ids));
  await tx
    .update(projectInstalments)
    .set({ invoiceId: null, invoicedCents: null })
    .where(eq(projectInstalments.invoiceId, invoiceId));
  await tx
    .update(quotePayments)
    .set({ invoiceId: null })
    .where(eq(quotePayments.invoiceId, invoiceId));
}

/** Only drafts: an issued invoice is corrected with a credit note. */
export async function deleteDraft(id: string, userId: string) {
  await db.transaction(async (tx) => {
    const before = await lockDraft(tx, id);
    await releaseSources(tx, id);
    await tx.update(invoices).set({ deletedAt: new Date() }).where(eq(invoices.id, id));
    await recordAudit(
      { userId, action: "delete", entityType: "invoice", entityId: id, before },
      tx,
    );
  });
}

export async function setRemindersPaused(id: string, paused: boolean, userId: string) {
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(invoices).where(eq(invoices.id, id)).for("update");
    if (!before || before.deletedAt) throw new UserError("common.notFound");
    const [after] = await tx
      .update(invoices)
      .set({ remindersPaused: paused })
      .where(eq(invoices.id, id))
      .returning();
    await recordAudit(
      { userId, action: "update", entityType: "invoice", entityId: id, before, after },
      tx,
    );
  });
}

// --- Reading ----------------------------------------------------------------
/** Quarters and years with issued documents, newest first: "2027-Q1", "2027"… */
export async function issuedPeriods(today = todayInAmsterdam()): Promise<string[]> {
  const [{ first }] = await db
    .select({ first: sql<string | null>`min(${invoices.issueDate})::text` })
    .from(invoices)
    .where(and(ne(invoices.status, "draft"), isNull(invoices.deletedAt)));
  if (!first) return [];
  const out: string[] = [];
  for (let y = Number(today.slice(0, 4)); y >= Number(first.slice(0, 4)); y--) {
    out.push(String(y));
    for (const q of [4, 3, 2, 1]) {
      const key = `${y}-Q${q}`;
      if (key <= quarterKey(today) && key >= quarterKey(first)) out.push(key);
    }
  }
  return out;
}

export const PAGE_SIZE = 25;
export const INVOICE_FILTERS = ["draft", "open", "overdue", "paid", "credited"] as const;
const STATUS: Record<(typeof INVOICE_FILTERS)[number], InvoiceStatus[]> = {
  draft: ["draft"],
  open: ["issued", "sent", "partially_paid", "overdue"],
  overdue: ["overdue"],
  paid: ["paid"],
  credited: ["credited"],
};
export interface InvoiceFilters {
  q?: string;
  status?: string;
  brand?: BrandFilter;
  projectId?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}
export const customerColumns = {
  firstName: contacts.firstName,
  lastName: contacts.lastName,
  organisationName: organisations.name,
};
export const customerName = (r: {
  firstName: string | null;
  lastName: string | null;
  organisationName: string | null;
}) =>
  r.firstName
    ? fullName({ firstName: r.firstName, lastName: r.lastName })
    : (r.organisationName ?? "");

export async function listInvoices(f: InvoiceFilters) {
  const status = STATUS[f.status as keyof typeof STATUS];
  const where: SQL | undefined = and(
    isNull(invoices.deletedAt),
    status ? inArray(invoices.status, status) : undefined,
    f.projectId ? eq(invoices.projectId, f.projectId) : undefined,
    f.brand && f.brand !== "all" ? eq(tradeNames.brand, f.brand) : undefined,
    f.from ? gte(invoices.issueDate, f.from) : undefined,
    f.to ? lte(invoices.issueDate, f.to) : undefined,
    f.q?.trim()
      ? or(
          ilike(invoices.number, like(f.q)),
          ilike(contacts.firstName, like(f.q)),
          ilike(contacts.lastName, like(f.q)),
          ilike(organisations.name, like(f.q)),
          ilike(projects.name, like(f.q)),
        )
      : undefined,
  );
  const page = f.page ?? 1;
  const limit = f.limit ?? PAGE_SIZE;
  const base = db
    .select({
      invoice: invoices,
      tradeName: tradeNames.name,
      projectName: projects.name,
      ...customerColumns,
    })
    .from(invoices)
    .innerJoin(tradeNames, eq(tradeNames.id, invoices.tradeNameId))
    .leftJoin(contacts, eq(contacts.id, invoices.customerContactId))
    .leftJoin(organisations, eq(organisations.id, invoices.customerOrganisationId))
    .leftJoin(projects, eq(projects.id, invoices.projectId))
    .where(where)
    // Drafts first (they need work), then the newest numbers.
    .orderBy(desc(isNull(invoices.issueDate)), desc(invoices.issueDate), desc(invoices.createdAt))
    .limit(limit)
    .offset((page - 1) * limit);
  const [rows, [{ n }]] = await Promise.all([
    base,
    db
      .select({ n: count() })
      .from(invoices)
      .innerJoin(tradeNames, eq(tradeNames.id, invoices.tradeNameId))
      .leftJoin(contacts, eq(contacts.id, invoices.customerContactId))
      .leftJoin(organisations, eq(organisations.id, invoices.customerOrganisationId))
      .leftJoin(projects, eq(projects.id, invoices.projectId))
      .where(where),
  ]);
  const ids = rows.map((r) => r.invoice.id);
  const notes = ids.length
    ? await db
        .select()
        .from(invoices)
        .where(
          and(
            inArray(invoices.creditedInvoiceId, ids),
            eq(invoices.kind, "credit_note"),
            isNull(invoices.deletedAt),
          ),
        )
    : [];
  const open = new Map(
    balancesOf([
      ...rows.map((r) => r.invoice).filter((i) => i.kind === "invoice" && i.status !== "draft"),
      ...notes.filter((x) => x.status !== "draft"),
    ]).map((b) => [b.invoice.id, b.openCents]),
  );
  return {
    rows: rows.map(({ invoice, tradeName, projectName, ...c }) => ({
      ...invoice,
      tradeName,
      projectName,
      customer: invoice.customerSnapshot?.name ?? customerName(c),
      openCents: open.get(invoice.id) ?? 0,
    })),
    total: n,
    pages: Math.max(1, Math.ceil(n / limit)),
  };
}
export type InvoiceListRow = Awaited<ReturnType<typeof listInvoices>>["rows"][number];

/** An invoice with everything its page shows. */
export async function getInvoice(id: string) {
  const [row] = await db
    .select({
      invoice: invoices,
      tradeName: tradeNames,
      projectName: projects.name,
      quoteNumber: quotes.number,
      ...customerColumns,
    })
    .from(invoices)
    .innerJoin(tradeNames, eq(tradeNames.id, invoices.tradeNameId))
    .leftJoin(contacts, eq(contacts.id, invoices.customerContactId))
    .leftJoin(organisations, eq(organisations.id, invoices.customerOrganisationId))
    .leftJoin(projects, eq(projects.id, invoices.projectId))
    .leftJoin(quotes, eq(quotes.id, invoices.quoteId))
    .where(and(eq(invoices.id, id), isNull(invoices.deletedAt)));
  if (!row) return null;
  const { invoice, tradeName, projectName, quoteNumber, ...c } = row;
  const familyId = invoice.creditedInvoiceId ?? invoice.id;
  const [lines, paid, family] = await Promise.all([
    linesOf(db, id),
    db
      .select()
      .from(payments)
      .where(and(eq(payments.invoiceId, id), isNull(payments.deletedAt)))
      .orderBy(asc(payments.paidAt)),
    db
      .select()
      .from(invoices)
      .where(
        and(
          or(eq(invoices.id, familyId), eq(invoices.creditedInvoiceId, familyId)),
          isNull(invoices.deletedAt),
        ),
      )
      .orderBy(asc(invoices.createdAt)),
  ]);
  const open =
    balancesOf(family.filter((x) => x.status !== "draft")).find((b) => b.invoice.id === id)
      ?.openCents ?? 0;
  const credits = family.filter((x) => x.creditedInvoiceId === invoice.id);
  const issued = invoice.kind === "invoice" && invoice.status !== "draft";
  const [plan] =
    invoice.quoteId && invoice.projectId
      ? await db
          .select({ id: projectInstalments.id })
          .from(projectInstalments)
          .where(eq(projectInstalments.projectId, invoice.projectId))
          .limit(1)
      : [];
  return {
    invoice,
    tradeName,
    projectName,
    quoteNumber,
    /** Made from a quote on a project that also has a payment plan: easy to invoice twice. */
    planned: Boolean(plan),
    /** Paid beyond the total. With credit notes the difference is open on the note. */
    overpaidCents:
      issued && !credits.some((x) => x.status !== "draft")
        ? Math.max(0, invoice.amountPaidCents - invoice.totalInclCents)
        : 0,
    customer: invoice.customerSnapshot?.name ?? customerName(c),
    lines,
    payments: paid,
    /** The invoice a credit note corrects. */
    original: invoice.creditedInvoiceId ? family.find((x) => x.id === familyId) : undefined,
    creditNotes: credits,
    openCents: open,
  };
}
export type InvoiceDetail = NonNullable<Awaited<ReturnType<typeof getInvoice>>>;
