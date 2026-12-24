import { describe, expect, it } from "vitest";
import { buildIcal, foldLine } from "@/lib/calendar/ical";

const base = {
  layer: "tax" as const,
  detail: undefined,
  href: null,
  done: false,
  layerLabel: "Impuestos",
};
describe("iCal", () => {
  it("all-day events end the next day; timed events are in UTC", () => {
    const out = buildIcal(
      [
        { ...base, id: "a", date: "2027-04-30", time: null, title: "IVA; pago, T1" },
        {
          ...base,
          id: "b",
          date: "2027-05-01",
          time: "09:00",
          title: "Cita",
          startsAt: new Date("2027-05-01T07:00:00Z"),
        },
      ],
      { name: "Studex OS", appUrl: "http://x", now: new Date("2027-01-01T00:00:00Z") },
    );
    expect(out).toContain("DTSTART;VALUE=DATE:20270430\r\nDTEND;VALUE=DATE:20270501");
    expect(out).toContain("SUMMARY:IVA\\; pago\\, T1");
    expect(out).toContain("DTSTART:20270501T070000Z");
  });
  it("a call lasts as long as it lasts", () => {
    const out = buildIcal(
      [
        {
          ...base,
          layer: "calls",
          id: "c",
          date: "2027-05-01",
          time: "09:00",
          minutes: 45,
          title: "Llamada",
          startsAt: new Date("2027-05-01T07:00:00Z"),
        },
      ],
      { name: "Studex OS", appUrl: "http://x", now: new Date("2027-01-01T00:00:00Z") },
    );
    expect(out).toContain("DTEND:20270501T074500Z");
  });
  it("folds at 75 octets without breaking characters", () => {
    const folded = foldLine("SUMMARY:" + "ñ".repeat(80));
    for (const l of folded.split("\r\n"))
      expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, "")).toBe("SUMMARY:" + "ñ".repeat(80));
  });
});
