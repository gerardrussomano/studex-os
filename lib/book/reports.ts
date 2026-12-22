import "server-only";
import { and, asc, eq, gte, isNull, lte, ne, sql } from "drizzle-orm";
import {
  expenseCategories,
  expenses,
  invoices,
  manualIncome,
  mileageEntries,
  payments,
  projects,
  taxEvents,
  tradeNames,
} from "@/db/schema";
import type { LocalizedText } from "@/db/schema/company";
import { addMonths, amsterdamParts, startOfMonth } from "@/lib/dates";
import { db } from "@/lib/db";
import { openBalances } from "@/lib/invoices/balances";
import { getSetting } from "@/lib/settings";
import { allocate, type VatCode } from "@/lib/vat";
import { FILING_PERIOD, periodOf, resolvePeriod } from "@/lib/period";
import { korOn, type KorPeriod } from "@/lib/vat/kor";
import { buildVatReturn, reverseVat } from "@/lib/vat/return";

export interface Range {
  from: string;
  to: string;
}
const between = (col: typeof expenses.date | typeof manualIncome.date, r: Range) =>
  and(gte(col, r.from), lte(col, r.to));

/** Money received on invoices in the period, split into net and VAT. */
export async function invoiceIncome(r: Range) {
  const running = db.$with("running").as(
    db
      .select({
        id: payments.id,
        invoiceId: payments.invoiceId,
        amount: payments.amountCents,
        paidAt: payments.paidAt,
        method: payments.method,
        after:
          sql<number>`(sum(${payments.amountCents}) over (partition by ${payments.invoiceId} order by ${payments.paidAt}, ${payments.createdAt}, ${payments.id}))::int`.as(
            "after_cents",
          ),
      })
      .from(payments)
      .where(isNull(payments.deletedAt)),
  );
  const rows = await db
    .with(running)
    .select({
      id: running.id,
      amount: running.amount,
      paidAt: running.paidAt,
      method: running.method,
      after: running.after,
      number: invoices.number,
      customer: invoices.customerSnapshot,
      tradeNameId: invoices.tradeNameId,
      total: invoices.totalInclCents,
      subtotal: invoices.subtotalExclCents,
    })
    .from(running)
    .innerJoin(invoices, eq(invoices.id, running.invoiceId))
    .where(
      sql`(${running.paidAt} at time zone 'Europe/Amsterdam')::date between ${r.from} and ${r.to}`,
    )
    .orderBy(asc(running.paidAt));
  return rows.map((p) => {
    const net = allocate(p.after - p.amount, p.after, p.total, p.subtotal);
    return {
      id: p.id,
      date: amsterdamParts(p.paidAt).date,
      number: p.number,
      customer: p.customer?.name ?? null,
      tradeNameId: p.tradeNameId as string | null,
      method: p.method,
      amountCents: p.amount,
      netCents: net,
      vatCents: p.amount - net,
    };
  });
}

/** What a cost really costs: without the VAT that is claimed back. */
function costOf(e: typeof expenses.$inferSelect, kor: KorPeriod, reverseRateBp: number) {
  if (!korOn(kor, e.date)) return e.amountInclCents - e.vatAmountCents;
  return (
    e.amountInclCents +
    (e.vatCode === "reverse_charge_eu" ? reverseVat(e.amountInclCents, reverseRateBp) : 0)
  );
}
const korIn = (kor: KorPeriod, r: Range) =>
  kor.enabled && (!kor.since || kor.since <= r.to) && (!kor.until || kor.until >= r.from);

export interface PnlFigures {
  invoiced: number;
  other: number;
  income: number;
  expenses: number;
  mileage: number;
  costs: number;
  result: number;
}
const zero = (): PnlFigures => ({
  invoiced: 0,
  other: 0,
  income: 0,
  expenses: 0,
  mileage: 0,
  costs: 0,
  result: 0,
});
type Line = "invoiced" | "other" | "expenses" | "mileage";
function add(f: PnlFigures, line: Line, cents: number) {
  f[line] += cents;
  f.income = f.invoiced + f.other;
  f.costs = f.expenses + f.mileage;
  f.result = f.income - f.costs;
}

/**
 * Profit and loss on a cash basis for income (what was received) and by
 * document date for costs, excluding VAT. Costs without a trade name are
 * shared and shown in their own column.
 */
export async function profitAndLoss(r: Range) {
  const [names, income, manual, costs, trips, kor, rates, categories] = await Promise.all([
    db.select().from(tradeNames).orderBy(asc(tradeNames.sortOrder), asc(tradeNames.createdAt)),
    invoiceIncome(r),
    db
      .select()
      .from(manualIncome)
      .where(and(isNull(manualIncome.deletedAt), between(manualIncome.date, r))),
    db
      .select()
      .from(expenses)
      .where(and(isNull(expenses.archivedAt), between(expenses.date, r))),
    db
      .select({ trip: mileageEntries, tradeNameId: projects.tradeNameId })
      .from(mileageEntries)
      .leftJoin(projects, eq(projects.id, mileageEntries.projectId))
      .where(
        and(
          isNull(mileageEntries.deletedAt),
          gte(mileageEntries.date, r.from),
          lte(mileageEntries.date, r.to),
        ),
      ),
    getSetting("vat.kor"),
    getSetting("vat.rates"),
    db.select().from(expenseCategories).orderBy(asc(expenseCategories.sortOrder)),
  ]);
  const columns = [
    ...names.map((n) => ({ id: n.id as string | null, name: n.name as string | null, ...zero() })),
    { id: null as string | null, name: null as string | null, ...zero() },
  ];
  /** The same figures per trade name and month, under "id:month". */
  const cells = new Map<string, PnlFigures>();
  const total = zero();
  const months: ({ key: string } & PnlFigures)[] = [];
  for (let d = startOfMonth(r.from); d <= r.to; d = addMonths(d, 1))
    months.push({ key: d.slice(0, 7), ...zero() });
  const byCategory = new Map<string, Map<string | null, number>>();
  const book = (line: Line, tradeNameId: string | null, date: string, cents: number) => {
    add(total, line, cents);
    const column = columns.find((c) => c.id === tradeNameId) ?? columns.at(-1)!;
    add(column, line, cents);
    const key = `${column.id}:${date.slice(0, 7)}`;
    if (!cells.has(key)) cells.set(key, zero());
    add(cells.get(key)!, line, cents);
    add(
      months.find((m) => m.key === date.slice(0, 7))!,
      line,
      cents,
    );
  };
  for (const p of income) book("invoiced", p.tradeNameId, p.date, p.netCents);
  for (const m of manual) book("other", m.tradeNameId, m.date, m.amountExclCents);
  for (const e of costs) {
    const cents = costOf(e, kor, rates.standard_21);
    book("expenses", e.tradeNameId, e.date, cents);
    const c = byCategory.get(e.categoryId) ?? new Map<string | null, number>();
    c.set(e.tradeNameId, (c.get(e.tradeNameId) ?? 0) + cents);
    byCategory.set(e.categoryId, c);
  }
  for (const { trip, tradeNameId } of trips)
    book("mileage", tradeNameId, trip.date, trip.amountCents);
  return {
    columns,
    total,
    months,
    cells,
    kor: korIn(kor, r),
    categories: categories
      .flatMap((c) => {
        const cells = byCategory.get(c.id);
        if (!cells) return [];
        return [
          {
            id: c.id,
            name: c.name as LocalizedText,
            cells: columns.map((x) => cells.get(x.id) ?? 0),
            cents: [...cells.values()].reduce((a, b) => a + b, 0),
          },
        ];
      })
      .sort((a, b) => b.cents - a.cents),
  };
}
export type ProfitAndLoss = Awaited<ReturnType<typeof profitAndLoss>>;

/** Issued documents (invoices and credit notes) dated in the period. */
export const issuedIn = (r: Range) =>
  db
    .select()
    .from(invoices)
    .where(
      and(
        ne(invoices.status, "draft"),
        isNull(invoices.deletedAt),
        gte(invoices.issueDate, r.from),
        lte(invoices.issueDate, r.to),
      ),
    )
    .orderBy(asc(invoices.issueDate), asc(invoices.number));

/** The VAT return of a period: sales by invoice date, purchases by receipt date. */
export async function vatReport(r: Range) {
  const [docs, manual, costs, rates, kor] = await Promise.all([
    issuedIn(r),
    db
      .select()
      .from(manualIncome)
      .where(and(isNull(manualIncome.deletedAt), between(manualIncome.date, r))),
    db
      .select()
      .from(expenses)
      .where(and(isNull(expenses.archivedAt), between(expenses.date, r))),
    getSetting("vat.rates"),
    getSetting("vat.kor"),
  ]);
  const report = buildVatReturn({
    sales: [
      ...docs.flatMap((d) => d.vatBreakdown.map((b) => ({ ...b, vatCode: b.vatCode as VatCode }))),
      ...manual.map((m) => ({
        vatCode: m.vatCode,
        baseCents: m.amountExclCents,
        vatCents: m.vatAmountCents,
      })),
    ],
    expenses: costs.map((e) => ({
      vatCode: e.vatCode,
      inclCents: e.amountInclCents,
      vatCents: e.vatAmountCents,
      kor: korOn(kor, e.date),
    })),
    reverseRateBp: rates.standard_21,
  });
  const eu = new Map<string, { name: string; vatNumber: string; baseCents: number }>();
  const intoEu = (name: string, vatNumber: string, cents: number) => {
    const key = vatNumber || `?${name}`;
    const row = eu.get(key) ?? { name, vatNumber, baseCents: 0 };
    row.baseCents += cents;
    eu.set(key, row);
  };
  for (const d of docs)
    for (const b of d.vatBreakdown)
      if (b.vatCode === "reverse_charge_eu")
        intoEu(d.customerSnapshot?.name ?? "", d.customerSnapshot?.vatNumber ?? "", b.baseCents);
  for (const m of manual)
    if (m.vatCode === "reverse_charge_eu") intoEu(m.description, "", m.amountExclCents);
  return { report, kor: korIn(kor, r), euCustomers: [...eu.values()], documents: docs.length };
}

/** The deadline of a return in the tax calendar. */
export async function vatDeadline(periodKey: string) {
  const [e] = await db
    .select()
    .from(taxEvents)
    .where(and(eq(taxEvents.ruleCode, "vat_return"), eq(taxEvents.periodKey, periodKey)));
  return e ?? null;
}

/** Turnover of a year for the KOR threshold: issued invoices and other income, excluding VAT. */
export async function turnover(year: number): Promise<number> {
  const r = { from: `${year}-01-01`, to: `${year}-12-31` };
  const [[a], [b]] = await Promise.all([
    db
      .select({ n: sql<number>`coalesce(sum(${invoices.subtotalExclCents}), 0)::int` })
      .from(invoices)
      .where(
        and(
          ne(invoices.status, "draft"),
          gte(invoices.issueDate, r.from),
          lte(invoices.issueDate, r.to),
        ),
      ),
    db
      .select({ n: sql<number>`coalesce(sum(${manualIncome.amountExclCents}), 0)::int` })
      .from(manualIncome)
      .where(and(isNull(manualIncome.deletedAt), between(manualIncome.date, r))),
  ]);
  return a.n + b.n;
}

/** Invoices waiting for money (after their credit notes), and how much of it is late. */
export async function receivables(today: string, tradeNameId?: string) {
  const open = (await openBalances()).filter(
    (b) => b.openCents > 0 && (!tradeNameId || b.invoice.tradeNameId === tradeNameId),
  );
  const late = open.filter((b) => b.invoice.dueDate && b.invoice.dueDate < today);
  const sum = (list: typeof open) => list.reduce((n, b) => n + b.openCents, 0);
  return {
    openCents: sum(open),
    openCount: open.length,
    lateCents: sum(late),
    lateCount: late.length,
  };
}

/** The money part of the dashboard, for one trade name or for all. VAT is always the whole company's. */
export async function moneySummary(today: string, tradeNameId?: string) {
  const year = resolvePeriod({}, today, "year");
  const [frequency, kor] = await Promise.all([
    getSetting("vat.filingFrequency"),
    getSetting("vat.kor"),
  ]);
  const vatPeriod = resolvePeriod({}, today, FILING_PERIOD[frequency]);
  const [pnl, open, vat, deadline, sold] = await Promise.all([
    profitAndLoss(year),
    receivables(today, tradeNameId),
    vatReport(vatPeriod),
    vatDeadline(vatPeriod.key!),
    korOn(kor, today) && kor.thresholdCents ? turnover(Number(year.key)) : null,
  ]);
  const of = (keep: (month: string) => boolean) =>
    pnl.months
      .filter((m) => keep(m.key))
      .map((m) => (tradeNameId ? pnl.cells.get(`${tradeNameId}:${m.key}`) : m))
      .reduce(
        (a, m) => ({ income: a.income + (m?.income ?? 0), costs: a.costs + (m?.costs ?? 0) }),
        {
          income: 0,
          costs: 0,
        },
      );
  const quarter = of((k) => periodOf("quarter", `${k}-01`) === periodOf("quarter", today));
  return {
    month: of((k) => k === today.slice(0, 7)).income,
    quarter: quarter.income,
    year: of(() => true).income,
    costs: quarter.costs,
    ...open,
    vat: { period: vatPeriod, cents: vat.report.balance, kor: vat.kor, deadline },
    kor:
      sold !== null && sold * 100 >= kor.thresholdCents! * kor.warnAtPercent
        ? { cents: sold, limitCents: kor.thresholdCents! }
        : null,
  };
}
