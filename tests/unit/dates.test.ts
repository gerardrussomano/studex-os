import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  amsterdamToUtc,
  endOfMonth,
  isoWeekday,
  startOfWeek,
  monthGrid,
  isIsoDate,
} from "@/lib/dates";

describe("calendar dates (YYYY-MM-DD, no time zone drift)", () => {
  it("adds days across months and leap days", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });
  it("adds months and clamps to the last day", () => {
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2027-11-30", 3)).toBe("2028-02-29");
  });
  it("end of month", () => expect(endOfMonth("2028-02-10")).toBe("2028-02-29"));
  it("ISO weekday and Monday-based week", () => {
    expect(isoWeekday("2027-01-11")).toBe(1);
    expect(isoWeekday("2027-01-17")).toBe(7);
    expect(startOfWeek("2027-01-17")).toBe("2027-01-11");
  });
  it("month grid is whole Monday–Sunday weeks covering the month", () => {
    const g = monthGrid("2027-02-15");
    expect(g[0]).toBe("2027-02-01");
    expect(g.at(-1)).toBe("2027-02-28");
    expect(monthGrid("2027-05-01").length % 7).toBe(0);
  });
  it("converts Amsterdam wall time to UTC in winter and summer", () => {
    expect(amsterdamToUtc("2027-01-15", "08:00").toISOString()).toBe("2027-01-15T07:00:00.000Z");
    expect(amsterdamToUtc("2027-07-15", "08:00").toISOString()).toBe("2027-07-15T06:00:00.000Z");
    expect(amsterdamToUtc("2027-03-28", "08:00").toISOString()).toBe("2027-03-28T06:00:00.000Z");
  });
  it("rejects impossible dates", () => {
    expect(isIsoDate("2027-02-30")).toBe(false);
    expect(isIsoDate("2027-02-28")).toBe(true);
  });
});
