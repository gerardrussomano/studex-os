import { describe, expect, it } from "vitest";
import ca from "@/messages/ca.json";
import en from "@/messages/en.json";
import es from "@/messages/es.json";
import { ACTS, breakFor, LINES, type Act } from "@/lib/office/breaks";
import { OFFICE_WHO, type OfficeWho } from "@/lib/office/constants";

/** Every second of an hour that starts at this moment. */
const hour = (from: string) =>
  Array.from({ length: 3600 }, (_, i) => new Date(Date.parse(from) + i * 1000));
const seen = (from: string, who: OfficeWho, together = true) =>
  new Set(hour(from).flatMap((t) => breakFor(who, t, together)?.act ?? []));

const MORNING = "2027-01-12T09:00:00Z";

describe("breaks in the office", () => {
  it("bring jokes, songs, dances and a party within the hour, for both", () => {
    for (const who of OFFICE_WHO)
      expect([...seen(MORNING, who)].sort()).toEqual(["dance", "joke", "party", "sing"]);
  });

  it("are taken in turns, except the party", () => {
    for (const t of hour(MORNING)) {
      const [claude, muse] = OFFICE_WHO.map((who) => breakFor(who, t, true)?.act);
      if (claude === "party" || muse === "party") expect(claude).toBe(muse);
      else expect(claude && muse).toBeFalsy();
    }
  });

  it("leave time to sit still", () => {
    const still = hour(MORNING).filter((t) => OFFICE_WHO.every((who) => !breakFor(who, t, true)));
    expect(still.length).toBeGreaterThan(3600 / 5);
  });

  it("are no party when the other one is working", () => {
    for (const who of OFFICE_WHO) {
      expect(seen(MORNING, who, false)).not.toContain("party");
      expect(seen("2027-01-15T17:00:00Z", who, false)).not.toContain("party");
    }
  });

  it("are lunch from twelve to three in The Hague, winter and summer", () => {
    for (const [from, lunch] of [
      ["2027-01-12T10:00:00Z", false],
      ["2027-01-12T11:00:00Z", true],
      ["2027-01-12T13:00:00Z", true],
      ["2027-01-12T14:00:00Z", false],
      ["2027-07-13T09:00:00Z", false],
      ["2027-07-13T10:00:00Z", true],
      ["2027-07-13T13:00:00Z", false],
    ] as const)
      for (const who of OFFICE_WHO) expect(seen(from, who).has("lunch"), from).toBe(lunch);
  });

  it("are mostly party on Friday from five", () => {
    const parties = (from: string) =>
      hour(from).filter((t) => breakFor("claude", t, true)?.act === "party").length;
    expect(parties("2027-01-15T16:00:00Z")).toBeGreaterThan(3 * parties("2027-01-14T16:00:00Z"));
    expect(parties("2027-01-15T15:00:00Z")).toBe(parties("2027-01-14T15:00:00Z"));
  });

  it("tell every joke within the hour, and none again soon", () => {
    for (const who of OFFICE_WHO) {
      const told = hour(MORNING)
        .map((t) => breakFor(who, t, true))
        .map((b) => (b?.act === "joke" ? b.line! : 0))
        .filter((line, i, all) => line && line !== all[i - 1]);
      expect(new Set(told).size).toBe(LINES.joke);
      told.forEach((line, i) => expect(told.slice(i + 1, i + 6)).not.toContain(line));
    }
  });

  it("have a line for every moment in every language, short enough for a phone", () => {
    for (const messages of [es, ca, en])
      for (const who of OFFICE_WHO) {
        const said = messages.office.breaks[who] as Record<string, Record<string, string>>;
        expect(Object.keys(said).sort()).toEqual(ACTS.filter((a) => LINES[a]).sort());
        for (const act of Object.keys(said) as Act[]) {
          const numbers = Array.from({ length: LINES[act] }, (_, i) => String(i + 1));
          expect(Object.keys(said[act])).toEqual(numbers);
          for (const line of Object.values(said[act])) expect(line.length).toBeLessThanOrEqual(64);
        }
      }
  });
});
