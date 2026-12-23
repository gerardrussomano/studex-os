import { describe, expect, it } from "vitest";
import { moneyInput, parseMoney } from "@/lib/money";

describe("parseMoney", () => {
  it.each([
    ["1.234,56", 123456],
    ["1234,56", 123456],
    ["1234.56", 123456],
    ["1,234.56", 123456],
    ["1.234", 123400],
    ["1.234.567", 123456700],
    ["12 €", 1200],
    ["0,5", 50],
    ["-10,00", -1000],
  ])("%s → %i cents", (s, c) => expect(parseMoney(s)).toBe(c));
  it.each(["", "abc", "1,2,3", "12,345", "1.23.4", ",", "1..2"])("rejects %j", (s) =>
    expect(parseMoney(s)).toBeNull(),
  );
  it("round-trips through the input text", () => {
    for (const c of [0, 5, 1050, 123456, -999]) expect(parseMoney(moneyInput(c))).toBe(c);
  });
});
