import { describe, expect, it } from "vitest";
import { csvMoney, parseCsv, toCsv } from "@/lib/csv";

describe("csv", () => {
  it("parses quotes, embedded delimiters, line breaks and CRLF", () => {
    expect(parseCsv('a,b\r\n"x, ""y""","l1\nl2"\r\n')).toEqual([
      ["a", "b"],
      ['x, "y"', "l1\nl2"],
    ]);
  });
  it("detects semicolons and strips the BOM", () => {
    expect(parseCsv("\uFEFFnombre;correo\nAna;a@b.nl")).toEqual([
      ["nombre", "correo"],
      ["Ana", "a@b.nl"],
    ]);
  });
  it("round-trips", () => {
    const rows = [
      ["a;b", 'c"d'],
      ["línea\nnueva", ""],
    ];
    expect(parseCsv(toCsv(rows), ";")).toEqual(rows);
  });
  it("neutralises formulas but keeps negative numbers", () => {
    expect(toCsv([["=1+1", "-12,50", "+31 6", -5]])).toBe("\uFEFF'=1+1;-12,50;'+31 6;-5\r\n");
  });
  it("money cells", () => expect([csvMoney(-5), csvMoney(123456)]).toEqual(["-0,05", "1234,56"]));
});
