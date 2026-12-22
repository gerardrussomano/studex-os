import "server-only";
import { and, asc, desc, eq, gte, isNull, lte, ne, or, type SQL, sql } from "drizzle-orm";
import { db, type Tx } from "@/lib/db";
import {
  contacts,
  organisations,
  projects,
  runningTimers,
  tasks,
  timeEntries,
  tradeNames,
  users,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import type { BrandFilter } from "@/lib/brand-filter";
import { fullName } from "@/lib/crm/service";
import {
  addDays,
  amsterdamParts,
  amsterdamToUtc,
  dateRange,
  isoDate,
  startOfWeek,
} from "@/lib/dates";
import { UserError } from "@/lib/errors";
import { DAY_MINUTES, valueCents } from "./calc";
import type { Activity, ReportGroup } from "./constants";
import { type CellValues, type EntryValues, splitCustomer, type TimerValues } from "./schemas";

const minutesBetween = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / 60_000);

// --- Entries ----------------------------------------------------------------
/** The hourly rate a billable entry falls back to: the project's own, if it's hourly. */
async function projectRate(tx: Tx | typeof db, projectId: string | null) {
  if (!projectId) return null;
  const [p] = await tx
    .select({ type: projects.pricingType, rate: projects.hourlyRateCents })
    .from(projects)
    .where(eq(projects.id, projectId));
  return p?.type === "hourly" ? p.rate : null;
}

const isBillable = (choice: EntryValues["billable"], projectRate: number | null) =>
  choice === "auto" ? projectRate !== null : choice === "yes";

export async function saveEntry(v: EntryValues, userId: string): Promise<string> {
  const startAt = v.startTime ? amsterdamToUtc(v.date, v.startTime) : null;
  const endAt = v.endTime ? amsterdamToUtc(v.date, v.endTime) : null;
  const durationMinutes = startAt && endAt ? minutesBetween(startAt, endAt) : v.duration!;
  if (durationMinutes <= 0) throw new UserError("time.errors.endBeforeStart", "endTime");
  return db.transaction(async (tx) => {
    const rate = await projectRate(tx, v.projectId);
    const billable = isBillable(v.billable, rate);
    const values = {
      userId: v.userId,
      date: v.date,
      startAt,
      endAt,
      durationMinutes,
      projectId: v.projectId,
      // With a project, the customer is the project's.
      ...(v.projectId ? { contactId: null, organisationId: null } : splitCustomer(v.customer)),
      taskId: v.taskId,
      activity: v.activity,
      billable,
      rateCents: billable ? (v.rateCents ?? rate) : null,
      notes: v.notes,
    };
    if (!v.id) {
      const [row] = await tx.insert(timeEntries).values(values).returning();
      await recordAudit(
        { userId, action: "create", entityType: "time_entry", entityId: row.id, after: row },
        tx,
      );
      return row.id;
    }
    const before = await lockEntry(tx, v.id);
    const [after] = await tx
      .update(timeEntries)
      .set(values)
      .where(eq(timeEntries.id, v.id))
      .returning();
    await recordAudit(
      { userId, action: "update", entityType: "time_entry", entityId: v.id, before, after },
      tx,
    );
    return v.id;
  });
}

async function lockEntry(tx: Tx, id: string) {
  const [e] = await tx.select().from(timeEntries).where(eq(timeEntries.id, id)).for("update");
  if (!e || e.deletedAt) throw new UserError("common.notFound");
  if (e.invoiceLineId) throw new UserError("time.errors.invoiced");
  return e;
}

export async function deleteEntry(id: string, userId: string) {
  await db.transaction(async (tx) => {
    const before = await lockEntry(tx, id);
    await tx.update(timeEntries).set({ deletedAt: new Date() }).where(eq(timeEntries.id, id));
    await recordAudit(
      { userId, action: "delete", entityType: "time_entry", entityId: id, before },
      tx,
    );
  });
}

export interface EntryFilters {
  id?: string;
  from?: string;
  to?: string;
  userId?: string;
  projectId?: string;
  /** "contact:<id>" or "organisation:<id>": the entry's own customer or its project's. */
  customer?: string;
  activity?: Activity;
  brand?: BrandFilter;
  unbilled?: boolean;
  limit?: number;
}
const customerContact = sql<
  string | null
>`coalesce(${projects.customerContactId}, ${timeEntries.contactId})`;
const customerOrg = sql<
  string | null
>`coalesce(${projects.customerOrganisationId}, ${timeEntries.organisationId})`;

function where(f: EntryFilters): SQL | undefined {
  const { contactId, organisationId } = splitCustomer(f.customer ?? null);
  return and(
    isNull(timeEntries.deletedAt),
    f.id ? eq(timeEntries.id, f.id) : undefined,
    f.from ? gte(timeEntries.date, f.from) : undefined,
    f.to ? lte(timeEntries.date, f.to) : undefined,
    f.userId ? eq(timeEntries.userId, f.userId) : undefined,
    f.projectId ? eq(timeEntries.projectId, f.projectId) : undefined,
    f.activity ? eq(timeEntries.activity, f.activity) : undefined,
    contactId ? eq(customerContact, contactId) : undefined,
    organisationId ? eq(customerOrg, organisationId) : undefined,
    // Company work without a project belongs to both trade names.
    f.brand && f.brand !== "all"
      ? or(isNull(timeEntries.projectId), eq(tradeNames.brand, f.brand))
      : undefined,
    f.unbilled ? and(eq(timeEntries.billable, true), isNull(timeEntries.invoiceLineId)) : undefined,
  );
}

export async function listEntries(f: EntryFilters) {
  const q = db
    .select({
      entry: timeEntries,
      userName: users.name,
      userEmail: users.email,
      projectName: projects.name,
      taskTitle: tasks.title,
      contactId: customerContact,
      organisationId: customerOrg,
      firstName: contacts.firstName,
      lastName: contacts.lastName,
      organisationName: organisations.name,
    })
    .from(timeEntries)
    .innerJoin(users, eq(users.id, timeEntries.userId))
    .leftJoin(projects, eq(projects.id, timeEntries.projectId))
    .leftJoin(tradeNames, eq(tradeNames.id, projects.tradeNameId))
    .leftJoin(tasks, eq(tasks.id, timeEntries.taskId))
    .leftJoin(contacts, eq(contacts.id, customerContact))
    .leftJoin(organisations, eq(organisations.id, customerOrg))
    .where(where(f))
    .orderBy(desc(timeEntries.date), desc(timeEntries.startAt), desc(timeEntries.createdAt));
  const rows = await (f.limit ? q.limit(f.limit) : q);
  return rows.map(
    ({ entry, firstName, lastName, organisationName, userName, userEmail, ...r }) => ({
      ...entry,
      projectName: r.projectName,
      taskTitle: r.taskTitle,
      userName: userName ?? userEmail,
      customerRef: r.contactId
        ? `contact:${r.contactId}`
        : r.organisationId
          ? `organisation:${r.organisationId}`
          : null,
      customer: firstName ? fullName({ firstName, lastName }) : organisationName,
      valueCents: entry.billable ? valueCents(entry.durationMinutes, entry.rateCents) : 0,
    }),
  );
}
export type EntryRow = Awaited<ReturnType<typeof listEntries>>[number];

export const getEntry = async (id: string) => (await listEntries({ id }))[0] ?? null;

/** Billable hours not on an invoice yet, oldest first. */
export const unbilledHours = async (f: Omit<EntryFilters, "unbilled">) =>
  (await listEntries({ ...f, unbilled: true })).reverse();

export async function yearMinutes(userId: string, year: number): Promise<number> {
  const [{ n }] = await db
    .select({ n: sql<number>`coalesce(sum(${timeEntries.durationMinutes}), 0)::int` })
    .from(timeEntries)
    .where(where({ userId, from: isoDate(year, 1, 1), to: isoDate(year, 12, 31) }));
  return n;
}

// --- Reports ----------------------------------------------------------------
export async function report(f: EntryFilters, groupBy: ReportGroup) {
  const entries = await listEntries(f);
  interface Sum {
    minutes: number;
    billableMinutes: number;
    valueCents: number;
  }
  const zero = (): Sum => ({ minutes: 0, billableMinutes: 0, valueCents: 0 });
  const add = (s: Sum, e: EntryRow) => {
    s.minutes += e.durationMinutes;
    if (e.billable) s.billableMinutes += e.durationMinutes;
    s.valueCents += e.valueCents;
  };
  const total = zero();
  const groups = new Map<string, Sum & { key: string; label: string | null }>();
  for (const e of entries) {
    const [key, label] = {
      project: [e.projectId, e.projectName],
      customer: [e.customerRef, e.customer],
      user: [e.userId, e.userName],
      activity: [e.activity, e.activity],
      month: [e.date.slice(0, 7), e.date.slice(0, 7)],
    }[groupBy];
    const g = groups.get(key ?? "") ?? { key: key ?? "", label, ...zero() };
    add(g, e);
    add(total, e);
    groups.set(key ?? "", g);
  }
  return {
    entries,
    total,
    groups: [...groups.values()].sort((a, b) =>
      groupBy === "month"
        ? a.key.localeCompare(b.key)
        : b.minutes - a.minutes || (a.label ?? "").localeCompare(b.label ?? ""),
    ),
  };
}
export type TimeReport = Awaited<ReturnType<typeof report>>;

// --- Weekly timesheet -------------------------------------------------------
export interface SheetRow {
  projectId: string | null;
  contactId: string | null;
  organisationId: string | null;
  activity: Activity;
  label: string | null;
  cells: Record<string, { minutes: number; editable: boolean }>;
  total: number;
}
/** One row per project (or customer) and activity. */
export async function timesheet(userId: string, anyDay: string) {
  const from = startOfWeek(anyDay);
  const to = addDays(from, 6);
  const entries = await listEntries({ userId, from, to });
  const rows = new Map<string, SheetRow>();
  const dayTotals: Record<string, number> = Object.fromEntries(
    dateRange(from, to).map((d) => [d, 0]),
  );
  for (const e of entries) {
    const key = [e.projectId, e.contactId, e.organisationId, e.activity].join("|");
    const row = rows.get(key) ?? {
      projectId: e.projectId,
      contactId: e.contactId,
      organisationId: e.organisationId,
      activity: e.activity,
      label: e.projectName ?? e.customer,
      cells: {},
      total: 0,
    };
    const cell = row.cells[e.date];
    row.cells[e.date] = {
      minutes: (cell?.minutes ?? 0) + e.durationMinutes,
      // Only a single plain entry can be typed over; the rest is edited in the list.
      editable: !cell && !e.startAt && !e.invoiceLineId,
    };
    row.total += e.durationMinutes;
    dayTotals[e.date] += e.durationMinutes;
    rows.set(key, row);
  }
  return {
    from,
    to,
    days: dateRange(from, to),
    rows: [...rows.values()].sort((a, b) =>
      `${a.label ?? "~"}${a.activity}`.localeCompare(`${b.label ?? "~"}${b.activity}`),
    ),
    dayTotals,
    total: Object.values(dayTotals).reduce((a, b) => a + b, 0),
  };
}

export async function setCell(v: CellValues, userId: string) {
  await db.transaction(async (tx) => {
    // Two quick edits of one person's sheet must not both insert.
    await tx.execute(sql`select 1 from ${users} where ${users.id} = ${v.userId} for update`);
    const same = (col: SQL | typeof timeEntries.projectId, id: string | null) =>
      id
        ? eq(col as typeof timeEntries.projectId, id)
        : isNull(col as typeof timeEntries.projectId);
    const existing = await tx
      .select()
      .from(timeEntries)
      .where(
        and(
          isNull(timeEntries.deletedAt),
          eq(timeEntries.userId, v.userId),
          eq(timeEntries.date, v.date),
          eq(timeEntries.activity, v.activity),
          same(timeEntries.projectId, v.projectId),
          v.projectId ? undefined : same(timeEntries.contactId as never, v.contactId),
          v.projectId ? undefined : same(timeEntries.organisationId as never, v.organisationId),
        ),
      );
    if (existing.length > 1 || existing[0]?.startAt)
      throw new UserError("time.errors.severalEntries");
    const [before] = existing;
    if (before?.invoiceLineId) throw new UserError("time.errors.invoiced");
    if (!before) {
      if (!v.minutes) return;
      const rate = v.activity === "client_work" ? await projectRate(tx, v.projectId) : null;
      const [row] = await tx
        .insert(timeEntries)
        .values({
          userId: v.userId,
          date: v.date,
          durationMinutes: v.minutes,
          projectId: v.projectId,
          contactId: v.projectId ? null : v.contactId,
          organisationId: v.projectId ? null : v.organisationId,
          activity: v.activity,
          billable: rate !== null,
          rateCents: rate,
        })
        .returning();
      await recordAudit(
        { userId, action: "create", entityType: "time_entry", entityId: row.id, after: row },
        tx,
      );
      return;
    }
    if (before.durationMinutes === v.minutes) return;
    const [after] = await tx
      .update(timeEntries)
      .set(v.minutes ? { durationMinutes: v.minutes } : { deletedAt: new Date() })
      .where(eq(timeEntries.id, before.id))
      .returning();
    await recordAudit(
      {
        userId,
        action: v.minutes ? "update" : "delete",
        entityType: "time_entry",
        entityId: before.id,
        before,
        after: v.minutes ? after : null,
      },
      tx,
    );
  });
}

// --- Timer ------------------------------------------------------------------
export async function getTimer(userId: string) {
  const [row] = await db
    .select({ timer: runningTimers, projectName: projects.name, taskTitle: tasks.title })
    .from(runningTimers)
    .leftJoin(projects, eq(projects.id, runningTimers.projectId))
    .leftJoin(tasks, eq(tasks.id, runningTimers.taskId))
    .where(eq(runningTimers.userId, userId));
  return row ? { ...row.timer, projectName: row.projectName, taskTitle: row.taskTitle } : null;
}

/** Turns the running timer into an entry. Deleting the row first makes a double click harmless. */
async function stopIn(tx: Tx, userId: string): Promise<string | null> {
  const [timer] = await tx
    .delete(runningTimers)
    .where(eq(runningTimers.userId, userId))
    .returning();
  if (!timer) return null;
  const now = new Date();
  const minutes = Math.max(1, minutesBetween(timer.startedAt, now));
  if (minutes > DAY_MINUTES) throw new UserError("time.errors.tooLong");
  const [e] = await tx
    .insert(timeEntries)
    .values({
      userId,
      date: amsterdamParts(timer.startedAt).date,
      startAt: timer.startedAt,
      endAt: now,
      durationMinutes: minutes,
      projectId: timer.projectId,
      taskId: timer.taskId,
      activity: timer.activity,
      billable: timer.billable,
      rateCents: timer.billable ? await projectRate(tx, timer.projectId) : null,
      notes: timer.notes,
    })
    .returning();
  await recordAudit(
    { userId, action: "create", entityType: "time_entry", entityId: e.id, after: e },
    tx,
  );
  return e.id;
}
export const stopTimer = (userId: string) => db.transaction((tx) => stopIn(tx, userId));

/** Starting while another is running saves that one first. */
export async function startTimer(v: TimerValues, userId: string) {
  await db.transaction(async (tx) => {
    await stopIn(tx, userId);
    let projectId = v.projectId;
    if (v.taskId && !projectId) {
      const [task] = await tx
        .select({ projectId: tasks.projectId })
        .from(tasks)
        .where(eq(tasks.id, v.taskId));
      projectId = task?.projectId ?? null;
    }
    await tx
      .insert(runningTimers)
      .values({
        ...v,
        billable: isBillable(v.billable, await projectRate(tx, projectId)),
        projectId,
        userId,
        startedAt: new Date(),
      })
      .onConflictDoNothing();
  });
}
export async function setTimerStart(date: string, time: string, userId: string) {
  const startedAt = amsterdamToUtc(date, time);
  if (startedAt > new Date()) throw new UserError("time.errors.future", "time");
  const rows = await db
    .update(runningTimers)
    .set({ startedAt })
    .where(eq(runningTimers.userId, userId))
    .returning();
  if (!rows.length) throw new UserError("common.notFound");
}
export async function discardTimer(userId: string) {
  await db.delete(runningTimers).where(eq(runningTimers.userId, userId));
}

/** Open tasks for the timer's and entry's select: one person's, or everyone's. */
export const taskOptions = async (userId?: string) =>
  (
    await db
      .select({ id: tasks.id, title: tasks.title })
      .from(tasks)
      .where(
        and(
          isNull(tasks.deletedAt),
          ne(tasks.status, "done"),
          userId ? eq(tasks.assigneeId, userId) : undefined,
        ),
      )
      .orderBy(asc(tasks.title))
      .limit(200)
  ).map((t) => ({ value: t.id, label: t.title }));
