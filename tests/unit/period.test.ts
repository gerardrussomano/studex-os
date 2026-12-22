import { describe, expect, it } from "vitest";
import { periodOf, resolvePeriod } from "@/lib/period";

const TODAY = "2027-05-14";
describe("reporting periods", () => {
  it("reads months, quarters and years, with their neighbours", () => {
    expect(resolvePeriod({ period: "2027-Q1" }, TODAY, "month")).toEqual({
      kind: "quarter",
      key: "2027-Q1",
      from: "2027-01-01",
      to: "2027-03-31",
      prev: "2026-Q4",
      next: "2027-Q2",
    });
    expect(resolvePeriod({ period: "2027-12" }, TODAY, "month")).toMatchObject({
      from: "2027-12-01",
      prev: "2027-11",
      next: "2028-01",
    });
    expect(resolvePeriod({ period: "2027" }, TODAY, "month")).toMatchObject({
      kind: "year",
      to: "2027-12-31",
      prev: "2026",
      next: "2028",
    });
  });
  it("falls back to the current period when the address is wrong", () => {
    expect(resolvePeriod({}, TODAY, "quarter").key).toBe("2027-Q2");
    expect(resolvePeriod({ period: "2027-Q9" }, TODAY, "month").key).toBe("2027-05");
    expect(resolvePeriod({ from: "2027-04-01", to: "2027-03-01" }, TODAY, "year").key).toBe("2027");
  });
  it("custom dates win", () => {
    expect(
      resolvePeriod({ period: "2027", from: "2027-02-10", to: "2027-04-02" }, TODAY, "year"),
    ).toEqual({
      kind: "custom",
      key: null,
      from: "2027-02-10",
      to: "2027-04-02",
      prev: null,
      next: null,
    });
  });
  it("gives the period of a kind around a date", () => {
    expect(["month", "quarter", "year"].map((k) => periodOf(k as "month", "2027-11-03"))).toEqual([
      "2027-11",
      "2027-Q4",
      "2027",
    ]);
  });
});
