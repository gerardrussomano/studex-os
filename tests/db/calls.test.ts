import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

vi.hoisted(() => {
  process.env.RESEND_API_KEY = "re_test";
  process.env.AUTH_GOOGLE_ID = "client-id";
  process.env.AUTH_GOOGLE_SECRET = "client-secret";
  process.env.APP_URL = "https://os.studex.test";
});
vi.mock("resend", async () => (await import("../helpers/mailbox")).resendModule);

import * as s from "@/db/schema";
import { calendarItems } from "@/lib/calendar/service";
import { bookInput, cancelInput, moveInput } from "@/lib/calls/schemas";
import {
  bookCall,
  cancelCall,
  getCall,
  moveCall,
  tidyCalls,
  upcomingCalls,
} from "@/lib/calls/service";
import { timeline } from "@/lib/crm/service";
import { db } from "@/lib/db";
import { disconnect, finishConnect } from "@/lib/google/connection";
import { translatorFor } from "@/lib/i18n/translator";
import { recentEmails } from "@/lib/send/email";
import { FakeGoogle } from "../helpers/fake-google";
import { mailbox } from "../helpers/mailbox";
import { freshDb } from "./setup";

let ctx: Awaited<ReturnType<typeof freshDb>>;
let ana: string, marc: string, studex: string, rosa: string;
let google: FakeGoogle;

/** Next year's last Sunday of March: the clocks change that night, so 10:00 here is 08:00 UTC. */
const year = new Date().getFullYear() + 1;
const lastDay = new Date(Date.UTC(year, 2, 31));
const sunday = new Date(lastDay.getTime() - lastDay.getUTCDay() * 86_400_000)
  .toISOString()
  .slice(0, 10);

beforeAll(async () => {
  ctx = await freshDb();
  [ana, marc] = (
    await db
      .insert(s.users)
      .values([
        { email: "ana@studex.test", name: "Ana" },
        { email: "marc@studex.test", name: "Marc" },
      ])
      .returning()
  ).map((u) => u.id);
  [{ id: studex }] = await db
    .insert(s.tradeNames)
    .values({
      slug: "studex",
      name: "Studex",
      brand: "studex",
      invoicePrefix: "STX",
      creditNotePrefix: "STX-CN",
      quotePrefix: "STX-Q",
      senderEmail: "hola@studex.test",
    })
    .returning();
  [{ id: rosa }] = await db
    .insert(s.contacts)
    .values({ kind: "parent", firstName: "Rosa", email: "rosa@example.test" })
    .returning();
});
afterAll(() => ctx.sql.end());
beforeEach(async () => {
  mailbox.reset();
  await db.delete(s.calls);
  await db.delete(s.rateLimits);
  google = new FakeGoogle();
  vi.stubGlobal("fetch", google.fetch);
  await db.delete(s.googleCalendar);
  await finishConnect("good-code", ana);
  google.requests = [];
});

const lead = async (o: object = {}) =>
  (
    await db
      .insert(s.contacts)
      .values({
        kind: "student",
        firstName: "Pau",
        lastName: "Serra",
        email: "pau@example.test",
        payerContactId: rosa,
        leadStage: "new",
        ...o,
      })
      .returning()
  )[0].id;
const mail = {
  to: "pau@example.test",
  subject: "Tu llamada: {date}",
  body: "Hola, {name}: el {date}, a las {time}, con {person} ({minutes} min).",
  copyPayer: false,
};
const booking = (contact: string, o: object = {}) =>
  bookInput.parse({
    customer: `contact:${contact}`,
    tradeNameId: studex,
    language: "es",
    userId: ana,
    date: sunday,
    time: "10:00",
    minutes: "30",
    ...mail,
    ...o,
  });
const book = async (o: object = {}, contact?: string) =>
  bookCall(booking(contact ?? (await lead()), o), ana);
const move = (id: string, o: object = {}) =>
  moveCall(moveInput.parse({ id, date: sunday, time: "12:00", minutes: "45", ...mail, ...o }), ana);
const cancel = (id: string, o: object = {}) =>
  cancelCall(cancelInput.parse({ id, ...mail, ...o }), ana);
const rowOf = async (id: string) => (await db.select().from(s.calls).where(eq(s.calls.id, id)))[0];
const later = () => new Date(Date.now() + 30 * 60_000);
const ics = () => mailbox.last().attachments![0].content.toString("utf8");

describe("booking a call", () => {
  it("puts it in the shared calendar with Meet and sends the customer the link", async () => {
    google.meetDelay = 1;
    const pau = await lead();
    const id = await bookCall(booking(pau), ana);
    expect(google.visible).toMatchObject([
      {
        summary: "Pau Serra (Studex)",
        start: { dateTime: `${sunday}T08:00:00.000Z` },
        end: { dateTime: `${sunday}T08:30:00.000Z` },
        attendees: [{ email: "ana@studex.test" }],
      },
    ]);
    expect(google.visible[0].description).toContain(`https://os.studex.test/send/calls/${id}`);
    const link = google.visible[0].hangoutLink!;
    expect(mailbox.sent).toHaveLength(1);
    expect(mailbox.last()).toMatchObject({ to: "pau@example.test" });
    expect(mailbox.last().text).toMatch(
      /Hola, Pau: el domingo, \d+ de marzo de \d+, a las 10:00, con Ana \(30 min\)\./,
    );
    expect(mailbox.last().text).toContain(link);
    expect(mailbox.last().html).toContain(link);
    expect(mailbox.last().attachments![0].contentType).toContain("text/calendar");
    expect(ics()).toContain(`DTSTART:${sunday.replace(/-/g, "")}T080000Z`);
    expect(await getCall(id)).toMatchObject({
      status: "booked",
      meetUrl: link,
      customer: "Pau Serra",
      person: "Ana",
      startsAt: new Date(`${sunday}T08:00:00Z`),
    });
    expect((await upcomingCalls()).map((c) => c.id)).toEqual([id]);
  });
  it("never tells Google the customer's address", async () => {
    await book({ copyPayer: true });
    expect(mailbox.last().cc).toBe("rosa@example.test");
    const asked = google.requests.map((r) => decodeURIComponent(r.url) + r.body).join("\n");
    expect(asked).not.toMatch(/pau@|rosa@/);
  });
  it("moves a new lead on the board, and leaves the others where they are", async () => {
    const [fresh, further] = [await lead(), await lead({ leadStage: "proposal_sent" })];
    await book({}, fresh);
    await book({ time: "11:00" }, further);
    const stage = async (id: string) =>
      (await db.select().from(s.contacts).where(eq(s.contacts.id, id)))[0].leadStage;
    expect(await stage(fresh)).toBe("call_booked");
    expect(await stage(further)).toBe("proposal_sent");
  });
  it("shows on the customer's timeline", async () => {
    const pau = await lead();
    const id = await book({}, pau);
    const items = await timeline({ contactId: pau });
    expect(items.filter((i) => i.type === "call")).toMatchObject([
      { href: `/send/calls/${id}`, call: { minutes: 30, status: "booked" }, userId: ana },
    ]);
    expect(items.filter((i) => i.type === "email")).toHaveLength(1);
  });
  it("is on our own calendar, for whoever takes it", async () => {
    const id = await book();
    const layer = (o: object = {}) =>
      calendarItems(translatorFor("en"), { from: sunday, to: sunday, layers: ["calls"], ...o });
    expect(await layer()).toMatchObject([
      {
        layer: "calls",
        date: sunday,
        time: "10:00",
        minutes: 30,
        title: "Call with Pau Serra",
        href: `/send/calls/${id}`,
        userId: ana,
      },
    ]);
    expect(await layer({ userId: ana })).toHaveLength(1);
    expect(await layer({ userId: marc })).toEqual([]);
    expect(await layer({ brand: "faro" })).toEqual([]);
    await cancel(id);
    expect(await layer()).toEqual([]);
  });
  it("isn't booked when the email fails, without a trace in the calendar", async () => {
    mailbox.down = true;
    await expect(book()).rejects.toThrow("invoices.errors.email");
    expect(google.visible).toEqual([]);
    expect(await db.select().from(s.calls)).toEqual([]);
    // The list of emails says so, and doesn't lead to a call that isn't there.
    expect((await recentEmails(1))[0]).toMatchObject({ status: "failed", href: null });
  });
  it("isn't booked without a Meet link, and nobody gets an email", async () => {
    google.meet = false;
    await expect(book()).rejects.toThrow("calls.errors.noMeet");
    expect(google.visible).toEqual([]);
    expect(mailbox.sent).toEqual([]);
    expect(await db.select().from(s.calls)).toEqual([]);
  });
  it("isn't booked while Google is away or not connected", async () => {
    google.failing.add("POST");
    await expect(book()).rejects.toThrow("calls.errors.google");
    google.revoked = true;
    await expect(book()).rejects.toThrow("calls.errors.reconnect");
    await disconnect(ana);
    await expect(book()).rejects.toThrow("calls.errors.notConnected");
    expect(mailbox.sent).toEqual([]);
    expect(await upcomingCalls()).toEqual([]);
  });
  it("needs a moment that is still to come and a finished text", async () => {
    await expect(book({ date: `${year - 2}-01-10` })).rejects.toMatchObject({
      message: "calls.errors.past",
      field: "date",
    });
    await expect(book({ body: "{link}" })).rejects.toThrow("send.errors.gaps");
    expect(google.requests).toEqual([]);
  });
  it("doesn't give one founder two calls at once, but the other can take one", async () => {
    await book();
    await expect(book({ time: "10:15" })).rejects.toMatchObject({
      message: "calls.errors.overlap",
      field: "time",
      values: { time: "10:00" },
    });
    await book({ time: "10:30" });
    await book({ time: "10:15", userId: marc });
    expect(google.visible).toHaveLength(3);
  });
  it("is booked once when the button is pressed twice", async () => {
    const v = booking(await lead());
    const r = await Promise.allSettled([bookCall(v, ana), bookCall(v, ana)]);
    expect(r.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(google.visible).toHaveLength(1);
    expect(mailbox.sent).toHaveLength(1);
  });
});

describe("moving a call", () => {
  it("changes the same event, keeps the link and tells the customer", async () => {
    const id = await book();
    const link = google.visible[0].hangoutLink!;
    await move(id);
    expect(google.visible).toMatchObject([
      {
        start: { dateTime: `${sunday}T10:00:00.000Z` },
        end: { dateTime: `${sunday}T10:45:00.000Z` },
      },
    ]);
    expect(mailbox.sent).toHaveLength(2);
    expect(mailbox.last().text).toContain("a las 12:00");
    expect(mailbox.last().text).toContain(link);
    expect(ics()).toContain("SEQUENCE:1");
    expect(await rowOf(id)).toMatchObject({
      startsAt: new Date(`${sunday}T10:00:00Z`),
      sequence: 1,
      googleTodo: null,
      claimedAt: null,
    });
  });
  it("can overlap its own old time, but not another call", async () => {
    const id = await book();
    await move(id, { time: "10:15" });
    await book({ time: "13:00" });
    await expect(move(id, { time: "12:45" })).rejects.toThrow("calls.errors.overlap");
  });
  it("goes back to the old time everywhere when the email fails", async () => {
    const id = await book();
    mailbox.down = true;
    await expect(move(id)).rejects.toThrow("invoices.errors.email");
    expect(google.visible).toMatchObject([{ start: { dateTime: `${sunday}T08:00:00.000Z` } }]);
    expect(await rowOf(id)).toMatchObject({
      startsAt: new Date(`${sunday}T08:00:00Z`),
      sequence: 0,
      googleTodo: null,
      claimedAt: null,
    });
  });
  it("makes a new event with a new link when somebody deleted it in Google", async () => {
    const id = await book();
    google.events.clear();
    await move(id);
    expect(google.visible).toHaveLength(1);
    const row = await rowOf(id);
    expect(row.meetUrl).toBe(google.visible[0].hangoutLink);
    expect(row.googleEventId).toBe(google.visible[0].id);
    expect(mailbox.last().text).toContain(row.meetUrl!);
  });
  it("happens once when two people do it at the same time", async () => {
    const id = await book();
    const r = await Promise.allSettled([move(id), move(id, { time: "15:00" })]);
    const failed = r.find((x) => x.status === "rejected") as PromiseRejectedResult;
    expect(failed.reason.message).toBe("calls.errors.busy");
    expect(mailbox.sent).toHaveLength(2);
  });
  it("isn't possible once it has begun", async () => {
    const id = await book();
    await db.update(s.calls).set({ startsAt: new Date(Date.now() - 60_000) });
    await expect(move(id)).rejects.toThrow("calls.errors.over");
    await expect(cancel(id)).rejects.toThrow("calls.errors.over");
  });
});

describe("cancelling a call", () => {
  it("tells the customer and takes it out of the calendar", async () => {
    const id = await book();
    await cancel(id, { subject: "Llamada cancelada", body: "La del {date} no será." });
    expect(google.visible).toEqual([]);
    expect(mailbox.last().text).not.toContain("meet.google.com");
    expect(ics()).toContain("METHOD:CANCEL");
    expect(await getCall(id)).toMatchObject({ status: "cancelled" });
    expect(await rowOf(id)).toMatchObject({ googleTodo: null });
    expect(await upcomingCalls()).toEqual([]);
    await expect(cancel(id)).rejects.toThrow("calls.errors.cancelled");
  });
  it("stays when the email fails", async () => {
    const id = await book();
    mailbox.down = true;
    await expect(cancel(id)).rejects.toThrow("invoices.errors.email");
    expect(google.visible).toHaveLength(1);
    expect(await rowOf(id)).toMatchObject({ status: "booked", claimedAt: null });
  });
  it("works after it was deleted in Google by hand", async () => {
    const id = await book();
    google.events.clear();
    await cancel(id);
    expect(await rowOf(id)).toMatchObject({ status: "cancelled", googleTodo: null });
  });
  it("works while Google is away: the hourly run takes it out later", async () => {
    const id = await book();
    google.failing.add("DELETE");
    await cancel(id);
    expect(await rowOf(id)).toMatchObject({ status: "cancelled", googleTodo: "remove" });
    google.failing.clear();
    await tidyCalls(later());
    expect(google.visible).toEqual([]);
    expect(await rowOf(id)).toMatchObject({ googleTodo: null });
  });
});

describe("the hourly run", () => {
  it("leaves alone what is happening right now, and what is in order", async () => {
    const id = await book();
    await db.update(s.calls).set({ status: "pending" }).where(eq(s.calls.id, id));
    await tidyCalls();
    expect(await rowOf(id)).toMatchObject({ status: "pending" });
    await db.update(s.calls).set({ status: "booked" }).where(eq(s.calls.id, id));
    google.requests = [];
    await tidyCalls(later());
    expect(google.requests).toEqual([]);
  });
  it("finishes a booking whose email went out before something broke", async () => {
    const pau = await lead();
    const id = await book({}, pau);
    await db.update(s.calls).set({ status: "pending" }).where(eq(s.calls.id, id));
    await tidyCalls(later());
    expect(await rowOf(id)).toMatchObject({ status: "booked" });
    expect(google.visible).toHaveLength(1);
  });
  it("undoes one the customer never heard of", async () => {
    const id = await book();
    await db.delete(s.emailLog);
    await db.update(s.calls).set({ status: "pending" }).where(eq(s.calls.id, id));
    await tidyCalls(later());
    expect(await rowOf(id)).toBeUndefined();
    expect(google.visible).toEqual([]);
  });
  it("puts an event back to the time we have", async () => {
    const id = await book();
    google.visible[0].start.dateTime = `${sunday}T15:00:00.000Z`;
    await db.update(s.calls).set({ googleTodo: "update" }).where(eq(s.calls.id, id));
    await tidyCalls(later());
    expect(google.visible).toMatchObject([{ start: { dateTime: `${sunday}T08:00:00.000Z` } }]);
    expect(await rowOf(id)).toMatchObject({ googleTodo: null });
  });
  it("waits while the calendar is disconnected", async () => {
    const id = await book();
    await disconnect(ana);
    await cancel(id);
    await tidyCalls(later());
    expect(await rowOf(id)).toMatchObject({ googleTodo: "remove" });
    await finishConnect("good-code", ana);
    await tidyCalls(later());
    expect(google.visible).toEqual([]);
  });
});
