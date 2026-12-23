import { korOn, type KorPeriod } from "@/lib/vat/kor";
import { addDays, addMonths, daysInMonth, endOfMonth, isoDate, periodRange } from "@/lib/dates";
import { previousWorkingDay } from "./holidays";
import {
  incomeTaxExtensionParams,
  incomeTaxParams,
  korParams,
  reconcileParams,
  vatPrepParams,
  vatReturnParams,
  yearEndParams,
} from "./rules";

export type FilingFrequency = "monthly" | "quarterly" | "yearly";

export interface TaxRuleInput {
  code: string;
  enabled: boolean;
  isOfficial: boolean;
  params: unknown;
  reminderOffsets: number[];
}
export interface TaxCalendarConfig {
  rules: TaxRuleInput[];
  filingFrequency: FilingFrequency;
  legalForm: "eenmanszaak" | "vof";
  kor: KorPeriod;
  /** Start of the business; nothing is generated for periods before it. */
  startDate: string;
  soleProprietorId: string | null;
  partnerIds: string[];
  /** Exact dates from Belastingdienst letters. `year` = the year the period belongs to. */
  overrides: { ruleCode: string; year: number; userId: string | null; dueDate: string }[];
  instalments: {
    id: string;
    dueDate: string;
    amountCents: number;
    userId: string | null;
    taxType: string;
    year: number;
  }[];
  holidays: ReadonlySet<string>;
  shiftToPreviousWorkingDay: boolean;
}
export interface TaxEventMeta {
  /** opens | due | extension | apply | withdraw | instalment… (picks the title). */
  kind?: string;
  extendedTo?: string;
  amountCents?: number;
  taxType?: string;
  korEnabled?: boolean;
  forDeadline?: string;
}
export interface GeneratedTaxEvent {
  ruleCode: string;
  periodKey: string;
  userId: string | null;
  /** Real legal date (shown). */
  dueDate: string;
  /** Reminders count back from here (previous working day). */
  effectiveDate: string;
  isOfficial: boolean;
  href: string | null;
  meta: TaxEventMeta;
  reminderOffsets: number[];
}

interface Period {
  key: string;
  from: string;
  to: string;
}
function periodsOf(freq: FilingFrequency, years: number[]): Period[] {
  const keys = years.flatMap((y) =>
    freq === "yearly"
      ? [`${y}`]
      : freq === "quarterly"
        ? [1, 2, 3, 4].map((q) => `${y}-Q${q}`)
        : Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, "0")}`),
  );
  return keys.map((key) => ({ key, ...periodRange(key)! }));
}

/**
 * Pure tax-calendar generator (PROMPT 5.5). Returns every event whose date
 * falls in one of `years`. All dates and offsets come from the rule rows.
 */
export function generateTaxEvents(c: TaxCalendarConfig, years: number[]): GeneratedTaxEvent[] {
  const wanted = new Set(years);
  const rule = (code: string) => c.rules.find((r) => r.code === code && r.enabled);
  const out: GeneratedTaxEvent[] = [];
  const minYear = Math.min(...years);
  const maxYear = Math.max(...years);
  /** Business years/periods that can produce a date inside the range. */
  const sourceYears = Array.from({ length: maxYear - minYear + 3 }, (_, i) => minYear - 2 + i);

  const effective = (d: string) =>
    c.shiftToPreviousWorkingDay ? previousWorkingDay(d, c.holidays) : d;
  const override = (code: string, year: number, userId: string | null) =>
    (
      c.overrides.find((o) => o.ruleCode === code && o.year === year && o.userId === userId) ??
      c.overrides.find((o) => o.ruleCode === code && o.year === year && o.userId === null)
    )?.dueDate;
  const push = (
    r: TaxRuleInput,
    e: {
      periodKey: string;
      dueDate: string;
      userId?: string | null;
      href: string | null;
      meta?: TaxEventMeta;
    },
  ) => {
    if (!wanted.has(Number(e.dueDate.slice(0, 4))) || e.dueDate < c.startDate) return;
    out.push({
      ruleCode: r.code,
      periodKey: e.periodKey,
      userId: e.userId ?? null,
      dueDate: e.dueDate,
      effectiveDate: effective(e.dueDate),
      isOfficial: r.isOfficial,
      href: e.href,
      meta: e.meta ?? {},
      reminderOffsets: r.reminderOffsets,
    });
  };

  // --- VAT return (also the base for ICP and the VAT preparation) ---------
  const vatRow = c.rules.find((r) => r.code === "vat_return");
  const vatDeadlines: { key: string; due: string; kor: boolean; filed: boolean }[] = [];
  if (vatRow) {
    const p = vatReturnParams.parse(vatRow.params);
    for (const period of periodsOf(c.filingFrequency, sourceYears)) {
      if (period.to < c.startDate) continue;
      const year = Number(period.key.slice(0, 4));
      let due: string;
      if (c.filingFrequency === "yearly") due = isoDate(year + 1, p.yearly.month, p.yearly.day);
      else {
        const month = addMonths(`${period.to.slice(0, 7)}-01`, p.periodic.monthsAfterPeriodEnd);
        due =
          p.periodic.day === "last"
            ? endOfMonth(month)
            : addDays(
                month,
                Math.min(p.periodic.day, daysInMonth(+month.slice(0, 4), +month.slice(5, 7))) - 1,
              );
      }
      // A period partly outside the KOR still needs a return.
      const kor = korOn(c.kor, period.from) && korOn(c.kor, period.to);
      vatDeadlines.push({ key: period.key, due, kor, filed: !kor || p.whenKor });
    }
  }
  const vat = rule("vat_return");
  const filed = vatDeadlines.filter((d) => d.filed);
  if (vat)
    for (const d of filed)
      push(vat, {
        periodKey: d.key,
        dueDate: d.due,
        href: `/book/vat?period=${d.key}`,
        meta: { kind: "due", ...(d.kor ? { korEnabled: true } : {}) },
      });
  const icp = rule("icp");
  if (icp)
    for (const d of vatDeadlines)
      push(icp, { periodKey: d.key, dueDate: d.due, href: `/book/vat?period=${d.key}` });
  const prep = rule("internal_vat_prep");
  if (prep && vat) {
    const p = vatPrepParams.parse(prep.params);
    for (const d of filed)
      push(prep, {
        periodKey: d.key,
        dueDate: addDays(d.due, -p.daysBeforeVatDeadline),
        href: `/book/vat?period=${d.key}`,
        meta: { forDeadline: d.due },
      });
  }

  // --- Income tax: one return per partner ----------------------------------
  const filers: (string | null)[] =
    c.legalForm === "vof" && c.partnerIds.length ? c.partnerIds : [c.soleProprietorId];
  const income = c.rules.find((r) => r.code === "income_tax");
  if (income) {
    const p = incomeTaxParams.parse(income.params);
    const ext = rule("income_tax_extension");
    const extParams = ext ? incomeTaxExtensionParams.parse(ext.params) : null;
    for (const taxYear of sourceYears) {
      if (`${taxYear}-12-31` < c.startDate) continue;
      for (const userId of filers) {
        const due =
          override("income_tax", taxYear, userId) ?? isoDate(taxYear + 1, p.due.month, p.due.day);
        const href = `/book/reports?period=${taxYear}`;
        if (income.enabled) {
          push(income, {
            periodKey: `${taxYear}:open`,
            dueDate: isoDate(taxYear + 1, p.opens.month, p.opens.day),
            userId,
            href,
            meta: { kind: "opens" },
          });
          push(income, {
            periodKey: `${taxYear}`,
            dueDate: due,
            userId,
            href,
            meta: { kind: "due" },
          });
        }
        if (ext && extParams)
          push(ext, {
            periodKey: `${taxYear}`,
            // "must be requested before that date": the last safe day is the day before
            dueDate: addDays(due, -1),
            userId,
            href: null,
            meta: {
              kind: "extension",
              extendedTo: isoDate(
                taxYear + 1,
                extParams.extendedTo.month,
                extParams.extendedTo.day,
              ),
            },
          });
      }
    }
  }

  // --- KOR application / withdrawal ----------------------------------------
  const kor = rule("kor");
  if (kor) {
    const p = korParams.parse(kor.params);
    for (const q of periodsOf("quarterly", [...sourceYears, maxYear + 1])) {
      const kind = korOn(c.kor, q.from) ? "withdraw" : "apply";
      const lead = kind === "withdraw" ? p.withdrawalLeadDays : p.applicationLeadDays;
      if (lead !== null && q.from > c.startDate)
        push(kor, {
          periodKey: `${q.key}:${kind}`,
          dueDate: addDays(q.from, -lead),
          href: "/settings/tax",
          meta: { kind },
        });
    }
  }

  // --- Provisional assessment: dates and amounts from the letter -----------
  const pa = rule("provisional_assessment");
  if (pa)
    for (const i of c.instalments)
      push(pa, {
        periodKey: `${i.year}:${i.id}`,
        dueDate: i.dueDate,
        userId: i.userId,
        href: "/settings/tax",
        meta: { kind: "instalment", amountCents: i.amountCents, taxType: i.taxType },
      });

  // --- Internal routines ----------------------------------------------------
  const reconcile = rule("internal_reconcile");
  if (reconcile) {
    const { dayOfMonth } = reconcileParams.parse(reconcile.params);
    for (const m of periodsOf("monthly", years))
      push(reconcile, {
        periodKey: m.key,
        dueDate: isoDate(+m.key.slice(0, 4), +m.key.slice(5), Math.min(dayOfMonth, +m.to.slice(8))),
        href: "/book/bank",
      });
  }
  const yearEnd = rule("internal_year_end");
  if (yearEnd) {
    const p = yearEndParams.parse(yearEnd.params);
    for (const y of years)
      push(yearEnd, {
        periodKey: `${y}`,
        dueDate: isoDate(y, p.month, p.day),
        href: `/book/reports?period=${y}`,
      });
  }

  return out.sort(
    (a, b) => a.dueDate.localeCompare(b.dueDate) || a.ruleCode.localeCompare(b.ruleCode),
  );
}
