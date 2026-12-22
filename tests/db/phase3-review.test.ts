import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import * as s from "@/db/schema";
import { db } from "@/lib/db";
import { entryTimes } from "@/lib/time/calc";
import { cellSchema, entrySchema, timerSchema } from "@/lib/time/schemas";
import {
  discardTimer,
  getEntry,
  saveEntry,
  setCell,
  startTimer,
  stopTimer,
} from "@/lib/time/service";
import { freshDb } from "./setup";

let ctx: Awaited<ReturnType<typeof freshDb>>;
let ana: string, hourly: string, noRate: string, fixed: string, task: string;
const entry = (o: Record<string, unknown> = {}) =>
  entrySchema.parse({
    userId: ana,
    date: "2027-03-01",
    duration: "1:00",
    activity: "client_work",
    ...o,
  });

beforeAll(async () => {
  ctx = await freshDb();
  [ana] = (await db.insert(s.users).values({ email: "ana@studex.test" }).returning()).map(
    (u) => u.id,
  );
  const [tn] = await db
    .insert(s.tradeNames)
    .values({
      name: "Studex",
      slug: "studex",
      brand: "studex",
      invoicePrefix: "STX",
      creditNotePrefix: "STX-CN",
      quotePrefix: "STX-Q",
    } as never)
    .returning();
  const [c] = await db.insert(s.contacts).values({ kind: "student", firstName: "Eva" }).returning();
  const base = { tradeNameId: tn.id, customerContactId: c.id, ownerUserId: ana } as const;
  [hourly, noRate, fixed] = (
    await db
      .insert(s.projects)
      .values([
        { ...base, name: "H", pricingType: "hourly", hourlyRateCents: 6500 },
        { ...base, name: "N", pricingType: "hourly" },
        { ...base, name: "F", pricingType: "fixed" },
      ])
      .returning()
  ).map((p) => p.id);
  [task] = (
    await db
      .insert(s.tasks)
      .values({ title: "Carta", projectId: hourly, assigneeId: ana, creatorId: ana })
      .returning()
  ).map((t) => t.id);
});
afterAll(async () => {
  vi.useRealTimers();
  await ctx.sql.end();
});

describe("what is typed is what is saved", () => {
  it("refuses a duration that contradicts the times", () => {
    const parse = (duration: string) =>
      entrySchema.safeParse({
        userId: ana,
        date: "2027-03-01",
        activity: "admin",
        startTime: "10:00",
        endTime: "12:00",
        duration,
      });
    expect(parse("3:00").error?.issues[0].message).toBe("time.errors.disagree");
    expect(parse("2:00").success).toBe(true);
  });
  it("treats a typed rate as billable", async () => {
    const e = await getEntry(await saveEntry(entry({ projectId: fixed, rateCents: "50" }), ana));
    expect(e).toMatchObject({ billable: true, rateCents: 5000 });
  });
  it("editing the notes leaves seconds, midnight and the clock change alone", async () => {
    const cases = [
      ["2027-03-02", "2027-03-02T22:00:00Z", "2027-03-03T00:00:00Z", 120], // past midnight
      ["2027-03-03", "2027-03-03T09:00:50Z", "2027-03-03T09:02:10Z", 1],
      ["2027-10-31", "2027-10-31T00:30:00Z", "2027-10-31T02:30:00Z", 120], // 02:30 CEST to 03:30 CET
    ] as const;
    for (const [date, a, b, durationMinutes] of cases) {
      const [row] = await db
        .insert(s.timeEntries)
        .values({
          userId: ana,
          date,
          startAt: new Date(a),
          endAt: new Date(b),
          durationMinutes,
          activity: "admin",
        })
        .returning();
      await saveEntry(
        entry({ id: row.id, date, activity: "admin", ...entryTimes(row), notes: "Nota" }),
        ana,
      );
      expect(await getEntry(row.id)).toMatchObject({
        notes: "Nota",
        durationMinutes,
        startAt: new Date(a),
        endAt: new Date(b),
      });
    }
  });
});

describe("billable hours never go missing", () => {
  it("uses one rule in the form and in the timesheet", async () => {
    await setCell(
      cellSchema.parse({
        userId: ana,
        date: "2027-04-05",
        projectId: hourly,
        activity: "travel",
        minutes: "1",
      }),
      ana,
    );
    const [e] = await db.select().from(s.timeEntries).where(eq(s.timeEntries.date, "2027-04-05"));
    expect(e).toMatchObject({ billable: true, rateCents: 6500 });
  });
  it("stays billable on an hourly project whose rate isn't set yet", async () => {
    const e = await getEntry(await saveEntry(entry({ projectId: noRate }), ana));
    expect(e).toMatchObject({ billable: true, rateCents: null });
  });
  it("takes the project from the task, and refuses a task of another project", async () => {
    const e = await getEntry(await saveEntry(entry({ taskId: task }), ana));
    expect(e?.projectId).toBe(hourly);
    await expect(saveEntry(entry({ taskId: task, projectId: fixed }), ana)).rejects.toThrow(
      "time.errors.taskProject",
    );
  });
});

describe("a stale second device", () => {
  it("can't stop or discard a timer it isn't showing", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-05-03T09:00:00Z"));
    await startTimer(timerSchema.parse({ activity: "admin" }), ana);
    const old = Date.now();
    vi.setSystemTime(new Date("2027-05-03T10:00:00Z"));
    await startTimer(timerSchema.parse({ activity: "sales" }), ana);
    await expect(stopTimer(ana, old)).rejects.toThrow("time.errors.changed");
    await expect(discardTimer(ana, old)).rejects.toThrow("time.errors.changed");
    vi.setSystemTime(new Date("2027-05-03T10:30:00Z"));
    expect(await stopTimer(ana, new Date("2027-05-03T10:00:00Z").getTime())).toBeTruthy();
    expect(await stopTimer(ana)).toBeNull();
  });
});
