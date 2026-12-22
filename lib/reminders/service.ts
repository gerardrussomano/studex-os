import "server-only";
import {
  and,
  asc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  like,
  lte,
  ne,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import { db } from "@/lib/db";
import {
  applicationDeadlines,
  applications,
  contacts,
  projects,
  reminders,
  studentDocuments,
  taxEvents,
  users,
} from "@/db/schema";
import { env } from "@/lib/env";
import { addDays, amsterdamParts, amsterdamToUtc } from "@/lib/dates";
import { UserError } from "@/lib/errors";
import { formatDateLong, todayInAmsterdam } from "@/lib/format";
import { type AnyTranslator, translatorFor } from "@/lib/i18n/translator";
import { notify } from "@/lib/notifications/service";
import { getSetting } from "@/lib/settings";
import { syncTaxEvents } from "@/lib/tax-calendar/sync";
import { taxEventTitle } from "@/lib/tax-calendar/titles";

export const OPEN: ("pending" | "sent" | "snoozed")[] = ["pending", "sent", "snoozed"];
/** When a reminder is due: its snooze if it has one, otherwise its own time. */
export const dueAtSql = sql<Date>`coalesce(${reminders.snoozedUntil}, ${reminders.remindAt})`;

export const deadlineTitle = (
  t: AnyTranslator,
  d: { student: string; university: string; kind: string; label: string },
) => `${d.student}: ${d.label || t(`projects.deadlineKinds.${d.kind}`)} · ${d.university}`;
export const documentTitle = (
  t: AnyTranslator,
  d: { student: string; type: string; label: string | null },
) =>
  t("calendar.documentExpires", {
    document: d.label || t(`projects.documentTypes.${d.type}`),
    name: d.student,
  });

export async function openDeadlines(from?: string, to?: string) {
  return db
    .select({
      id: applicationDeadlines.id,
      label: applicationDeadlines.label,
      kind: applicationDeadlines.kind,
      dueDate: applicationDeadlines.dueDate,
      dueTime: applicationDeadlines.dueTime,
      doneAt: applicationDeadlines.doneAt,
      university: applications.university,
      projectId: applications.projectId,
      ownerUserId: projects.ownerUserId,
      tradeNameId: projects.tradeNameId,
      student: sql<string>`concat_ws(' ', ${contacts.firstName}, ${contacts.lastName})`,
    })
    .from(applicationDeadlines)
    .innerJoin(applications, eq(applications.id, applicationDeadlines.applicationId))
    .innerJoin(projects, eq(projects.id, applications.projectId))
    .innerJoin(contacts, eq(contacts.id, applications.studentContactId))
    .where(
      and(
        isNull(applications.deletedAt),
        isNull(projects.deletedAt),
        isNull(contacts.deletedAt),
        ne(applications.status, "rejected"),
        from ? gte(applicationDeadlines.dueDate, from) : undefined,
        to ? lte(applicationDeadlines.dueDate, to) : undefined,
      ),
    )
    .orderBy(asc(applicationDeadlines.dueDate));
}
export async function expiringDocuments(from?: string, to?: string) {
  return db
    .select({
      id: studentDocuments.id,
      type: studentDocuments.type,
      label: studentDocuments.label,
      expiresOn: studentDocuments.expiresOn,
      projectId: studentDocuments.projectId,
      contactId: studentDocuments.contactId,
      ownerUserId: projects.ownerUserId,
      tradeNameId: projects.tradeNameId,
      student: sql<string>`concat_ws(' ', ${contacts.firstName}, ${contacts.lastName})`,
    })
    .from(studentDocuments)
    .innerJoin(contacts, eq(contacts.id, studentDocuments.contactId))
    .leftJoin(projects, eq(projects.id, studentDocuments.projectId))
    .where(
      and(
        isNotNull(studentDocuments.expiresOn),
        isNull(contacts.deletedAt),
        isNull(projects.deletedAt),
        from ? gte(studentDocuments.expiresOn, from) : undefined,
        to ? lte(studentDocuments.expiresOn, to) : undefined,
      ),
    );
}

interface Wanted {
  sourceKey: string;
  title: string;
  remindAt: Date;
  userId: string | null;
  layer: "tax" | "student";
  entityType: string;
  entityId: string;
  href: string | null;
}

/**
 * Rebuilds the generated reminders (tax calendar, application deadlines,
 * document expiries). Idempotent: every reminder has a stable key, and one
 * whose date moved becomes pending again. Reminders already in the past are
 * not created.
 */
export async function syncReminders(today = todayInAmsterdam()) {
  const generated = await syncTaxEvents(today);
  const t = translatorFor("es");
  const offsetsOf = new Map(generated.map((g) => [g.ruleCode, g.reminderOffsets]));
  const [events, deadlines, documents, studentOffsets] = await Promise.all([
    db
      .select()
      .from(taxEvents)
      .where(and(isNull(taxEvents.doneAt), gte(taxEvents.dueDate, today))),
    openDeadlines(today),
    expiringDocuments(today),
    getSetting("reminders.studentOffsets"),
  ]);
  const wanted: Wanted[] = [];
  const add = (
    w: Omit<Wanted, "remindAt" | "sourceKey">,
    prefix: string,
    base: string,
    offset: number,
  ) => {
    const day = addDays(base, -offset);
    if (day < today) return;
    wanted.push({ ...w, sourceKey: `${prefix}:${offset}`, remindAt: amsterdamToUtc(day, "08:00") });
  };
  for (const e of events)
    for (const offset of offsetsOf.get(e.ruleCode) ?? [])
      add(
        {
          title: taxEventTitle(t, e),
          userId: e.userId,
          layer: "tax",
          entityType: "tax_event",
          entityId: e.id,
          href: e.href,
        },
        `tax:${e.ruleCode}:${e.periodKey}:${e.userId ?? "all"}`,
        e.effectiveDate,
        offset,
      );
  for (const d of deadlines)
    if (!d.doneAt)
      for (const offset of studentOffsets)
        add(
          {
            title: deadlineTitle(t, d),
            userId: null,
            layer: "student",
            entityType: "application_deadline",
            entityId: d.id,
            href: `/projects/${d.projectId}?tab=applications`,
          },
          `student:${d.id}`,
          d.dueDate,
          offset,
        );
  for (const d of documents)
    for (const offset of studentOffsets)
      add(
        {
          title: documentTitle(t, d),
          userId: null,
          layer: "student",
          entityType: "student_document",
          entityId: d.id,
          href: d.projectId ? `/projects/${d.projectId}?tab=documents` : `/contacts/${d.contactId}`,
        },
        `doc:${d.id}`,
        d.expiresOn!,
        offset,
      );

  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(727002)`);
    const keys = wanted.map((w) => w.sourceKey);
    await tx
      .delete(reminders)
      .where(
        and(
          eq(reminders.status, "pending"),
          or(...["tax:%", "student:%", "doc:%"].map((p) => like(reminders.sourceKey, p))),
          keys.length ? notInArray(reminders.sourceKey, keys) : undefined,
          gte(reminders.remindAt, amsterdamToUtc(today)),
        ),
      );
    for (let i = 0; i < wanted.length; i += 200)
      await tx
        .insert(reminders)
        .values(wanted.slice(i, i + 200))
        .onConflictDoUpdate({
          target: reminders.sourceKey,
          set: {
            title: sql`excluded.title`,
            userId: sql`excluded.user_id`,
            entityId: sql`excluded.entity_id`,
            href: sql`excluded.href`,
            remindAt: sql`excluded.remind_at`,
            status: sql`case when ${reminders.remindAt} <> excluded.remind_at then 'pending'::reminder_status else ${reminders.status} end`,
            snoozedUntil: sql`case when ${reminders.remindAt} <> excluded.remind_at then null else ${reminders.snoozedUntil} end`,
          },
        });
  });
  return wanted.length;
}

const forUser = (userId?: string) =>
  userId ? or(isNull(reminders.userId), eq(reminders.userId, userId)) : undefined;

/** Reminders with a title in the reader's language (generated ones are translated). */
export async function listReminders(
  t: AnyTranslator,
  f: { userId?: string; from?: Date; to?: Date; open?: boolean; layer?: "reminders" },
) {
  const rows = await db
    .select({ r: reminders, event: taxEvents, person: users.name })
    .from(reminders)
    .leftJoin(
      taxEvents,
      and(eq(reminders.entityType, "tax_event"), eq(taxEvents.id, reminders.entityId)),
    )
    .leftJoin(users, eq(users.id, taxEvents.userId))
    .where(
      and(
        ne(reminders.status, "cancelled"),
        forUser(f.userId),
        f.open ? inArray(reminders.status, OPEN) : undefined,
        f.layer ? eq(reminders.layer, f.layer) : undefined,
        f.from ? gte(dueAtSql, f.from.toISOString()) : undefined,
        f.to ? lte(dueAtSql, f.to.toISOString()) : undefined,
      ),
    )
    .orderBy(asc(dueAtSql));
  return rows.map(({ r, event, person }) => ({
    ...r,
    title: event ? taxEventTitle(t, event, person) : r.title,
    deadline: event?.dueDate ?? null,
    dueAt: r.snoozedUntil ?? r.remindAt,
  }));
}
export type ReminderRow = Awaited<ReturnType<typeof listReminders>>[number];

/** Everything to show today: due (or overdue) reminders that are still open. */
export const remindersForToday = (t: AnyTranslator, userId: string) =>
  listReminders(t, {
    userId,
    open: true,
    to: new Date(amsterdamToUtc(addDays(todayInAmsterdam(), 1)).getTime() - 1),
  });

export async function saveReminder(
  v: {
    id: string | null;
    title: string;
    notes: string | null;
    date: string;
    time: string;
    userId: string | null;
    entityType?: string | null;
    entityId?: string | null;
    href?: string | null;
  },
  createdBy: string,
) {
  const values = {
    title: v.title,
    notes: v.notes,
    remindAt: amsterdamToUtc(v.date, v.time),
    userId: v.userId,
    entityType: v.entityType ?? null,
    entityId: v.entityId ?? null,
    href: v.href ?? null,
  };
  if (!v.id) {
    await db.insert(reminders).values({ ...values, createdBy });
    return;
  }
  const [r] = await db
    .update(reminders)
    .set({
      title: v.title,
      notes: v.notes,
      remindAt: values.remindAt,
      userId: v.userId,
      status: "pending",
      snoozedUntil: null,
    })
    .where(and(eq(reminders.id, v.id), isNull(reminders.sourceKey)))
    .returning({ id: reminders.id });
  if (!r) throw new UserError("common.notFound");
}
export async function snoozeReminder(id: string, days: number) {
  const until = amsterdamToUtc(addDays(todayInAmsterdam(), days), "08:00");
  await db
    .update(reminders)
    .set({ status: "snoozed", snoozedUntil: until })
    .where(and(eq(reminders.id, id), inArray(reminders.status, OPEN)));
}
export async function completeReminder(id: string, userId: string) {
  await db
    .update(reminders)
    .set({ status: "done", doneAt: new Date(), doneBy: userId })
    .where(eq(reminders.id, id));
}
export async function deleteReminder(id: string) {
  await db.update(reminders).set({ status: "cancelled" }).where(eq(reminders.id, id));
}
/** Marking a deadline done also closes its reminders. */
export async function setTaxEventDone(id: string, done: boolean, userId: string) {
  await db.transaction(async (tx) => {
    await tx
      .update(taxEvents)
      .set({ doneAt: done ? new Date() : null, doneBy: done ? userId : null })
      .where(eq(taxEvents.id, id));
    if (done)
      await tx
        .update(reminders)
        .set({ status: "done", doneAt: new Date(), doneBy: userId })
        .where(
          and(
            eq(reminders.entityType, "tax_event"),
            eq(reminders.entityId, id),
            inArray(reminders.status, OPEN),
          ),
        );
  });
}

/**
 * Sends the reminders due up to the end of today (the cron runs in the
 * morning), in-app and by email, to one person or both. Each is claimed with
 * a status change first, so two runs never send it twice.
 */
export async function sendDueReminders(now = new Date()) {
  const today = amsterdamParts(now).date;
  const end = amsterdamToUtc(addDays(today, 1));
  const claimed = await db
    .update(reminders)
    .set({ status: "sent", sentAt: now, snoozedUntil: null })
    .where(
      and(
        inArray(reminders.status, ["pending", "snoozed"]),
        sql`${dueAtSql} < ${end.toISOString()}::timestamptz`,
      ),
    )
    .returning();
  if (!claimed.length) return 0;
  const allowed = env().ALLOWED_EMAILS;
  const team = (await db.select().from(users)).filter((u) => allowed.includes(u.email));
  const eventIds = claimed.filter((r) => r.entityType === "tax_event").map((r) => r.entityId!);
  const events = eventIds.length
    ? await db.select().from(taxEvents).where(inArray(taxEvents.id, eventIds))
    : [];
  for (const r of claimed) {
    const event = events.find((e) => e.id === r.entityId);
    for (const u of team) {
      if (r.userId && r.userId !== u.id) continue;
      const t = translatorFor(u.locale);
      const title = event ? taxEventTitle(t, event) : r.title;
      const detail = event
        ? `${t("calendar.dueOn", { date: formatDateLong(event.dueDate, u.locale) })}${event.isOfficial === "official" ? ` ${t("calendar.officialFootnote")}` : ""}`
        : [formatDateLong(r.remindAt, u.locale), r.notes].filter(Boolean).join(" · ");
      await notify({
        userId: u.id,
        type: "reminder.due",
        values: { title, detail },
        href: r.href ?? "/calendar",
      });
    }
  }
  return claimed.length;
}
