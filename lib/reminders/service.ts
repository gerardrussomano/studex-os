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
import { db, type Tx } from "@/lib/db";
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
/** Document expiries belong to the student: they outlive the project they were collected for. */
export async function expiringDocuments(from?: string, to?: string) {
  return db
    .select({
      id: studentDocuments.id,
      type: studentDocuments.type,
      label: studentDocuments.label,
      expiresOn: studentDocuments.expiresOn,
      projectId: projects.id,
      contactId: studentDocuments.contactId,
      ownerUserId: sql<string | null>`coalesce(${projects.ownerUserId}, ${contacts.ownerUserId})`,
      tradeNameId: sql<string | null>`coalesce(${projects.tradeNameId}, ${contacts.tradeNameId})`,
      student: sql<string>`concat_ws(' ', ${contacts.firstName}, ${contacts.lastName})`,
    })
    .from(studentDocuments)
    .innerJoin(contacts, eq(contacts.id, studentDocuments.contactId))
    .leftJoin(
      projects,
      and(eq(projects.id, studentDocuments.projectId), isNull(projects.deletedAt)),
    )
    .where(
      and(
        isNotNull(studentDocuments.expiresOn),
        isNull(contacts.deletedAt),
        from ? gte(studentDocuments.expiresOn, from) : undefined,
        to ? lte(studentDocuments.expiresOn, to) : undefined,
      ),
    );
}
/** Numerus fixus selection days. */
export async function selectionDates(from?: string, to?: string) {
  const rows = await db
    .select({
      id: applications.id,
      dueDate: applications.selectionDate,
      university: applications.university,
      projectId: applications.projectId,
      ownerUserId: projects.ownerUserId,
      tradeNameId: projects.tradeNameId,
      student: sql<string>`concat_ws(' ', ${contacts.firstName}, ${contacts.lastName})`,
    })
    .from(applications)
    .innerJoin(projects, eq(projects.id, applications.projectId))
    .innerJoin(contacts, eq(contacts.id, applications.studentContactId))
    .where(
      and(
        isNotNull(applications.selectionDate),
        eq(applications.numerusFixus, true),
        ne(applications.status, "rejected"),
        isNull(applications.deletedAt),
        isNull(projects.deletedAt),
        isNull(contacts.deletedAt),
        from ? gte(applications.selectionDate, from) : undefined,
        to ? lte(applications.selectionDate, to) : undefined,
      ),
    );
  return rows.map((r) => ({ ...r, dueDate: r.dueDate!, kind: "selection", label: "" }));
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
 * selection days, document expiries). Idempotent: every reminder has a stable
 * key. One whose date moved, or whose deadline is open again, becomes pending
 * again; one whose deadline is done or gone is cancelled, sent or not.
 * Reminders already in the past are not created.
 */
export async function syncReminders(today = todayInAmsterdam()) {
  const generated = await syncTaxEvents(today);
  const t = translatorFor("es");
  const offsetsOf = new Map(generated.map((g) => [g.ruleCode, g.reminderOffsets]));
  const [events, deadlines, selections, documents, studentOffsets] = await Promise.all([
    db.select().from(taxEvents).where(isNull(taxEvents.doneAt)),
    openDeadlines(),
    selectionDates(),
    expiringDocuments(),
    getSetting("reminders.studentOffsets"),
  ]);
  const wanted: Wanted[] = [];
  /** Everything a reminder may still be about, past or future. */
  const alive = new Set<string>();
  const add = (
    w: Omit<Wanted, "remindAt" | "sourceKey">,
    prefix: string,
    base: string,
    offsets: number[],
  ) => {
    alive.add(w.entityId);
    if (base < today) return;
    for (const offset of offsets) {
      const day = addDays(base, -offset);
      if (day >= today)
        wanted.push({
          ...w,
          sourceKey: `${prefix}:${offset}`,
          remindAt: amsterdamToUtc(day, "08:00"),
        });
    }
  };
  for (const e of events)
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
      offsetsOf.get(e.ruleCode) ?? [],
    );
  const student = { userId: null, layer: "student" as const };
  for (const d of deadlines)
    if (!d.doneAt)
      add(
        {
          ...student,
          title: deadlineTitle(t, d),
          entityType: "application_deadline",
          entityId: d.id,
          href: `/projects/${d.projectId}?tab=applications`,
        },
        `student:${d.id}`,
        d.dueDate,
        studentOffsets,
      );
  for (const d of selections)
    add(
      {
        ...student,
        title: deadlineTitle(t, d),
        entityType: "application_selection",
        entityId: d.id,
        href: `/projects/${d.projectId}?tab=applications`,
      },
      `selection:${d.id}`,
      d.dueDate,
      studentOffsets,
    );
  for (const d of documents)
    add(
      {
        ...student,
        title: documentTitle(t, d),
        entityType: "student_document",
        entityId: d.id,
        href: d.projectId ? `/projects/${d.projectId}?tab=documents` : `/contacts/${d.contactId}`,
      },
      `doc:${d.id}`,
      d.expiresOn!,
      studentOffsets,
    );

  const isGenerated = or(
    ...["tax:%", "student:%", "selection:%", "doc:%"].map((p) => like(reminders.sourceKey, p)),
  );
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(727002)`);
    const keys = wanted.map((w) => w.sourceKey);
    await tx
      .delete(reminders)
      .where(
        and(
          eq(reminders.status, "pending"),
          isGenerated,
          keys.length ? notInArray(reminders.sourceKey, keys) : undefined,
          gte(reminders.remindAt, amsterdamToUtc(today)),
        ),
      );
    const open = await tx
      .select({ id: reminders.id, entityId: reminders.entityId })
      .from(reminders)
      .where(and(inArray(reminders.status, OPEN), isGenerated));
    const orphans = open.filter((r) => !alive.has(r.entityId!)).map((r) => r.id);
    if (orphans.length)
      await tx.update(reminders).set({ status: "cancelled" }).where(inArray(reminders.id, orphans));
    const again = sql`(${reminders.remindAt} <> excluded.remind_at or ${reminders.status} = 'cancelled')`;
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
            status: sql`case when ${again} then 'pending'::reminder_status else ${reminders.status} end`,
            snoozedUntil: sql`case when ${again} then null else ${reminders.snoozedUntil} end`,
          },
        });
  });
  return wanted.length;
}

/** What each generated reminder is about: its real date, and its title in the reader's language. */
async function sourcesOf(rows: { entityType: string | null; entityId: string | null }[]) {
  const has = (type: string) => rows.some((r) => r.entityType === type);
  const [events, deadlines, selections, documents] = await Promise.all([
    has("tax_event")
      ? db
          .select({ e: taxEvents, person: users.name })
          .from(taxEvents)
          .leftJoin(users, eq(users.id, taxEvents.userId))
          .where(
            inArray(
              taxEvents.id,
              rows.filter((r) => r.entityType === "tax_event").map((r) => r.entityId!),
            ),
          )
      : [],
    has("application_deadline") ? openDeadlines() : [],
    has("application_selection") ? selectionDates() : [],
    has("student_document") ? expiringDocuments() : [],
  ]);
  const map = new Map<
    string,
    { date: string; official?: boolean; title: (t: AnyTranslator) => string }
  >();
  for (const { e, person } of events)
    map.set(e.id, {
      date: e.dueDate,
      official: e.isOfficial === "official",
      title: (t) => taxEventTitle(t, e, person),
    });
  for (const d of [...deadlines, ...selections])
    map.set(d.id, { date: d.dueDate, title: (t) => deadlineTitle(t, d) });
  for (const d of documents)
    map.set(d.id, { date: d.expiresOn!, title: (t) => documentTitle(t, d) });
  return map;
}

const forUser = (userId?: string) =>
  userId ? or(isNull(reminders.userId), eq(reminders.userId, userId)) : undefined;

/** Reminders with a title in the reader's language (generated ones are translated). */
export async function listReminders(
  t: AnyTranslator,
  f: { userId?: string; from?: Date; to?: Date; open?: boolean; layer?: "reminders" },
) {
  const rows = await db
    .select()
    .from(reminders)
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
  const sources = await sourcesOf(rows);
  return rows.map((r) => {
    const source = r.entityId ? sources.get(r.entityId) : undefined;
    return {
      ...r,
      title: source ? source.title(t) : r.title,
      deadline: source?.date ?? null,
      dueAt: r.snoozedUntil ?? r.remindAt,
    };
  });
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
/** Undoes "done": pending again if its time is still ahead, otherwise back on today's list. */
export async function reopenReminder(id: string) {
  await db
    .update(reminders)
    .set({
      status: sql`case when ${reminders.remindAt} > ${new Date().toISOString()}::timestamptz then 'pending'::reminder_status else 'sent'::reminder_status end`,
      doneAt: null,
      doneBy: null,
      snoozedUntil: null,
    })
    .where(and(eq(reminders.id, id), eq(reminders.status, "done")));
}
/** Only reminders written by hand: the generated ones follow their deadline. */
export async function deleteReminder(id: string) {
  await db
    .update(reminders)
    .set({ status: "cancelled" })
    .where(and(eq(reminders.id, id), isNull(reminders.sourceKey)));
}
/** A record that is deleted takes its open reminders along. */
export async function cancelRemindersOf(tx: Tx, entityType: string, entityId: string) {
  await tx
    .update(reminders)
    .set({ status: "cancelled" })
    .where(
      and(
        eq(reminders.entityType, entityType),
        eq(reminders.entityId, entityId),
        inArray(reminders.status, OPEN),
      ),
    );
}
/** Marking a deadline done also closes its reminders; undoing it reopens the ones still ahead. */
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
    else
      await tx
        .update(reminders)
        .set({ status: "pending", doneAt: null, doneBy: null, snoozedUntil: null })
        .where(
          and(
            eq(reminders.entityType, "tax_event"),
            eq(reminders.entityId, id),
            eq(reminders.status, "done"),
            gte(reminders.remindAt, amsterdamToUtc(todayInAmsterdam())),
          ),
        );
  });
}

/** From this hour (Amsterdam) a run sends everything left for today: no later one is scheduled. */
const LAST_RUN_HOUR = 19;

/**
 * Sends the reminders due within the next hour (the cron runs hourly), in-app
 * and by email, to one person or both. Each is claimed with a status change
 * first, so two runs never send it twice; one that can't be delivered goes
 * back, and the next run tries again.
 */
export async function sendDueReminders(now = new Date(), deliver: typeof notify = notify) {
  const { date: today, hour } = amsterdamParts(now);
  const end =
    hour >= LAST_RUN_HOUR ? amsterdamToUtc(addDays(today, 1)) : new Date(now.getTime() + 3_600_000);
  const due = await db
    .select()
    .from(reminders)
    .where(
      and(
        inArray(reminders.status, ["pending", "snoozed"]),
        sql`${dueAtSql} < ${end.toISOString()}::timestamptz`,
      ),
    )
    .orderBy(asc(dueAtSql));
  if (!due.length) return 0;
  const allowed = env().ALLOWED_EMAILS;
  const team = (await db.select().from(users)).filter((u) => allowed.includes(u.email));
  const sources = await sourcesOf(due);
  let sent = 0;
  const failures: unknown[] = [];
  for (const r of due) {
    const [claimed] = await db
      .update(reminders)
      .set({ status: "sent", sentAt: now, snoozedUntil: null })
      .where(and(eq(reminders.id, r.id), eq(reminders.status, r.status)))
      .returning({ id: reminders.id });
    if (!claimed) continue;
    const source = r.entityId ? sources.get(r.entityId) : undefined;
    try {
      for (const u of team) {
        if (r.userId && r.userId !== u.id) continue;
        const t = translatorFor(u.locale);
        const detail = source
          ? `${t("calendar.dueOn", { date: formatDateLong(source.date, u.locale) })}${source.official ? ` ${t("calendar.officialFootnote")}` : ""}`
          : [formatDateLong(r.remindAt, u.locale), r.notes].filter(Boolean).join(" · ");
        await deliver({
          userId: u.id,
          type: "reminder.due",
          values: { title: source ? source.title(t) : r.title, detail },
          href: r.href ?? "/calendar",
        });
      }
      sent++;
    } catch (e) {
      failures.push(e);
      await db
        .update(reminders)
        .set({ status: r.status, sentAt: null, snoozedUntil: r.snoozedUntil })
        .where(eq(reminders.id, r.id));
    }
  }
  if (failures.length) throw new AggregateError(failures, `${failures.length} reminders not sent`);
  return sent;
}
