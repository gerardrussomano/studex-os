import { describe, expect, it } from "vitest";
import { formatDuration, hoursProjection, parseDuration, valueCents } from "@/lib/time/calc";

describe("parseDuration", () => {
  it.each([
    ["1:30", 90],
    ["1,5", 90],
    ["1.5", 90],
    ["2", 120],
    ["0:05", 5],
    ["45m", 45],
    ["45 min", 45],
    ["1h", 60],
    ["1h 30", 90],
    ["1 h 30 min", 90],
    ["0,25", 15],
    ["", null],
    ["1:75", null],
    ["-1", null],
    ["abc", null],
    ["25:00", null],
    ["24", 1440],
  ])("%s → %s", (s, m) => expect(parseDuration(s)).toBe(m));
});
it("formats minutes as h:mm", () => {
  expect(formatDuration(90)).toBe("1:30");
  expect(formatDuration(5)).toBe("0:05");
  expect(formatDuration(73500)).toBe("1.225:00");
});
it("values hours at the hourly rate, rounded to the cent", () => {
  expect(valueCents(90, 6500)).toBe(9750);
  expect(valueCents(20, 5000)).toBe(1667);
  expect(valueCents(60, null)).toBe(0);
});
describe("hoursProjection", () => {
  const base = { target: 1225, year: 2027, startDate: "2027-01-11" };
  it("projects the pace since the company started to the end of the year", () => {
    // 11 Jan to 21 Mar 2027 = 70 days with 140 h → 2 h/day over 355 days.
    const p = hoursProjection({ ...base, minutes: 140 * 60, today: "2027-03-21" });
    expect(p.projectedMinutes).toBe(355 * 2 * 60);
    expect(p.percent).toBe(11);
    expect(p.remainingMinutes).toBe((1225 - 140) * 60);
    // 285 days left = 40.7 weeks
    expect(p.weeklyNeededMinutes).toBe(Math.ceil((1085 * 60) / (285 / 7)));
  });
  it("has no projection in the first two weeks, nor before the start", () => {
    expect(hoursProjection({ ...base, minutes: 600, today: "2027-01-15" }).projectedMinutes).toBe(
      null,
    );
    expect(hoursProjection({ ...base, minutes: 0, today: "2026-12-22" }).projectedMinutes).toBe(
      null,
    );
  });
  it("shows the real total for a finished year, and never a negative remainder", () => {
    const p = hoursProjection({ ...base, minutes: 1300 * 60, today: "2028-02-01" });
    expect(p.projectedMinutes).toBe(1300 * 60);
    expect(p.remainingMinutes).toBe(0);
    expect(p.weeklyNeededMinutes).toBe(0);
    expect(p.percent).toBe(106);
  });
});
