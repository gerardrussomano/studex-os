import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as s from "@/db/schema";
import { runDaily } from "@/lib/cron/daily";
import { db } from "@/lib/db";
import { applyRetention, erasuresDue } from "@/lib/privacy/retention";
import { freshDb } from "./setup";

let ana: string, studex: string;
const at = (d: string) => new Date(`${d}T12:00:00Z`);

/** Added on 10 March 2026, so due on 10 March 2027 and announced from 24 February. */
const add = async (v: Partial<typeof s.contacts.$inferInsert> = {}) => {
  const [c] = await db
    .insert(s.contacts)
    .values({
      firstName: "Noa",
      lastName: "Vidal",
      email: "noa@example.test",
      leadStage: "call_done",
      createdAt: at("2026-03-10"),
      ...v,
    })
    .returning();
  return c.id;
};
const get = async (id: string) =>
  (await db.select().from(s.contacts).where(eq(s.contacts.id, id)))[0];
const erased = async (id: string) => (await get(id)).anonymisedAt !== null;
/** Announces and then runs on the day. */
const fullTerm = async () => {
  await applyRetention("2027-02-24");
  return applyRetention("2027-03-10");
};
const quote = (contactId: string, status: "draft" | "sent" | "accepted" | "rejected") =>
  db.insert(s.quotes).values({
    tradeNameId: studex,
    customerContactId: contactId,
    status,
  } as typeof s.quotes.$inferInsert);

beforeAll(async () => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  await freshDb();
  [{ id: ana }] = await db.insert(s.users).values({ email: "ana@studex.test" }).returning();
  [{ id: studex }] = await db
    .insert(s.tradeNames)
    .values({
      slug: "studex",
      name: "Studex",
      brand: "studex",
      invoicePrefix: "STX",
      creditNotePrefix: "STX-CN",
      quotePrefix: "STX-Q",
    })
    .returning();
});
beforeEach(async () => {
  for (const x of [s.calls, s.applications, s.quotes, s.projects, s.contacts, s.organisations])
    await db.delete(x);
  await db.delete(s.notifications);
  await db.delete(s.emailLog);
});

describe("enquiries that never became customers", () => {
  it("are announced 14 days ahead, once and without names, and erased after 12 months", async () => {
    const id = await add();
    await applyRetention("2027-02-23");
    expect((await get(id)).eraseOn).toBeNull();
    await applyRetention("2027-02-24");
    await applyRetention("2027-02-25");
    expect((await get(id)).eraseOn).toBe("2027-03-10");
    const told = await db.select().from(s.notifications);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({
      userId: ana,
      href: "/settings/data",
      title: "Una consulta se borrará pronto",
      body: expect.stringContaining("10 de marzo de 2027"),
    });
    const mails = await db.select().from(s.emailLog);
    expect(mails).toHaveLength(1);
    expect(JSON.stringify([told, mails])).not.toMatch(/Noa|Vidal/);
    await applyRetention("2027-03-09");
    expect(await erased(id)).toBe(false);
    expect(await applyRetention("2027-03-10")).toEqual({ announced: 0, erased: 1 });
    expect(await get(id)).toMatchObject({ lastName: null, email: null, eraseOn: null });
    const trail = await db.select().from(s.auditLog).where(eq(s.auditLog.entityId, id));
    expect(trail).toMatchObject([
      { userId: null, action: "anonymise", after: { reason: "retention" } },
    ]);
  });

  it("get the full notice even when they are long overdue", async () => {
    const id = await add({ createdAt: at("2024-01-01") });
    await applyRetention("2027-03-01");
    await applyRetention("2027-03-14");
    expect(await erased(id)).toBe(false);
    await applyRetention("2027-03-15");
    expect(await erased(id)).toBe(true);
  });

  it("start again with new contact, but not with a note that was removed", async () => {
    const [called, removed] = [await add(), await add()];
    await applyRetention("2027-02-24");
    const row = { type: "call" as const, title: "Llamada", occurredAt: at("2027-03-01") };
    await db.insert(s.activities).values([
      { ...row, contactId: called },
      { ...row, contactId: removed, deletedAt: at("2027-03-02") },
    ]);
    await applyRetention("2027-03-10");
    expect((await get(called)).eraseOn).toBeNull();
    expect(await erased(called)).toBe(false);
    expect(await erased(removed)).toBe(true);
  });

  it("start again with a call: from the day it takes place, or was cancelled before", async () => {
    const [spoke, off, old] = [await add(), await add(), await add()];
    const call = (contactId: string, day: string, o: object = {}) => ({
      contactId,
      tradeNameId: studex,
      userId: ana,
      language: "es" as const,
      startsAt: at(day),
      endsAt: at(day),
      googleCalendarId: "cal",
      googleEventId: contactId,
      status: "booked" as const,
      createdAt: at("2026-03-10"),
      ...o,
    });
    await db
      .insert(s.calls)
      .values([
        call(spoke, "2026-06-01"),
        call(off, "2026-08-01", { status: "cancelled", createdAt: at("2026-05-01") }),
        call(old, "2026-03-10"),
      ]);
    await fullTerm();
    expect(await Promise.all([spoke, off, old].map(erased))).toEqual([false, false, true]);
    await applyRetention("2027-04-17");
    await applyRetention("2027-05-01");
    expect(await Promise.all([spoke, off].map(erased))).toEqual([false, true]);
    await applyRetention("2027-05-18");
    await applyRetention("2027-06-01");
    expect(await erased(spoke)).toBe(true);
  });

  it("include deleted contacts, and leave business contacts nobody deleted", async () => {
    const gone = await add({ kind: "business", leadStage: null, deletedAt: at("2026-04-01") });
    const school = await add({ kind: "business", leadStage: null });
    await fullTerm();
    expect(await erased(gone)).toBe(true);
    expect(await erased(school)).toBe(false);
  });

  it("wait while a quote is open, are listed as on hold, and go once it is closed", async () => {
    const id = await add();
    await quote(id, "draft");
    await fullTerm();
    expect(await erased(id)).toBe(false);
    vi.useFakeTimers({ now: at("2027-03-11"), toFake: ["Date"] });
    expect(await erasuresDue()).toMatchObject([{ id, held: true, eraseOn: "2027-03-10" }]);
    vi.useRealTimers();
    await db.update(s.quotes).set({ status: "rejected" });
    await applyRetention("2027-03-12");
    expect(await erased(id)).toBe(true);
  });
});

describe("customers", () => {
  it("are never erased, however they became one", async () => {
    const won = await add({ leadStage: "won" });
    const since = await add({ customerSince: at("2026-04-01") });
    const accepted = await add();
    await quote(accepted, "accepted");
    const project = { tradeNameId: studex, ownerUserId: ana, name: "Plan" };
    const withProject = await add();
    await db
      .insert(s.projects)
      .values({ ...project, customerContactId: withProject, status: "completed" });
    const deletedProject = await add();
    await db
      .insert(s.projects)
      .values({ ...project, customerContactId: deletedProject, deletedAt: at("2026-05-01") });
    const [org] = await db.insert(s.organisations).values({ name: "Taller" }).returning();
    await db.insert(s.projects).values({ ...project, customerOrganisationId: org.id });
    const person = await add({ kind: "business", organisationId: org.id });
    expect(await fullTerm()).toEqual({ announced: 0, erased: 0 });
    for (const id of [won, since, accepted, withProject, deletedProject, person])
      expect(await erased(id)).toBe(false);
  });

  it("who become one after the notice lose the date", async () => {
    const id = await add();
    await applyRetention("2027-02-24");
    await db.update(s.contacts).set({ leadStage: "won" }).where(eq(s.contacts.id, id));
    await applyRetention("2027-03-10");
    expect(await get(id)).toMatchObject({ eraseOn: null, anonymisedAt: null });
  });

  it("whose parent has the project in their name stay, and so does the parent", async () => {
    const parent = await add({ kind: "parent", leadStage: null });
    const student = await add({ payerContactId: parent });
    await db.insert(s.projects).values({
      name: "Plan",
      tradeNameId: studex,
      ownerUserId: ana,
      customerContactId: parent,
    });
    await fullTerm();
    expect([await erased(parent), await erased(student)]).toEqual([false, false]);
  });
});

describe("families", () => {
  it("go together, the student first", async () => {
    const parent = await add({ kind: "parent", leadStage: null });
    const student = await add({ payerContactId: parent });
    expect(await fullTerm()).toEqual({ announced: 0, erased: 2 });
    expect([await erased(parent), await erased(student)]).toEqual([true, true]);
  });

  it("stay while either of them is still in contact", async () => {
    const parent = await add({ kind: "parent", leadStage: null });
    const student = await add({ payerContactId: parent });
    await db.insert(s.activities).values({
      type: "call",
      title: "Llamada",
      contactId: parent,
      occurredAt: at("2026-12-01"),
    });
    await fullTerm();
    expect([await erased(parent), await erased(student)]).toEqual([false, false]);
  });
});

it("runs with the daily job", async () => {
  const id = await add();
  await runDaily(at("2027-02-24"));
  expect((await get(id)).eraseOn).toBe("2027-03-10");
  await runDaily(at("2027-03-10"));
  expect(await erased(id)).toBe(true);
});
