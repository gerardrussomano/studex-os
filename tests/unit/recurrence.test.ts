import { describe, expect, it } from "vitest";
import { nextOccurrence, recurrenceOf, recurrenceRule, RECURRENCES } from "@/lib/tasks/recurrence";

describe("recurring tasks", () => {
  it("weekly keeps the weekday", () =>
    expect(nextOccurrence(recurrenceRule("weekly", "2027-01-11"), "2027-01-11")).toBe(
      "2027-01-18",
    ));
  it("monthly on the 31st returns to the 31st after February", () => {
    const r = recurrenceRule("monthly", "2027-01-31");
    const feb = nextOccurrence(r, "2027-01-31");
    expect(feb).toBe("2027-02-28");
    expect(nextOccurrence(r, feb)).toBe("2027-03-31");
  });
  it("yearly on 29 February", () => {
    const r = recurrenceRule("yearly", "2028-02-29");
    expect(nextOccurrence(r, "2028-02-29")).toBe("2029-02-28");
  });
  it("skips missed occurrences", () =>
    expect(nextOccurrence(recurrenceRule("weekly", "2027-01-04"), "2027-01-04", "2027-02-01")).toBe(
      "2027-02-01",
    ));
  it("round-trips every option", () => {
    for (const r of RECURRENCES) expect(recurrenceOf(recurrenceRule(r, "2027-01-15"))).toBe(r);
  });
});
