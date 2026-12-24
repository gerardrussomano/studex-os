import "server-only";
import { and, asc, eq, gt, inArray, isNotNull, isNull, lt, ne, or, type SQL } from "drizzle-orm";
import { calls, contacts, emailLog, organisations, tradeNames, users } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { fullName } from "@/lib/crm/name";
import { moveLead, soleLead } from "@/lib/crm/service";
import { amsterdamParts, amsterdamToUtc } from "@/lib/dates";
import { db, type Tx } from "@/lib/db";
import { sendCustomerEmail } from "@/lib/email/customer";
import { assertNoGaps } from "@/lib/email/gaps";
import { mayEmail } from "@/lib/email/limit";
import { env } from "@/lib/env";
import { UserError } from "@/lib/errors";
import { GoogleError } from "@/lib/google/client";
import { connection, withGoogle } from "@/lib/google/connection";
import { fillTemplate } from "@/lib/i18n/doc-format";
import { docTranslator } from "@/lib/i18n/documents";
import { requireTarget, type SendTarget } from "@/lib/send/customer";
import { requireTradeName } from "@/lib/send/email";
import { eventTimes, insertWithMeet, newEventId } from "./event";
import { callIcs } from "./ics";
import type { BookValues, CancelValues, MoveValues } from "./schemas";
import { callValues } from "./text";

/*
 * Google and Resend are never called inside a database transaction. Each step
 * is written down first, so what a crash leaves behind is put right by
 * tidyCalls: the calendar follows the app, and the app follows what the
 * customer was told.
 */
export type CallRow = typeof calls.$inferSelect;
type TradeName = typeof tradeNames.$inferSelect;
const MINUTE = 60_000;
/** Nothing we do with a call takes this long; older leftovers are from something that broke. */
const LEFTOVER = 10 * MINUTE;

const minutesOf = (c: Pick<CallRow, "startsAt" | "endsAt">) =>
  Math.round((c.endsAt.getTime() - c.startsAt.getTime()) / MINUTE);

function period(v: { date: string; time: string; minutes: number }) {
  const startsAt = amsterdamToUtc(v.date, v.time);
  if (startsAt.getTime() <= Date.now()) throw new UserError("calls.errors.past", "date");
  return { startsAt, endsAt: new Date(startsAt.getTime() + v.minutes * MINUTE) };
}

/** One founder can't be in two calls. Locks them, so two bookings can't slip past each other. */
async function assertFree(
  tx: Tx,
  userId: string,
  c: { startsAt: Date; endsAt: Date },
  except?: string,
) {
  const [person] = await tx.select().from(users).where(eq(users.id, userId)).for("update");
  if (!person) throw new UserError("common.notFound", "userId");
  const [other] = await tx
    .select()
    .from(calls)
    .where(
      and(
        eq(calls.userId, userId),
        inArray(calls.status, ["pending", "booked"]),
        lt(calls.startsAt, c.endsAt),
        gt(calls.endsAt, c.startsAt),
        except ? ne(calls.id, except) : undefined,
      ),
    )
    .orderBy(asc(calls.startsAt))
    .limit(1);
  if (other)
    throw new UserError("calls.errors.overlap", "time", {
      time: amsterdamParts(other.startsAt).time,
    });
  return person;
}

/** What the calendar shows. The customer isn't a guest, so Google never gets their address. */
const eventOf = (c: Pick<CallRow, "id">, target: SendTarget, tradeName: TradeName) => ({
  summary: `${target.name} (${tradeName.name})`,
  description: new URL(`/send/calls/${c.id}`, env().APP_URL).toString(),
});

/** The text with everything filled in; refuses one that isn't finished. */
function written(
  v: { subject: string; body: string },
  c: Pick<CallRow, "startsAt" | "endsAt" | "language">,
  target: SendTarget,
  person: { name: string | null },
  tradeName: TradeName,
) {
  const at = amsterdamParts(c.startsAt);
  const values = callValues(
    {
      ...at,
      minutes: minutesOf(c),
      person: person.name ?? tradeName.name,
      name: target.proposed.greeting,
      tradeName: tradeName.name,
    },
    c.language,
  );
  const text = {
    subject: fillTemplate(v.subject, values),
    body: fillTemplate(v.body, values),
  };
  assertNoGaps(text.subject, text.body);
  return text;
}

async function tell(
  key: "call_booked" | "call_moved" | "call_cancelled",
  c: CallRow,
  text: { subject: string; body: string },
  tradeName: TradeName,
) {
  const t = docTranslator(c.language);
  const cancelled = key === "call_cancelled";
  await sendCustomerEmail({
    tradeName,
    language: c.language,
    to: c.toEmail!,
    cc: c.ccEmail,
    ...text,
    cta: cancelled ? undefined : { label: t("emails.cta.call"), url: c.meetUrl! },
    attachments: [
      {
        filename: "studex.ics",
        contentType: `text/calendar; charset=utf-8; method=${cancelled ? "CANCEL" : "PUBLISH"}`,
        content: Buffer.from(
          callIcs({
            ...c,
            title: t("emails.callTitle", { tradeName: tradeName.name }),
            organiser: tradeName.senderEmail
              ? { name: tradeName.senderName ?? tradeName.name, email: tradeName.senderEmail }
              : null,
            cancelled,
            now: new Date(),
          }),
        ),
      },
    ],
    templateKey: key,
    entityType: "call",
    entityId: c.id,
  });
}

// --- Booking ----------------------------------------------------------------
/** Calendar first, then the email: nobody is told about a call that has no link. */
export async function bookCall(v: BookValues, userId: string): Promise<string> {
  const target = await requireTarget(v.customer);
  const tradeName = await requireTradeName(v.tradeNameId);
  const when = period(v);
  const google = await connection();
  if (!google) throw new UserError("calls.errors.notConnected");
  const [person] = await db.select().from(users).where(eq(users.id, v.userId));
  if (!person) throw new UserError("common.notFound", "userId");
  const text = written(v, { ...when, language: v.language }, target, person, tradeName);
  await mayEmail(userId);

  const row = await db.transaction(async (tx) => {
    await assertFree(tx, v.userId, when);
    const [created] = await tx
      .insert(calls)
      .values({
        contactId: target.contactId,
        organisationId: target.organisationId,
        tradeNameId: tradeName.id,
        userId: v.userId,
        language: v.language,
        ...when,
        toEmail: v.to,
        ccEmail: v.copyPayer ? (target.payer?.email ?? null) : null,
        googleCalendarId: google.calendarId,
        googleEventId: newEventId(),
        createdBy: userId,
      })
      .returning();
    return created;
  });
  try {
    const meetUrl = await withGoogle((api) =>
      insertWithMeet(api, row.googleCalendarId, row.googleEventId, {
        ...eventOf(row, target, tradeName),
        ...eventTimes(row),
        attendees: [{ email: person.email, responseStatus: "accepted" }],
      }),
    );
    await db.update(calls).set({ meetUrl }).where(eq(calls.id, row.id));
    await tell("call_booked", { ...row, meetUrl }, text, tradeName);
  } catch (e) {
    await undoBooking(row);
    throw e;
  }
  await finishBooking(row, userId);
  return row.id;
}
/** The customer hasn't heard of it: no event and no row stay behind. */
async function undoBooking(row: CallRow) {
  await db
    .update(calls)
    .set({ status: "erased", googleTodo: "remove", toEmail: null, ccEmail: null })
    .where(eq(calls.id, row.id));
  await removeEvents([row]);
}
/** The customer has the link. */
async function finishBooking(row: CallRow, userId: string | null) {
  await db.transaction(async (tx) => {
    const [after] = await tx
      .update(calls)
      .set({ status: "booked" })
      .where(and(eq(calls.id, row.id), eq(calls.status, "pending")))
      .returning();
    if (after)
      await recordAudit(
        { userId, action: "create", entityType: "call", entityId: row.id, after: auditOf(after) },
        tx,
      );
  });
  try {
    const lead = await soleLead(row, ["new"]);
    if (lead && userId) await moveLead({ id: lead, stage: "call_booked", reason: null }, userId);
  } catch (e) {
    // The call stands; the board can be moved by hand.
    console.error(`[calls] lead: ${e instanceof Error ? e.message : "?"}`);
  }
}
const auditOf = (c: CallRow) => ({
  contactId: c.contactId,
  organisationId: c.organisationId,
  userId: c.userId,
  startsAt: c.startsAt,
  endsAt: c.endsAt,
  status: c.status,
});

// --- Changing ---------------------------------------------------------------
/** Only one change at a time, and only while the call is still to come. */
async function claim(id: string): Promise<CallRow> {
  const now = new Date();
  const [row] = await db
    .update(calls)
    .set({ claimedAt: now })
    .where(
      and(
        eq(calls.id, id),
        eq(calls.status, "booked"),
        gt(calls.startsAt, now),
        or(isNull(calls.claimedAt), lt(calls.claimedAt, new Date(now.getTime() - LEFTOVER))),
      ),
    )
    .returning();
  if (row) return row;
  const [c] = await db.select().from(calls).where(eq(calls.id, id));
  if (!c || c.status === "erased") throw new UserError("common.notFound");
  if (c.status === "cancelled") throw new UserError("calls.errors.cancelled");
  if (c.startsAt <= now) throw new UserError("calls.errors.over");
  throw new UserError("calls.errors.busy");
}
const release = (id: string) => db.update(calls).set({ claimedAt: null }).where(eq(calls.id, id));

const refOf = (c: Pick<CallRow, "contactId" | "organisationId">) =>
  c.contactId ? `contact:${c.contactId}` : `organisation:${c.organisationId}`;
async function context(row: CallRow) {
  const target = await requireTarget(refOf(row));
  const tradeName = await requireTradeName(row.tradeNameId);
  const [person] = await db.select().from(users).where(eq(users.id, row.userId));
  return { target, tradeName, person };
}
const addressed = (v: { to: string; copyPayer: boolean }, target: SendTarget) => ({
  toEmail: v.to,
  ccEmail: v.copyPayer ? (target.payer?.email ?? null) : null,
});

/** Another time: in the calendar first, then the customer hears. Back as it was if they can't. */
export async function moveCall(v: MoveValues, userId: string) {
  const when = period(v);
  const row = await claim(v.id);
  try {
    const { target, tradeName, person } = await context(row);
    const next = { ...row, ...when, ...addressed(v, target), sequence: row.sequence + 1 };
    const text = written(v, next, target, person, tradeName);
    await db.transaction((tx) => assertFree(tx, row.userId, when, row.id));
    await mayEmail(userId);
    // Whatever happens now, the hourly run can bring the calendar back to what this row says.
    await db.update(calls).set({ googleTodo: "update" }).where(eq(calls.id, row.id));
    const event = await withGoogle(async (api, calendarId) => {
      try {
        const e = await api.patchEvent(row.googleCalendarId, row.googleEventId, eventTimes(when));
        return { meetUrl: e.hangoutLink ?? row.meetUrl };
      } catch (e) {
        if (!(e instanceof GoogleError && (e.status === 404 || e.status === 410))) throw e;
        // Deleted for good in Google: a new event, with a new link.
        const googleEventId = newEventId();
        const meetUrl = await insertWithMeet(api, calendarId, googleEventId, {
          ...eventOf(row, target, tradeName),
          ...eventTimes(when),
          attendees: [{ email: person.email, responseStatus: "accepted" }],
        });
        return { meetUrl, googleEventId, googleCalendarId: calendarId };
      }
    });
    const moved = { ...next, ...event };
    try {
      await tell("call_moved", moved, text, tradeName);
    } catch (e) {
      await putBack(row, moved);
      throw e;
    }
    await db.transaction(async (tx) => {
      const [after] = await tx
        .update(calls)
        .set({
          ...when,
          ...event,
          toEmail: next.toEmail,
          ccEmail: next.ccEmail,
          sequence: next.sequence,
          googleTodo: null,
        })
        .where(eq(calls.id, row.id))
        .returning();
      await recordAudit(
        {
          userId,
          action: "update",
          entityType: "call",
          entityId: row.id,
          before: auditOf(row),
          after: auditOf(after),
        },
        tx,
      );
    });
  } finally {
    await release(row.id);
  }
}
/** The customer still expects the old time. If Google doesn't answer, the hourly run does it. */
async function putBack(row: CallRow, moved: CallRow) {
  try {
    await withGoogle(async (api) => {
      if (moved.googleEventId === row.googleEventId)
        await api.patchEvent(row.googleCalendarId, row.googleEventId, eventTimes(row));
      else await api.deleteEvent(moved.googleCalendarId, moved.googleEventId);
    });
    await db.update(calls).set({ googleTodo: null }).where(eq(calls.id, row.id));
  } catch (e) {
    if (!(e instanceof UserError)) throw e;
  }
}

/** The customer hears first; then the event goes, now or with the hourly run. */
export async function cancelCall(v: CancelValues, userId: string) {
  const row = await claim(v.id);
  let cancelled: CallRow;
  try {
    const { target, tradeName, person } = await context(row);
    const next = { ...row, ...addressed(v, target), sequence: row.sequence + 1 };
    const text = written(v, next, target, person, tradeName);
    await mayEmail(userId);
    await tell("call_cancelled", next, text, tradeName);
    cancelled = await db.transaction(async (tx) => {
      const [after] = await tx
        .update(calls)
        .set({
          status: "cancelled",
          cancelledAt: new Date(),
          googleTodo: "remove",
          sequence: next.sequence,
        })
        .where(eq(calls.id, row.id))
        .returning();
      await recordAudit(
        {
          userId,
          action: "update",
          entityType: "call",
          entityId: row.id,
          before: auditOf(row),
          after: auditOf(after),
        },
        tx,
      );
      return after;
    });
  } finally {
    await release(row.id);
  }
  await removeEvents([cancelled]);
}

// --- Google catches up ------------------------------------------------------
/** Takes events out of the calendar. What doesn't work now is tried again every hour. */
async function removeEvents(rows: CallRow[]) {
  try {
    await withGoogle(async (api) => {
      for (const row of rows) {
        await api.deleteEvent(row.googleCalendarId, row.googleEventId);
        // An erased one was only kept to remember this.
        await db.delete(calls).where(and(eq(calls.id, row.id), eq(calls.status, "erased")));
        await db.update(calls).set({ googleTodo: null }).where(eq(calls.id, row.id));
      }
    });
  } catch (e) {
    if (!(e instanceof UserError)) throw e;
  }
}

/** How many events still have to change in Google (shown in Settings while it is disconnected). */
export const waitingForGoogle = () => db.$count(calls, isNotNull(calls.googleTodo));

/** Hourly: finishes or undoes what something interrupted, and catches up with Google. */
export async function tidyCalls(now = new Date()) {
  const before = new Date(now.getTime() - LEFTOVER);
  const stuck = await db
    .select()
    .from(calls)
    .where(and(eq(calls.status, "pending"), lt(calls.updatedAt, before)));
  for (const row of stuck) {
    const [sent] = await db
      .select({ id: emailLog.id })
      .from(emailLog)
      .where(
        and(
          eq(emailLog.entityId, row.id),
          eq(emailLog.templateKey, "call_booked"),
          eq(emailLog.status, "sent"),
        ),
      );
    if (sent) await finishBooking(row, row.createdBy);
    else await undoBooking(row);
  }
  const behind = await db
    .select()
    .from(calls)
    .where(and(isNotNull(calls.googleTodo), lt(calls.updatedAt, before)));
  const google = behind.length ? await connection() : null;
  if (!google || google.broken) return;
  await removeEvents(behind.filter((r) => r.googleTodo === "remove"));
  for (const row of behind.filter((r) => r.googleTodo === "update"))
    await withGoogle(async (api) => {
      try {
        await api.patchEvent(row.googleCalendarId, row.googleEventId, eventTimes(row));
      } catch (e) {
        // Deleted by hand: the call still stands, only without an event.
        if (!(e instanceof GoogleError && (e.status === 404 || e.status === 410))) throw e;
      }
      await db.update(calls).set({ googleTodo: null }).where(eq(calls.id, row.id));
    });
}

// --- Reading ----------------------------------------------------------------
export async function listCalls(where: SQL | undefined) {
  const rows = await db
    .select({
      call: calls,
      contact: contacts,
      organisation: organisations,
      user: users,
      tradeNames,
    })
    .from(calls)
    .innerJoin(users, eq(users.id, calls.userId))
    .innerJoin(tradeNames, eq(tradeNames.id, calls.tradeNameId))
    .leftJoin(contacts, eq(contacts.id, calls.contactId))
    .leftJoin(organisations, eq(organisations.id, calls.organisationId))
    .where(and(inArray(calls.status, ["booked", "cancelled"]), where))
    .orderBy(asc(calls.startsAt));
  return rows.map(({ call, contact, organisation, user, tradeNames: tradeName }) => ({
    ...call,
    minutes: minutesOf(call),
    ref: refOf(call),
    customer: contact ? fullName(contact) : (organisation?.name ?? ""),
    customerHref: contact
      ? `/contacts/${contact.id}`
      : `/contacts/organisations/${organisation!.id}`,
    person: user.name ?? user.email,
    tradeName,
  }));
}
export type Call = Awaited<ReturnType<typeof listCalls>>[number];
export const getCall = async (id: string): Promise<Call | null> =>
  (await listCalls(eq(calls.id, id)))[0] ?? null;
/** Still to come or going on, soonest first. */
export const upcomingCalls = () =>
  listCalls(and(eq(calls.status, "booked"), gt(calls.endsAt, new Date())));
