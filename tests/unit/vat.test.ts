import { korOn } from "@/lib/vat/kor";
import { describe, expect, it } from "vitest";
import { allocate, documentTotals, lineTotals, vatFromInclusive } from "@/lib/vat";
import { buildVatReturn } from "@/lib/vat/return";

describe("VAT maths", () => {
  it("rounds per line, then sums", () => {
    expect(lineTotals("3", 3333, 2100)).toEqual({ exclCents: 9999, vatCents: 2100 });
    expect(lineTotals("1.5", 6500, 2100)).toEqual({ exclCents: 9750, vatCents: 2048 });
    expect(lineTotals("0.333", 1000, 900)).toEqual({ exclCents: 333, vatCents: 30 });
    const t = documentTotals([
      { quantity: "1", unitPriceCents: 10, vatCode: "standard_21", vatRateBp: 2100 },
      { quantity: "1", unitPriceCents: 10, vatCode: "standard_21", vatRateBp: 2100 },
      { quantity: "1", unitPriceCents: 1000, vatCode: "exempt", vatRateBp: 0 },
    ]);
    expect(t).toMatchObject({ subtotalExclCents: 1020, vatTotalCents: 4, totalInclCents: 1024 });
    expect(t.vatBreakdown).toEqual([
      { vatCode: "standard_21", rateBp: 2100, baseCents: 20, vatCents: 4 },
      { vatCode: "exempt", rateBp: 0, baseCents: 1000, vatCents: 0 },
    ]);
  });
  it("mirrors exactly on a credit note", () => {
    const a = lineTotals("1.5", 6503, 2100);
    const b = lineTotals("-1.5", 6503, 2100);
    expect(b).toEqual({ exclCents: -a.exclCents, vatCents: -a.vatCents });
  });
  it("takes the VAT out of an amount that includes it", () => {
    expect(vatFromInclusive(12100, 2100)).toBe(2100);
    expect(vatFromInclusive(10900, 900)).toBe(900);
    expect(vatFromInclusive(-12100, 2100)).toBe(-2100);
    expect(vatFromInclusive(999, 0)).toBe(0);
  });
  it("splits payments so the parts always add up to the whole", () => {
    const parts = [
      allocate(0, 333, 1000, 210),
      allocate(333, 666, 1000, 210),
      allocate(666, 1000, 1000, 210),
    ];
    expect(parts.reduce((a, b) => a + b)).toBe(210);
    expect(allocate(0, 0, 0, 0)).toBe(0);
  });
});

describe("VAT return boxes", () => {
  const sales = [
    { vatCode: "standard_21", baseCents: 100_000, vatCents: 21_000 },
    { vatCode: "reduced_9", baseCents: 10_000, vatCents: 900 },
    { vatCode: "zero", baseCents: 5_000, vatCents: 0 },
    { vatCode: "reverse_charge_eu", baseCents: 40_000, vatCents: 0 },
    { vatCode: "exempt", baseCents: 7_000, vatCents: 0 },
  ] as const;
  const expenses = [
    { vatCode: "standard_21", inclCents: 12_100, vatCents: 2_100 },
    { vatCode: "reverse_charge_eu", inclCents: 10_000, vatCents: 0 },
  ] as const;
  it("puts every sale and purchase in its box", () => {
    const r = buildVatReturn({ sales, expenses, reverseRateBp: 2100 });
    expect(r.boxes).toMatchObject({
      "1a": { base: 100_000, vat: 21_000 },
      "1b": { base: 10_000, vat: 900 },
      "1e": { base: 5_000, vat: null },
      "3b": { base: 40_000, vat: null },
      "4b": { base: 10_000, vat: 2_100 },
    });
    expect(r.due).toBe(24_000);
    expect(r.input).toBe(4_200);
    expect(r.balance).toBe(19_800);
    expect(r.exemptBase).toBe(7_000);
  });
  it("deducts nothing under the KOR", () => {
    const r = buildVatReturn({
      sales: [],
      expenses: expenses.map((e) => ({ ...e, kor: true })),
      reverseRateBp: 2100,
    });
    expect(r).toMatchObject({ due: 2_100, input: 0, balance: 2_100 });
  });
});

describe("KOR period", () => {
  it("applies only between its dates", () => {
    const kor = { enabled: true, since: "2027-07-01", until: "2029-12-31" };
    expect(
      ["2027-06-30", "2027-07-01", "2029-12-31", "2030-01-01"].map((d) => korOn(kor, d)),
    ).toEqual([false, true, true, false]);
    expect(korOn({ ...kor, enabled: false }, "2028-01-01")).toBe(false);
  });
});
