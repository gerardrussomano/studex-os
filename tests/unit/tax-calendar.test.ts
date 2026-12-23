import { describe, expect, it } from "vitest";
import { DEFAULT_TAX_RULES } from "@/lib/tax-calendar/default-rules";
import { generateTaxEvents, type TaxCalendarConfig } from "@/lib/tax-calendar/generate";
import { dutchHolidays, previousWorkingDay } from "@/lib/tax-calendar/holidays";

const KOR = { enabled: true, since: null, until: null };
const ANA = "00000000-0000-4000-8000-000000000001";
const MARC = "00000000-0000-4000-8000-000000000002";

function config(over: Partial<TaxCalendarConfig> = {}, enable: string[] = []): TaxCalendarConfig {
  return {
    rules: DEFAULT_TAX_RULES.map((r) => (enable.includes(r.code) ? { ...r, enabled: true } : r)),
    filingFrequency: "quarterly",
    legalForm: "eenmanszaak",
    kor: { enabled: false, since: null, until: null },
    startDate: "2027-01-11",
    soleProprietorId: ANA,
    partnerIds: [ANA, MARC],
    overrides: [],
    instalments: [],
    holidays: new Set([2026, 2027, 2028, 2029].flatMap((y) => dutchHolidays(y).map((h) => h.date))),
    shiftToPreviousWorkingDay: true,
    ...over,
  };
}
const of = (code: string, years: number[], c = config()) =>
  generateTaxEvents(c, years)
    .filter((e) => e.ruleCode === code)
    .map((e) => [e.periodKey, e.dueDate, e.effectiveDate]);

describe("Dutch public holidays", () => {
  it("2027 (Easter 28 March)", () => {
    const d = dutchHolidays(2027).map((h) => h.date);
    expect(d).toEqual([
      "2027-01-01",
      "2027-03-26",
      "2027-03-28",
      "2027-03-29",
      "2027-04-27",
      "2027-05-05",
      "2027-05-06",
      "2027-05-16",
      "2027-05-17",
      "2027-12-25",
      "2027-12-26",
    ]);
  });
  it("2028 (Easter 16 April) and King's Day moves off a Sunday", () => {
    const d = dutchHolidays(2028).map((h) => h.date);
    expect(d).toContain("2028-04-17");
    expect(d).toContain("2028-05-25");
    expect(d).toContain("2028-04-27");
    expect(dutchHolidays(2025).map((h) => h.date)).toContain("2025-04-26");
  });
  it("previous working day skips weekends and holidays", () => {
    const h = new Set(dutchHolidays(2027).map((x) => x.date));
    expect(previousWorkingDay("2027-03-29", h)).toBe("2027-03-25");
    expect(previousWorkingDay("2027-04-30", h)).toBe("2027-04-30");
  });
});

describe("VAT return deadlines", () => {
  it("quarterly 2027: first period is Q1 2027, due 30 April; weekend deadlines keep their real date", () => {
    expect(of("vat_return", [2027])).toEqual([
      ["2027-Q1", "2027-04-30", "2027-04-30"],
      ["2027-Q2", "2027-07-31", "2027-07-30"],
      ["2027-Q3", "2027-10-31", "2027-10-29"],
    ]);
  });
  it("quarterly 2028: Q4 2027 is due 31 January 2028; Q1 falls on Sunday 30 April", () => {
    expect(of("vat_return", [2028])).toEqual([
      ["2027-Q4", "2028-01-31", "2028-01-31"],
      ["2028-Q1", "2028-04-30", "2028-04-28"],
      ["2028-Q2", "2028-07-31", "2028-07-31"],
      ["2028-Q3", "2028-10-31", "2028-10-31"],
    ]);
  });
  it("monthly: end of the following month, 2027 and 2028", () => {
    const c = config({ filingFrequency: "monthly" });
    const y27 = of("vat_return", [2027], c);
    expect(y27).toHaveLength(11);
    expect(y27[0]).toEqual(["2027-01", "2027-02-28", "2027-02-26"]);
    const y28 = of("vat_return", [2028], c);
    expect(y28).toHaveLength(12);
    expect(y28[0]).toEqual(["2027-12", "2028-01-31", "2028-01-31"]);
    expect(y28[1]).toEqual(["2028-01", "2028-02-29", "2028-02-29"]);
  });
  it("yearly: 31 March of the next year", () => {
    const c = config({ filingFrequency: "yearly" });
    expect(of("vat_return", [2027], c)).toEqual([]);
    expect(of("vat_return", [2028], c)).toEqual([["2027", "2028-03-31", "2028-03-31"]]);
  });
  it("links to the quarterly VAT report, prefilled", () => {
    const e = generateTaxEvents(config(), [2027]).find((x) => x.ruleCode === "vat_return")!;
    expect(e.href).toBe("/book/vat?period=2027-Q1");
    expect(e.isOfficial).toBe(true);
  });
  it("reads dates from the rule rows, not from code", () => {
    const c = config();
    c.rules = c.rules.map((r) =>
      r.code === "vat_return"
        ? {
            ...r,
            params: { ...(r.params as object), periodic: { monthsAfterPeriodEnd: 2, day: 15 } },
          }
        : r,
    );
    expect(of("vat_return", [2027], c)[0][1]).toBe("2027-05-15");
  });
  it("a per-year override replaces the date for that period's year", () => {
    const c = config({
      overrides: [{ ruleCode: "income_tax", year: 2027, userId: ANA, dueDate: "2028-05-08" }],
    });
    expect(of("income_tax", [2028], c)).toContainEqual(["2027", "2028-05-08", "2028-05-08"]);
  });
});

describe("income tax", () => {
  it("nothing in 2027 (no 2026 business year); 2027 return opens 1 March and is due 1 May 2028", () => {
    expect(of("income_tax", [2027])).toEqual([]);
    expect(of("income_tax", [2028])).toEqual([
      ["2027:open", "2028-03-01", "2028-03-01"],
      ["2027", "2028-05-01", "2028-05-01"],
    ]);
  });
  it("the extension must be requested before the due date, normally to 1 September", () => {
    const e = generateTaxEvents(config(), [2028]).find(
      (x) => x.ruleCode === "income_tax_extension",
    )!;
    expect(e.dueDate).toBe("2028-04-30");
    expect(e.effectiveDate).toBe("2028-04-28");
    expect(e.meta.extendedTo).toBe("2028-09-01");
  });
  it("sole proprietor files once, a vof files once per partner", () => {
    const sole = generateTaxEvents(config(), [2028]).filter(
      (e) => e.periodKey === "2027" && e.ruleCode === "income_tax",
    );
    expect(sole.map((e) => e.userId)).toEqual([ANA]);
    const vof = generateTaxEvents(
      config({ legalForm: "vof", soleProprietorId: null }),
      [2028],
    ).filter((e) => e.periodKey === "2027" && e.ruleCode === "income_tax");
    expect(vof.map((e) => e.userId)).toEqual([ANA, MARC]);
  });
});

describe("optional rules (off by default)", () => {
  it("ICP, KOR and provisional assessment generate nothing by default", () => {
    const codes = new Set(generateTaxEvents(config(), [2027, 2028]).map((e) => e.ruleCode));
    for (const c of ["icp", "kor", "provisional_assessment"]) expect(codes.has(c)).toBe(false);
  });
  it("ICP follows the VAT dates", () => {
    const c = config({}, ["icp"]);
    expect(of("icp", [2027, 2028], c)).toEqual(of("vat_return", [2027, 2028], c));
  });
  it("KOR needs its lead time filled in, then counts back from each quarter start", () => {
    const c = config({}, ["kor"]);
    expect(of("kor", [2027], c)).toEqual([]);
    c.rules = c.rules.map((r) =>
      r.code === "kor" ? { ...r, params: { applicationLeadDays: 28, withdrawalLeadDays: 28 } } : r,
    );
    expect(of("kor", [2027], c)[0].slice(0, 2)).toEqual(["2027-Q2:apply", "2027-03-04"]);
    expect(of("kor", [2027], { ...c, kor: KOR })[0][0]).toBe("2027-Q2:withdraw");
  });
  it("provisional assessment uses the instalments from the letter", () => {
    const c = config(
      {
        instalments: [
          {
            id: "i1",
            dueDate: "2027-05-31",
            amountCents: 25000,
            userId: ANA,
            taxType: "income_tax",
            year: 2027,
          },
        ],
      },
      ["provisional_assessment"],
    );
    const e = generateTaxEvents(c, [2027]).filter((x) => x.ruleCode === "provisional_assessment");
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({
      dueDate: "2027-05-31",
      userId: ANA,
      meta: { amountCents: 25000 },
    });
  });
});

describe("internal routines", () => {
  it("monthly reconciliation on day 5, from the first month after the start", () => {
    const r = of("internal_reconcile", [2027]);
    expect(r).toHaveLength(11);
    expect(r[0].slice(0, 2)).toEqual(["2027-02", "2027-02-05"]);
  });
  it("VAT preparation 10 days before each VAT deadline", () => {
    expect(of("internal_vat_prep", [2027]).map((r) => r[1])).toEqual([
      "2027-04-20",
      "2027-07-21",
      "2027-10-21",
    ]);
  });
  it("year-end close on 31 December, 2027 and 2028", () => {
    expect(of("internal_year_end", [2027, 2028]).map((r) => r[1])).toEqual([
      "2027-12-31",
      "2028-12-31",
    ]);
  });
});

it("keys are unique per rule, period and person", () => {
  const all = generateTaxEvents(config({ legalForm: "vof" }, ["icp"]), [2027, 2028]);
  const keys = all.map((e) => `${e.ruleCode}|${e.periodKey}|${e.userId}`);
  expect(new Set(keys).size).toBe(keys.length);
});

describe("KOR and the VAT return", () => {
  const rules = (whenKor: boolean) =>
    DEFAULT_TAX_RULES.map((r) =>
      r.code === "vat_return" ? { ...r, params: { ...r.params, whenKor } } : r,
    );
  it("keeps the returns by default, and drops them with their preparation when the rule says so", () => {
    expect(of("vat_return", [2027], config({ kor: KOR })).length).toBe(3);
    const off = config({ kor: KOR, rules: rules(false) });
    expect(of("vat_return", [2027], off)).toEqual([]);
    expect(of("internal_vat_prep", [2027], off)).toEqual([]);
    expect(of("vat_return", [2027], config({ rules: rules(false) })).length).toBe(3);
  });
  it("still files the periods before the KOR started", () => {
    const c = config({ kor: { ...KOR, since: "2027-07-01" }, rules: rules(false) });
    expect(of("vat_return", [2027], c).map((e) => e[0])).toEqual(["2027-Q1", "2027-Q2"]);
  });
});
