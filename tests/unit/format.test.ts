import { describe, expect, it } from "vitest";
import {
  daysUntil,
  formatDateLong,
  formatDateShort,
  formatMoney,
  formatNumber,
  NBSP,
  todayInAmsterdam,
} from "@/lib/format";

describe("money", () => {
  it("uses Spanish grouping and a non-breaking space before €", () => {
    expect(formatMoney(269400)).toBe(`2.694${NBSP}€`);
    expect(formatMoney(0)).toBe(`0${NBSP}€`);
    expect(formatMoney(120050)).toBe(`1.200,50${NBSP}€`);
    expect(formatMoney(100, { decimals: "always" })).toBe(`1,00${NBSP}€`);
    expect(formatMoney(-2500)).toBe(`-25${NBSP}€`);
  });
  it("refuses non-integer cents", () => {
    expect(() => formatMoney(1.5)).toThrow();
  });
  it("groups plain numbers", () => {
    expect(formatNumber(1225)).toBe("1.225");
  });
});

describe("dates", () => {
  it("writes dates out", () => {
    expect(formatDateLong("2027-01-15")).toBe("15 de enero de 2027");
    expect(formatDateLong("2027-05-01", "en")).toBe("1 May 2027");
    expect(formatDateLong("2027-04-30", "ca")).toMatch(/^30 d.abril de?l? 2027$/);
  });
  it("short form for tables and timelines", () => {
    expect(formatDateShort("2027-01-15")).toBe("15 ene 2027");
    expect(formatDateShort("2027-01-15", "ca")).toBe("15 gen 2027");
    expect(formatDateShort("2027-01-15", "en")).toBe("15 Jan 2027");
  });
  it("uses Amsterdam time for today and day counts", () => {
    // 23:30 UTC on 31 Dec = 00:30 on 1 Jan in Amsterdam
    const now = new Date("2026-12-31T23:30:00Z");
    expect(todayInAmsterdam(now)).toBe("2027-01-01");
    expect(daysUntil("2027-01-15", now)).toBe(14);
    expect(daysUntil("2027-01-01", now)).toBe(0);
  });
});
