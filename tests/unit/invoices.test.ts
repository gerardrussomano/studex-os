import { describe, expect, it } from "vitest";
import {
  docTranslator,
  documentLanguages,
  fillTemplate,
  formatDocDate,
} from "@/lib/i18n/documents";
import { creditOverrun, documentProblems, isEuVatNumber } from "@/lib/invoices/check";
import { priceLines, vatFor } from "@/lib/invoices/lines";
import { nextRun, runPeriod } from "@/lib/invoices/recurrence";

const rates = { standard_21: 2100, reduced_9: 900 };
const line = (o = {}) => ({
  description: "Plan",
  quantity: 1,
  unitPriceCents: 10_000,
  vatCode: "standard_21" as const,
  ...o,
});

describe("invoice lines", () => {
  it("rounds each line and sums per rate", () => {
    const p = priceLines(
      [line({ quantity: 1.5, unitPriceCents: 3333 }), line({ vatCode: "reduced_9" })],
      vatFor(rates, false),
    );
    expect(p.lines.map((l) => [l.lineExclCents, l.lineVatCents])).toEqual([
      [5000, 1050],
      [10_000, 900],
    ]);
    expect(p.totals).toMatchObject({ subtotalExclCents: 15_000, totalInclCents: 16_950 });
  });
  it("charges no VAT under the KOR, and leaves EU reverse charge as it is", () => {
    const p = priceLines([line(), line({ vatCode: "reverse_charge_eu" })], vatFor(rates, true));
    expect(p.lines.map((l) => [l.vatCode, l.vatRateBp, l.lineVatCents])).toEqual([
      ["exempt", 0, 0],
      ["reverse_charge_eu", 0, 0],
    ]);
  });
});

describe("what an invoice needs before it is issued", () => {
  const ok = {
    kind: "invoice" as const,
    companyMissing: [],
    customer: {
      name: "Eva Soler",
      addressLine1: "Carrer Major 1",
      postalCode: "17001",
      city: "Girona",
      vatNumber: null,
    },
    serviceDateFrom: "2027-02-01",
    serviceDateTo: null,
    lines: [line()],
    totalInclCents: 12_100,
    kor: false,
    texts: { kor: "", reverse: "", exempt: "" },
  };
  it("accepts a complete one", () => expect(documentProblems(ok)).toEqual([]));
  it.each([
    [{ companyMissing: ["kvkNumber"] }, "company"],
    [{ customer: { ...ok.customer, city: null } }, "customerAddress"],
    [{ customer: { ...ok.customer, name: " " } }, "customerName"],
    [{ serviceDateFrom: null }, "serviceDate"],
    [{ lines: [], totalInclCents: 0 }, "lines"],
    [{ totalInclCents: 0 }, "total"],
    [{ kor: true }, "korText"],
    [{ lines: [line({ vatCode: "exempt" })] }, "exemptText"],
    [{ lines: [line({ vatCode: "reverse_charge_eu" })] }, "reverseText"],
  ])("%j", (change, problem) => {
    expect(documentProblems({ ...ok, ...change })).toContain(problem);
  });
  it("needs the customer's VAT number for a reverse charge, from another EU country", () => {
    const reverse = {
      ...ok,
      lines: [line({ vatCode: "reverse_charge_eu" as const })],
      texts: { ...ok.texts, reverse: "Btw verlegd" },
    };
    expect(documentProblems(reverse)).toEqual(["customerVat"]);
    const customer = { ...ok.customer, vatNumber: "ES B12345678" };
    expect(documentProblems({ ...reverse, customer })).toEqual([]);
    expect(["ESB12345678", "DE 123456789"].every(isEuVatNumber)).toBe(true);
    expect(["NL001234567B01", "US12", "", null].some(isEuVatNumber)).toBe(false);
  });
  it("a credit note is negative, needs no service date, and never exceeds the invoice", () => {
    const note = { ...ok, kind: "credit_note" as const, serviceDateFrom: null };
    expect(documentProblems({ ...note, totalInclCents: -12_100 })).toEqual([]);
    expect(documentProblems(note)).toEqual(["creditTotal"]);
    const original = [{ vatCode: "standard_21", rateBp: 2100, baseCents: 10_000, vatCents: 2100 }];
    const credit = (baseCents: number, vatCode = "standard_21") => [
      { vatCode, rateBp: 2100, baseCents, vatCents: 0 },
    ];
    expect(creditOverrun(original, [credit(-6000), credit(-4000)])).toBe(false);
    expect(creditOverrun(original, [credit(-6000), credit(-4001)])).toBe(true);
    expect(creditOverrun(original, [credit(-1, "reduced_9")])).toBe(true);
  });
});

describe("recurring invoices", () => {
  it("keeps the day of the month through short months", () => {
    expect(nextRun("2027-01-31", "monthly", 31)).toBe("2027-02-28");
    expect(nextRun("2027-02-28", "monthly", 31)).toBe("2027-03-31");
    expect(nextRun("2027-11-30", "quarterly", 30)).toBe("2028-02-29");
    expect(nextRun("2028-02-29", "yearly", 29)).toBe("2029-02-28");
  });
  it("covers the period up to the next run", () => {
    expect(runPeriod("2027-02-01", "monthly", 1)).toEqual({ from: "2027-02-01", to: "2027-02-28" });
  });
});

describe("document texts", () => {
  const keys = (o: object, p = ""): string[] =>
    Object.entries(o).flatMap(([k, v]) =>
      typeof v === "object" ? keys(v as object, `${p}${k}.`) : [`${p}${k}`],
    );
  it("has the same keys and placeholders in the four languages", () => {
    const es = docTranslator("es");
    const all = keys(es.messages).sort();
    for (const lang of documentLanguages) {
      const t = docTranslator(lang);
      expect(keys(t.messages).sort()).toEqual(all);
      const holes = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort();
      for (const k of all) expect(holes(t.raw(k)), `${lang} ${k}`).toEqual(holes(es.raw(k)));
    }
  });
  it("fills templates and leaves unknown words alone", () => {
    expect(fillTemplate("Hola, {name} {x}", { name: "Eva {number}", number: "1" })).toBe(
      "Hola, Eva {number} {x}",
    );
    expect(formatDocDate("2027-03-05", "nl")).toBe("5 maart 2027");
  });
});
