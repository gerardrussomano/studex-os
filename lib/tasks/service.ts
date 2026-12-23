import "server-only";
import { alias } from "drizzle-orm/pg-core";
import {
  and,
  asc,
  desc,
  eq,
  exists,
  gte,
  ilike,
  inArray,
  isNull,
  lt,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { db, type Tx } from "@/lib/db";
import {
  contacts,
  labels,
  organisations,
  projects,
  taskAssignments,
  taskChecklistItems,
  taskComments,
  taskLabels,
  tasks,
  taskWatchers,
  tradeNames,
  users,
} from "@/db/schema";
import type { BrandFilter } from "@/lib/brand-filter";
import { addDays, amsterdamParts, amsterdamToUtc } from "@/lib/dates";
import { UserError } from "@/lib/errors";
import { todayInAmsterdam } from "@/lib/format";
import { cancelRemindersOf } from "@/lib/reminders/service";
import { notify } from "@/lib/notifications/service";
import { sanitizeRichText } from "@/lib/rich-text";
import type { TaskStatus } from "./constants";
import { nextOccurrence, recurrenceOf, recurrenceRule } from "./recurrence";
import type { TaskValues } from "./schemas";

export type TaskScope = "mine" | "delegated" | "other" | "all";
export interface TaskFilters {
  scope: TaskScope;
  userId: string;
  q?: string;
  label?: string;
  brand?: BrandFilter;
  projectId?: string;
  /** open = not done; done = only done; recent = open plus those finished since `doneSince`. */
  state?: "open" | "done" | "recent" | "all";
  doneSince?: string;
  from?: string;
  to?: string;
  limit?: number;
}
const other = alias(users, "assignee");

export async function listTasks(f: TaskFilters) {
  const rows = await db
    .select({
      task: tasks,
      projectName: projects.name,
      contactFirst: contacts.firstName,
      contactLast: contacts.lastName,
      organisationName: organisations.name,
      assigneeInitials: other.initials,
      assigneeName: other.name,
      checklistTotal: sql<number>`(select count(*)::int from ${taskChecklistItems} where ${taskChecklistItems.taskId} = ${tasks.id})`,
      checklistDone: sql<number>`(select count(*)::int from ${taskChecklistItems} where ${taskChecklistItems.taskId} = ${tasks.id} and ${taskChecklistItems.done})`,
    })
    .from(tasks)
    .innerJoin(other, eq(other.id, tasks.assigneeId))
    .leftJoin(projects, eq(projects.id, tasks.projectId))
    .leftJoin(tradeNames, eq(tradeNames.id, projects.tradeNameId))
    .leftJoin(contacts, eq(contacts.id, tasks.contactId))
    .leftJoin(organisations, eq(organisations.id, tasks.organisationId))
    .where(
      and(
        isNull(tasks.deletedAt),
        f.scope === "mine" ? eq(tasks.assigneeId, f.userId) : undefined,
        f.scope === "delegated"
          ? and(eq(tasks.creatorId, f.userId), ne(tasks.assigneeId, f.userId))
          : undefined,
        f.scope === "other" ? ne(tasks.assigneeId, f.userId) : undefined,
        f.state === "open" ? ne(tasks.status, "done") : undefined,
        f.state === "done" ? eq(tasks.status, "done") : undefined,
        f.state === "recent"
          ? or(
              ne(tasks.status, "done"),
              f.doneSince ? gte(tasks.completedAt, amsterdamToUtc(f.doneSince)) : undefined,
            )
          : undefined,
        f.projectId ? eq(tasks.projectId, f.projectId) : undefined,
        f.q ? ilike(tasks.title, `%${f.q.trim().replace(/[\\%_]/g, "\\$&")}%`) : undefined,
        f.brand && f.brand !== "all"
          ? or(isNull(tasks.projectId), eq(tradeNames.brand, f.brand))
          : undefined,
        f.label
          ? exists(
              db
                .select({ x: sql`1` })
                .from(taskLabels)
                .innerJoin(labels, eq(labels.id, taskLabels.labelId))
                .where(and(eq(taskLabels.taskId, tasks.id), eq(labels.name, f.label))),
            )
          : undefined,
        f.from ? gte(tasks.dueAt, amsterdamToUtc(f.from)) : undefined,
        f.to ? lt(tasks.dueAt, amsterdamToUtc(addDays(f.to, 1))) : undefined,
      ),
    )
    .orderBy(
      f.state === "done" ? desc(tasks.completedAt) : sql`${tasks.dueAt} asc nulls last`,
      sql`array_position(array['urgent','high','normal','low'], ${tasks.priority}::text)`,
      asc(tasks.sortOrder),
      asc(tasks.createdAt),
    )
    .limit(f.limit ?? 300);
  return rows.map(({ task, ...r }) => ({
    ...task,
    ...r,
    dueDate: task.dueAt ? amsterdamParts(task.dueAt).date : null,
    dueTime: task.dueAt && !task.dueAllDay ? amsterdamParts(task.dueAt).time : null,
    customer:
      r.organisationName ?? ([r.contactFirst, r.contactLast].filter(Boolean).join(" ") || null),
  }));
}
export type TaskRow = Awaited<ReturnType<typeof listTasks>>[number];

export const allLabels = () => db.select().from(labels).orderBy(asc(labels.name));

export async function getTask(id: string) {
  const [t] = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, id), isNull(tasks.deletedAt)));
  if (!t) return null;
  const [checklist, comments, assignments, labelRows, related] = await Promise.all([
    db
      .select()
      .from(taskChecklistItems)
      .where(eq(taskChecklistItems.taskId, id))
      .orderBy(asc(taskChecklistItems.sortOrder)),
    db
      .select()
      .from(taskComments)
      .where(and(eq(taskComments.taskId, id), isNull(taskComments.deletedAt)))
      .orderBy(asc(taskComments.createdAt)),
    db
      .select()
      .from(taskAssignments)
      .where(eq(taskAssignments.taskId, id))
      .orderBy(desc(taskAssignments.changedAt)),
    db
      .select({ name: labels.name })
      .from(taskLabels)
      .innerJoin(labels, eq(labels.id, taskLabels.labelId))
      .where(eq(taskLabels.taskId, id))
      .orderBy(asc(labels.name)),
    db
      .select({
        projectName: projects.name,
        firstName: contacts.firstName,
        lastName: contacts.lastName,
        organisationName: organisations.name,
      })
      .from(tasks)
      .leftJoin(projects, eq(projects.id, tasks.projectId))
      .leftJoin(contacts, eq(contacts.id, tasks.contactId))
      .leftJoin(organisations, eq(organisations.id, tasks.organisationId))
      .where(eq(tasks.id, id)),
  ]);
  return {
    ...t,
    dueDate: t.dueAt ? amsterdamParts(t.dueAt).date : null,
    dueTime: t.dueAt && !t.dueAllDay ? amsterdamParts(t.dueAt).time : null,
    checklist,
    comments,
    assignments,
    labels: labelRows.map((l) => l.name),
    related: related[0],
  };
}

async function setLabels(tx: Tx, taskId: string, names: string[]) {
  await tx.delete(taskLabels).where(eq(taskLabels.taskId, taskId));
  if (!names.length) return;
  await tx
    .insert(labels)
    .values(names.map((name) => ({ name })))
    .onConflictDoNothing();
  const rows = await tx.select().from(labels).where(inArray(labels.name, names));
  await tx.insert(taskLabels).values(rows.map((l) => ({ taskId, labelId: l.id })));
}

/** Runs after the transaction that delegated a task has committed. */
async function notifyDelegated(
  task: { id: string; title: string },
  toUserId: string,
  actorId: string,
) {
  if (toUserId === actorId) return;
  await notify({
    userId: toUserId,
    type: "task.delegated",
    values: { title: task.title, name: await userName(actorId) },
    href: `/tasks/${task.id}`,
    actorId,
  });
}
async function userName(id: string) {
  const [u] = await db.select().from(users).where(eq(users.id, id));
  return u?.name ?? u?.email ?? "";
}

/**
 * `only`: the fields that were really changed. The others keep what they hold
 * at that moment, so two changes at once don't undo each other.
 */
export async function saveTask(
  v: TaskValues,
  userId: string,
  only?: readonly (keyof TaskValues)[],
): Promise<string> {
  const { id, dueDate, dueTime, recurrence, labels: labelNames, status, description, ...rest } = v;
  const values = {
    ...rest,
    description: sanitizeRichText(description),
    dueAt: dueDate ? amsterdamToUtc(dueDate, dueTime ?? "12:00") : null,
    dueAllDay: !dueTime,
    recurrenceRule: recurrence && dueDate ? recurrenceRule(recurrence, dueDate) : null,
  };
  const { task, delegated } = await db.transaction(async (tx) => {
    if (!id) {
      const [task] = await tx
        .insert(tasks)
        .values({ ...values, status: status === "done" ? "todo" : status, creatorId: userId })
        .returning();
      await tx
        .insert(taskAssignments)
        .values({ taskId: task.id, toUserId: task.assigneeId, changedBy: userId });
      await tx.insert(taskWatchers).values({ taskId: task.id, userId });
      await setLabels(tx, task.id, labelNames);
      return { task, delegated: true };
    }
    const [before] = await tx.select().from(tasks).where(eq(tasks.id, id)).for("update");
    if (!before || before.deletedAt) throw new UserError("common.notFound");
    // Rebuilding the rule takes the day from the due date, which for the 31st is the 28th in
    // February: keep the rule unless the repetition or the date was really changed.
    const sameRepetition =
      recurrenceOf(before.recurrenceRule) === (recurrence || null) &&
      (before.dueAt ? amsterdamParts(before.dueAt).date : null) === dueDate;
    const full = sameRepetition ? { ...values, recurrenceRule: before.recurrenceRule } : values;
    const { dueAt, dueAllDay, recurrenceRule: rule, ...plain } = full;
    const changes = only && {
      ...Object.fromEntries(
        Object.entries(plain).filter(([k]) => only.includes(k as keyof TaskValues)),
      ),
      ...(only.includes("dueDate") || only.includes("dueTime")
        ? { dueAt, dueAllDay, recurrenceRule: rule }
        : {}),
    };
    const [task] = await tx
      .update(tasks)
      .set(changes ? { ...changes, updatedAt: new Date() } : full)
      .where(eq(tasks.id, id))
      .returning();
    const changed = before.assigneeId !== task.assigneeId;
    if (changed)
      await tx.insert(taskAssignments).values({
        taskId: id,
        fromUserId: before.assigneeId,
        toUserId: task.assigneeId,
        changedBy: userId,
      });
    if (!only || only.includes("labels")) await setLabels(tx, id, labelNames);
    return { task, delegated: changed };
  });
  if (delegated) await notifyDelegated(task, task.assigneeId, userId);
  if (id && status && (!only || only.includes("status"))) await setTaskStatus(id, status, userId);
  else if (!id && status === "done") await setTaskStatus(task.id, "done", userId);
  return task.id;
}

export async function reassignTask(id: string, assigneeId: string, userId: string) {
  const task = await db.transaction(async (tx) => {
    const [before] = await tx.select().from(tasks).where(eq(tasks.id, id)).for("update");
    if (!before || before.deletedAt) throw new UserError("common.notFound");
    if (before.assigneeId === assigneeId) return null;
    await tx.update(tasks).set({ assigneeId }).where(eq(tasks.id, id));
    await tx.insert(taskAssignments).values({
      taskId: id,
      fromUserId: before.assigneeId,
      toUserId: assigneeId,
      changedBy: userId,
    });
    // Whoever hands a task over follows it.
    await tx.insert(taskWatchers).values({ taskId: id, userId }).onConflictDoNothing();
    return before;
  });
  if (task) await notifyDelegated(task, assigneeId, userId);
}

async function notifyWatchers(
  task: { id: string; title: string; assigneeId: string },
  type: "task.commented" | "task.completed",
  actorId: string,
  extra: Record<string, string> = {},
) {
  const watchers = await db.select().from(taskWatchers).where(eq(taskWatchers.taskId, task.id));
  const people = new Set(watchers.map((w) => w.userId));
  if (type === "task.commented") people.add(task.assigneeId);
  people.delete(actorId);
  const name = await userName(actorId);
  for (const userId of people)
    await notify({
      userId,
      type,
      values: { title: task.title, name, ...extra },
      href: `/tasks/${task.id}`,
      actorId,
    });
}

/** Completing a recurring task creates its next occurrence, once. */
export async function setTaskStatus(id: string, status: TaskStatus, userId: string) {
  const completed = await db.transaction(async (tx) => {
    const [t] = await tx.select().from(tasks).where(eq(tasks.id, id)).for("update");
    if (!t || t.deletedAt) throw new UserError("common.notFound");
    if (t.status === status) return null;
    const done = status === "done";
    await tx
      .update(tasks)
      .set({
        status,
        completedAt: done ? new Date() : null,
        completedBy: done ? userId : null,
        // The rule moves on to the next occurrence, so reopening and closing again never duplicates it.
        ...(done && t.recurrenceRule ? { recurrenceRule: null } : {}),
      })
      .where(eq(tasks.id, id));
    if (!done) return null;
    if (t.recurrenceRule && t.dueAt) {
      const { date, time } = amsterdamParts(t.dueAt);
      const next = nextOccurrence(t.recurrenceRule, date, todayInAmsterdam());
      const [copy] = await tx
        .insert(tasks)
        .values({
          title: t.title,
          description: t.description,
          projectId: t.projectId,
          contactId: t.contactId,
          organisationId: t.organisationId,
          assigneeId: t.assigneeId,
          creatorId: t.creatorId,
          dueAt: amsterdamToUtc(next, time),
          dueAllDay: t.dueAllDay,
          priority: t.priority,
          recurrenceRule: t.recurrenceRule,
          recurrenceParentId: t.recurrenceParentId ?? t.id,
        })
        .returning();
      const [items, tagged, watchers] = await Promise.all([
        tx.select().from(taskChecklistItems).where(eq(taskChecklistItems.taskId, id)),
        tx.select().from(taskLabels).where(eq(taskLabels.taskId, id)),
        tx.select().from(taskWatchers).where(eq(taskWatchers.taskId, id)),
      ]);
      if (items.length)
        await tx
          .insert(taskChecklistItems)
          .values(items.map((i) => ({ taskId: copy.id, text: i.text, sortOrder: i.sortOrder })));
      if (tagged.length)
        await tx
          .insert(taskLabels)
          .values(tagged.map((l) => ({ taskId: copy.id, labelId: l.labelId })));
      if (watchers.length)
        await tx
          .insert(taskWatchers)
          .values(watchers.map((w) => ({ taskId: copy.id, userId: w.userId })));
      await tx
        .insert(taskAssignments)
        .values({ taskId: copy.id, toUserId: t.assigneeId, changedBy: userId });
    }
    return t;
  });
  if (completed) await notifyWatchers(completed, "task.completed", userId);
}

export async function deleteTask(id: string) {
  await db.transaction(async (tx) => {
    const [t] = await tx
      .update(tasks)
      .set({ deletedAt: new Date() })
      .where(and(eq(tasks.id, id), isNull(tasks.deletedAt)))
      .returning({ id: tasks.id });
    if (!t) throw new UserError("common.notFound");
    await cancelRemindersOf(tx, "task", id);
  });
}
export async function addComment(taskId: string, body: string, userId: string) {
  const t = await getTask(taskId);
  if (!t) throw new UserError("common.notFound");
  await db.insert(taskComments).values({ taskId, authorId: userId, body });
  await db.insert(taskWatchers).values({ taskId, userId }).onConflictDoNothing();
  await notifyWatchers(t, "task.commented", userId, { comment: body.slice(0, 300) });
}
export async function deleteComment(id: string, userId: string) {
  await db
    .update(taskComments)
    .set({ deletedAt: new Date() })
    .where(and(eq(taskComments.id, id), eq(taskComments.authorId, userId)));
}
export async function addChecklistItem(taskId: string, text: string) {
  await db.insert(taskChecklistItems).values({
    taskId,
    text,
    sortOrder: sql`(select coalesce(max(sort_order), 0) + 1 from task_checklist_items where task_id = ${taskId})`,
  });
}
export const setChecklistItem = (id: string, done: boolean) =>
  db.update(taskChecklistItems).set({ done }).where(eq(taskChecklistItems.id, id));
export const removeChecklistItem = (id: string) =>
  db.delete(taskChecklistItems).where(eq(taskChecklistItems.id, id));
