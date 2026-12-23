import { describe, expect, it } from "vitest";
import { toSuggestion } from "@/lib/ocr/receipt";

const raw = {
  supplier: " TransIP ",
  date: "2027-01-15",
  currency: "EUR",
  total: 12.1,
  vat_amount: 2.1,
  vat_treatment: "standard_21" as const,
  category: "hosting",
  description: "Dominio",
};
describe("receipt readings", () => {
  it("become a suggestion in cents", () => {
    expect(toSuggestion(raw, ["hosting"])).toEqual({
      supplier: "TransIP",
      date: "2027-01-15",
      amountInclCents: 1210,
      vatAmountCents: 210,
      vatCode: "standard_21",
      categoryCode: "hosting",
      description: "Dominio",
    });
  });
  it("lose what can't be right", () => {
    const s = toSuggestion({ ...raw, date: "15/01/2027", vat_amount: 50, category: "invented" }, [
      "hosting",
    ]);
    expect(s).toMatchObject({ date: null, vatAmountCents: null, categoryCode: null });
    expect(toSuggestion({ ...raw, currency: "USD" }, []).amountInclCents).toBeNull();
  });
});
