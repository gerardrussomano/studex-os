import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { freshDb } from "./setup";
import { db } from "@/lib/db";
import * as s from "@/db/schema";
import { entrySchema, timerSchema } from "@/lib/time/schemas";
import {
  deleteEntry,
  discardTimer,
  getTimer,
  listEntries,
  report,
  saveEntry,
  setCell,
  setTimerStart,
  startTimer,
  stopTimer,
  timesheet,
  unbilledHours,
  minutesLogged,
} from "@/lib/time/service";

let ctx: Awaited<ReturnType<typeof freshDb>>;
let ana: string, marc: string, project: string, fixed: string, org: string, contact: string;
const entry = (o: Record<string, unknown> = {}) =>
  entrySchema.parse({
    userId: ana,
    date: "2027-03-01",
    duration: "1:30",
    activity: "client_work",
    ...o,
  });

beforeAll(async () => {
  ctx = await freshDb();
  [ana, marc] = (
    await db
      .insert(s.users)
      .values([
        { email: "ana@studex.test", name: "Ana", initials: "AM" },
        { email: "marc@studex.test", name: "Marc", initials: "MP" },
      ])
      .returning()
  ).map((u) => u.id);
  const [tn] = await db
    .insert(s.tradeNames)
    .values({
      slug: "faro",
      name: "Faro",
      brand: "faro",
      invoicePrefix: "FARO",
      creditNotePrefix: "FARO-CN",
      quotePrefix: "FARO-Q",
      senderName: "Faro",
      senderEmail: "x@example.com",
      defaultLanguage: "nl",
    })
    .returning();
  org = (await db.insert(s.organisations).values({ name: "Bakkerij" }).returning())[0].id;
  contact = (
    await db.insert(s.contacts).values({ kind: "student", firstName: "Lucía" }).returning()
  )[0].id;
  const rows = await db
    .insert(s.projects)
    .values([
      {
        name: "Web",
        tradeNameId: tn.id,
        customerOrganisationId: org,
        ownerUserId: marc,
        pricingType: "hourly",
        hourlyRateCents: 6500,
      },
      {
        name: "Plan",
        tradeNameId: tn.id,
        customerContactId: contact,
        ownerUserId: ana,
        pricingType: "fixed",
        fixedPriceCents: 120000,
      },
    ])
    .returning();
  [project, fixed] = rows.map((r) => r.id);
});
afterAll(async () => {
  vi.useRealTimers();
  await ctx.sql.end();
});

describe("entries", () => {
  it("works out the duration from start and end, across the change to summer time", async () => {
    const id = await saveEntry(
      entry({ date: "2027-03-28", duration: "", startTime: "01:30", endTime: "04:00" }),
      ana,
    );
    const [e] = await db.select().from(s.timeEntries).where(eq(s.timeEntries.id, id));
    expect(e.durationMinutes).toBe(90);
    await deleteEntry(id, ana);
  });
  it("needs either a duration or both times, and a positive length", () => {
    const bad = (o: Record<string, unknown>) =>
      entrySchema.safeParse({ userId: ana, date: "2027-03-01", activity: "admin", ...o }).success;
    expect(bad({})).toBe(false);
    expect(bad({ startTime: "10:00" })).toBe(false);
    expect(bad({ startTime: "10:00", endTime: "09:00" })).toBe(false);
    expect(bad({ duration: "0" })).toBe(false);
    expect(bad({ startTime: "10:00", endTime: "11:00" })).toBe(true);
  });
  it("is billable by default only on a project charged by the hour", async () => {
    const auto = { date: "2027-02-01", billable: "auto" };
    const ids = [
      await saveEntry(entry({ ...auto, projectId: project }), ana),
      await saveEntry(entry({ ...auto, projectId: fixed }), ana),
      await saveEntry(entry(auto), ana),
    ];
    const rows = await db.select().from(s.timeEntries).where(eq(s.timeEntries.date, "2027-02-01"));
    expect(ids.map((id) => rows.find((r) => r.id === id)!.billable)).toEqual([true, false, false]);
    for (const id of ids) await deleteEntry(id, ana);
  });
  it("takes the project's rate when billable without one", async () => {
    const id = await saveEntry(entry({ projectId: project, billable: true }), ana);
    const [e] = await db.select().from(s.timeEntries).where(eq(s.timeEntries.id, id));
    expect(e.rateCents).toBe(6500);
  });
  it("refuses to change or delete invoiced hours", async () => {
    const id = await saveEntry(entry({ date: "2027-02-01" }), ana);
    await db
      .update(s.timeEntries)
      .set({ invoiceLineId: crypto.randomUUID() })
      .where(eq(s.timeEntries.id, id));
    await expect(saveEntry(entry({ id }), ana)).rejects.toThrow("time.errors.invoiced");
    await expect(deleteEntry(id, ana)).rejects.toThrow("time.errors.invoiced");
  });
});

describe("timer", () => {
  it("starts once, survives as a server row, and stops into one entry", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-03-02T09:00:00Z"));
    await startTimer(
      timerSchema.parse({ projectId: project, activity: "client_work", billable: true }),
      ana,
    );
    vi.setSystemTime(new Date("2027-03-02T10:15:20Z"));
    expect((await getTimer(ana))?.projectName).toBe("Web");
    const [a, b] = await Promise.all([stopTimer(ana), stopTimer(ana)]);
    expect([a, b].filter(Boolean)).toHaveLength(1);
    const [e] = await listEntries({ from: "2027-03-02", to: "2027-03-02" });
    expect(e.durationMinutes).toBe(75);
    expect(e.rateCents).toBe(6500);
    expect(await getTimer(ana)).toBeNull();
  });
  it("saves the running one when another is started", async () => {
    vi.setSystemTime(new Date("2027-03-03T09:00:00Z"));
    await startTimer(timerSchema.parse({ activity: "admin" }), ana);
    vi.setSystemTime(new Date("2027-03-03T09:30:00Z"));
    await startTimer(timerSchema.parse({ activity: "sales" }), ana);
    const rows = await listEntries({ from: "2027-03-03", to: "2027-03-03" });
    expect(rows.map((r) => [r.activity, r.durationMinutes])).toEqual([["admin", 30]]);
    await discardTimer(ana);
  });
  it("asks to correct a timer forgotten for over a day", async () => {
    vi.setSystemTime(new Date("2027-03-04T09:00:00Z"));
    await startTimer(timerSchema.parse({ activity: "admin" }), ana);
    vi.setSystemTime(new Date("2027-03-06T09:00:00Z"));
    await expect(stopTimer(ana)).rejects.toThrow("time.errors.tooLong");
    expect(await getTimer(ana)).not.toBeNull();
    await expect(setTimerStart("2027-03-07", "09:00", ana)).rejects.toThrow("time.errors.future");
    await setTimerStart("2027-03-06", "09:00", ana);
    vi.setSystemTime(new Date("2027-03-06T10:00:00Z"));
    await stopTimer(ana);
    const [e] = await listEntries({ from: "2027-03-06", to: "2027-03-06" });
    expect(e.durationMinutes).toBe(120);
    vi.useRealTimers();
  });
});

describe("timesheet", () => {
  const key = () => ({
    projectId: project,
    contactId: null,
    organisationId: null,
    activity: "client_work" as const,
  });
  it("creates, changes and clears a cell", async () => {
    await setCell({ ...key(), userId: marc, date: "2027-03-09", minutes: 60 }, marc);
    await setCell({ ...key(), userId: marc, date: "2027-03-09", minutes: 135 }, marc);
    let sheet = await timesheet(marc, "2027-03-10");
    expect(sheet.from).toBe("2027-03-08");
    expect(sheet.rows).toHaveLength(1);
    expect(sheet.rows[0].cells["2027-03-09"]).toEqual({ minutes: 135, editable: true });
    expect(sheet.rows[0].total).toBe(135);
    const [e] = await listEntries({ userId: marc });
    expect([e.billable, e.rateCents]).toEqual([true, 6500]);
    await setCell({ ...key(), userId: marc, date: "2027-03-09", minutes: 0 }, marc);
    sheet = await timesheet(marc, "2027-03-10");
    expect(sheet.rows).toHaveLength(0);
  });
  it("won't overwrite a cell made of several entries", async () => {
    await saveEntry(entry({ userId: marc, date: "2027-03-11", projectId: project }), marc);
    await saveEntry(entry({ userId: marc, date: "2027-03-11", projectId: project }), marc);
    const sheet = await timesheet(marc, "2027-03-10");
    expect(sheet.rows[0].cells["2027-03-11"]).toEqual({ minutes: 180, editable: false });
    await expect(
      setCell({ ...key(), userId: marc, date: "2027-03-11", minutes: 60 }, marc),
    ).rejects.toThrow("time.errors.severalEntries");
  });
});

describe("reports", () => {
  it("groups by customer through the project, and values billable hours", async () => {
    await saveEntry(entry({ date: "2027-04-01", projectId: fixed }), ana);
    await saveEntry(
      entry({ date: "2027-04-02", customer: `contact:${contact}`, duration: "0:30" }),
      ana,
    );
    await saveEntry(
      entry({ date: "2027-04-02", projectId: project, billable: true, duration: "2" }),
      marc,
    );
    const r = await report({ from: "2027-04-01", to: "2027-04-30" }, "customer");
    expect(r.groups).toEqual([
      expect.objectContaining({
        label: "Bakkerij",
        minutes: 120,
        billableMinutes: 120,
        valueCents: 13000,
      }),
      expect.objectContaining({ label: "Lucía", minutes: 120, billableMinutes: 0, valueCents: 0 }),
    ]);
    expect(r.total.minutes).toBe(240);
    const only = await report(
      { from: "2027-04-01", to: "2027-04-30", customer: `contact:${contact}` },
      "activity",
    );
    expect(only.total.minutes).toBe(120);
  });
  it("counts a person's year, and lists unbilled billable hours", async () => {
    expect(await minutesLogged(marc, "2027-01-01", "2027-12-31")).toBe(180);
    const u = await unbilledHours({ projectId: project });
    expect(u.every((e) => e.billable && !e.invoiceLineId)).toBe(true);
    expect(u.length).toBeGreaterThan(0);
  });
});
