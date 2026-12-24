import { describe, expect, it } from "vitest";
import { callIcs } from "@/lib/calls/ics";
import { callValues } from "@/lib/calls/text";

describe("what an email about a call fills in", () => {
  const call = {
    date: "2027-03-28",
    time: "10:00",
    minutes: 30,
    person: "Ana",
    name: "Pau",
    tradeName: "Studex",
  };
  it("names the day and the hour as they are here, in the customer's language", () => {
    expect(callValues(call, "es")).toEqual({
      name: "Pau",
      tradeName: "Studex",
      person: "Ana",
      date: "domingo, 28 de marzo de 2027",
      time: "10:00",
      minutes: "30",
    });
    expect(callValues(call, "nl").date).toBe("zondag 28 maart 2027");
  });
  it("leaves out what isn't chosen yet, so it still shows as a gap", () => {
    expect(callValues({ ...call, date: "", time: "", minutes: "" }, "es")).toEqual({
      name: "Pau",
      tradeName: "Studex",
      person: "Ana",
    });
    expect(callValues({ ...call, date: "2027-02-31", time: "25:00" }, "es")).not.toHaveProperty(
      "date",
    );
  });
});

describe("the appointment attached to the email", () => {
  const base = {
    id: "3f0e6f5e-6b1e-4a6a-9f3b-0c6d0a1b2c3d",
    sequence: 0,
    startsAt: new Date("2027-03-28T08:00:00Z"),
    endsAt: new Date("2027-03-28T08:30:00Z"),
    title: "Llamada, con Studex",
    meetUrl: "https://meet.google.com/abc-defg-hij",
    organiser: { name: 'Studex "Consulting"', email: "hola@studex.test" },
    now: new Date("2027-03-01T00:00:00Z"),
  };
  const lines = (s: string) => s.replace(/\r\n /g, "").split("\r\n");
  it("is one event any calendar can add", () => {
    const l = lines(callIcs(base));
    expect(l).toContain("METHOD:PUBLISH");
    expect(l).toContain("UID:call-3f0e6f5e-6b1e-4a6a-9f3b-0c6d0a1b2c3d@studex-os");
    expect(l).toContain("SEQUENCE:0");
    expect(l).toContain("DTSTART:20270328T080000Z");
    expect(l).toContain("DTEND:20270328T083000Z");
    expect(l).toContain("SUMMARY:Llamada\\, con Studex");
    expect(l).toContain("LOCATION:https://meet.google.com/abc-defg-hij");
    expect(l).toContain('ORGANIZER;CN="Studex Consulting":mailto:hola@studex.test');
    expect(l).toContain("STATUS:CONFIRMED");
  });
  it("replaces the earlier one when it moves, and takes it out when cancelled", () => {
    expect(lines(callIcs({ ...base, sequence: 1 }))).toContain("SEQUENCE:1");
    const l = lines(callIcs({ ...base, sequence: 2, cancelled: true }));
    expect(l).toContain("METHOD:CANCEL");
    expect(l).toContain("STATUS:CANCELLED");
    expect(l).toContain("UID:call-3f0e6f5e-6b1e-4a6a-9f3b-0c6d0a1b2c3d@studex-os");
  });
});
