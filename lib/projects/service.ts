import "server-only";
import { and, asc, count, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { db, type Tx } from "@/lib/db";
import {
  applicationDeadlines,
  applications,
  contacts,
  organisations,
  projectInstalments,
  projects,
  projectTemplateItems,
  projectTemplates,
  reminders,
  services,
  studentDocuments,
  taskAssignments,
  tasks,
  taskWatchers,
  tradeNames,
  users,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import type { BrandFilter } from "@/lib/brand-filter";
import { addDays, amsterdamToUtc } from "@/lib/dates";
import { env } from "@/lib/env";
import { UserError } from "@/lib/errors";
import { todayInAmsterdam } from "@/lib/format";
import { notify } from "@/lib/notifications/service";
import { cancelRemindersOf } from "@/lib/reminders/service";
import { DEFAULT_CHECKLIST } from "./constants";
import type { ApplicationValues, ProjectValues, TemplateValues } from "./schemas";

const PAGE_SIZE = 25;

export async function listProjects(f: {
  q?: string;
  status?: string;
  owner?: string;
  brand?: BrandFilter;
  page?: number;
  customerContactId?: string;
  customerOrganisationId?: string;
}) {
  const page = Math.max(1, f.page ?? 1);
  const pattern = `%${(f.q ?? "").trim().replace(/[\\%_]/g, "\\$&")}%`;
  const customer = sql<string>`coalesce(${organisations.name}, concat_ws(' ', ${contacts.firstName}, ${contacts.lastName}))`;
  const where = and(
    isNull(projects.deletedAt),
    f.q ? or(ilike(projects.name, pattern), ilike(customer, pattern)) : undefined,
    f.status ? eq(projects.status, f.status as "active") : undefined,
    f.owner ? eq(projects.ownerUserId, f.owner) : undefined,
    f.brand && f.brand !== "all" ? eq(tradeNames.brand, f.brand) : undefined,
    f.customerContactId ? eq(projects.customerContactId, f.customerContactId) : undefined,
    f.customerOrganisationId
      ? eq(projects.customerOrganisationId, f.customerOrganisationId)
      : undefined,
  );
  const base = db
    .select({
      id: projects.id,
      name: projects.name,
      status: projects.status,
      startDate: projects.startDate,
      ownerUserId: projects.ownerUserId,
      customer,
      tradeName: tradeNames.name,
      service: services.name,
      openTasks: sql<number>`(select count(*)::int from ${tasks} where ${tasks.projectId} = ${projects.id} and ${tasks.status} <> 'done' and ${tasks.deletedAt} is null)`,
    })
    .from(projects)
    .innerJoin(tradeNames, eq(tradeNames.id, projects.tradeNameId))
    .leftJoin(contacts, eq(contacts.id, projects.customerContactId))
    .leftJoin(organisations, eq(organisations.id, projects.customerOrganisationId))
    .leftJoin(services, eq(services.id, projects.serviceId))
    .where(where)
    .orderBy(asc(projects.status), desc(projects.createdAt))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);
  const [rows, [{ n }]] = await Promise.all([
    base,
    db
      .select({ n: count() })
      .from(projects)
      .innerJoin(tradeNames, eq(tradeNames.id, projects.tradeNameId))
      .leftJoin(contacts, eq(contacts.id, projects.customerContactId))
      .leftJoin(organisations, eq(organisations.id, projects.customerOrganisationId))
      .where(where),
  ]);
  return { rows, total: n, page, pages: Math.max(1, Math.ceil(n / PAGE_SIZE)) };
}

export async function getProject(id: string) {
  const [row] = await db
    .select({
      project: projects,
      tradeName: tradeNames,
      contact: contacts,
      organisation: organisations,
      service: services,
      template: projectTemplates,
    })
    .from(projects)
    .innerJoin(tradeNames, eq(tradeNames.id, projects.tradeNameId))
    .leftJoin(contacts, eq(contacts.id, projects.customerContactId))
    .leftJoin(organisations, eq(organisations.id, projects.customerOrganisationId))
    .leftJoin(services, eq(services.id, projects.serviceId))
    .leftJoin(projectTemplates, eq(projectTemplates.id, projects.templateId))
    .where(and(eq(projects.id, id), isNull(projects.deletedAt)));
  return row ?? null;
}
export const projectOptions = async () =>
  (
    await db
      .select({ id: projects.id, name: projects.name, status: projects.status })
      .from(projects)
      .where(isNull(projects.deletedAt))
      .orderBy(asc(projects.name))
  ).map((p) => ({ value: p.id, label: p.name }));

/** Tasks a template gave to someone other than who caused it; tell them after the commit. */
export interface Delegated {
  projectId: string;
  projectName: string;
  /** Recipient → titles. */
  tasks: Map<string, string[]>;
}
/** One message per person and project, not one per task. */
export async function notifyTemplateTasks(d: Delegated | null, actorId: string) {
  if (!d) return;
  const [actor] = await db.select().from(users).where(eq(users.id, actorId));
  for (const [userId, titles] of d.tasks)
    await notify({
      userId,
      type: "task.delegated",
      message: "tasks_delegated",
      values: {
        name: actor?.name ?? actor?.email ?? "",
        project: d.projectName,
        count: String(titles.length),
        titles: titles.slice(0, 5).join(" · "),
      },
      href: `/projects/${d.projectId}?tab=tasks`,
      actorId,
    });
}

/** The template asked for, or else the one linked to the service. */
async function templateFor(tx: Tx, v: { templateId?: string | null; serviceId?: string | null }) {
  if (v.templateId || !v.serviceId) return v.templateId ?? null;
  const [t] = await tx
    .select({ id: projectTemplates.id })
    .from(projectTemplates)
    .where(and(eq(projectTemplates.serviceId, v.serviceId), eq(projectTemplates.active, true)))
    .orderBy(asc(projectTemplates.createdAt))
    .limit(1);
  return t?.id ?? null;
}

/**
 * Creates a project, its document checklist (students) and its
 * template's tasks and reminders. `onDelegated` receives what to tell the
 * other person once the transaction has committed.
 */
export async function createProject(
  tx: Tx,
  v: Omit<Partial<typeof projects.$inferInsert>, "tradeNameId"> & {
    name: string;
    ownerUserId: string;
    tradeNameId?: string | null;
  },
  userId: string,
  onDelegated?: (d: Delegated | null) => void,
): Promise<string> {
  let tradeNameId = v.tradeNameId;
  if (!tradeNameId) {
    const [first] = await tx.select().from(tradeNames).orderBy(asc(tradeNames.sortOrder)).limit(1);
    tradeNameId = first?.id;
  }
  if (!tradeNameId) throw new UserError("projects.errors.noTradeName");
  const templateId = await templateFor(tx, v);
  const [p] = await tx
    .insert(projects)
    .values({
      ...v,
      tradeNameId,
      templateId,
      startDate: v.startDate ?? todayInAmsterdam(),
      createdBy: userId,
    })
    .returning();
  await recordAudit(
    { userId, action: "create", entityType: "project", entityId: p.id, after: p },
    tx,
  );
  if (p.customerContactId) {
    const now = new Date();
    const [c] = await tx
      .update(contacts)
      .set({
        customerSince: sql`coalesce(${contacts.customerSince}, ${now.toISOString()}::timestamptz)`,
      })
      .where(eq(contacts.id, p.customerContactId))
      .returning();
    const [brand] = await tx.select().from(tradeNames).where(eq(tradeNames.id, tradeNameId));
    if (c?.kind === "student" && brand.brand === "studex") {
      const have = await tx
        .select({ type: studentDocuments.type })
        .from(studentDocuments)
        .where(eq(studentDocuments.contactId, c.id));
      const missing = DEFAULT_CHECKLIST.filter((d) => !have.some((h) => h.type === d));
      if (missing.length)
        await tx
          .insert(studentDocuments)
          .values(missing.map((type) => ({ contactId: c.id, projectId: p.id, type })));
    }
  }
  const delegated = await applyTemplate(tx, p.id, userId, true);
  onDelegated?.(delegated);
  return p.id;
}

export async function saveProject(v: ProjectValues, userId: string) {
  const { id, customer, ...rest } = v;
  let delegated: Delegated | null = null;
  const projectId = await db.transaction(async (tx) => {
    if (!id)
      return createProject(tx, { ...rest, ...customer }, userId, (d) => {
        delegated = d;
      });
    const [before] = await tx.select().from(projects).where(eq(projects.id, id)).for("update");
    if (!before || before.deletedAt) throw new UserError("common.notFound");
    const templateId = await templateFor(tx, rest);
    const [after] = await tx
      .update(projects)
      .set({ ...rest, ...customer, templateId })
      .where(eq(projects.id, id))
      .returning();
    await recordAudit(
      { userId, action: "update", entityType: "project", entityId: id, before, after },
      tx,
    );
    delegated = await applyTemplate(tx, id, userId, templateId !== before.templateId);
    return id;
  });
  await notifyTemplateTasks(delegated, userId);
  return projectId;
}
export async function saveProjectNotes(id: string, notes: string | null) {
  await db.update(projects).set({ notes }).where(eq(projects.id, id));
}
export async function deleteProject(id: string, userId: string) {
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(projects).where(eq(projects.id, id)).for("update");
    if (!before || before.deletedAt) throw new UserError("common.notFound");
    const now = new Date();
    await tx.update(projects).set({ deletedAt: now }).where(eq(projects.id, id));
    // Its open tasks and applications go with it, so they leave the lists and the calendar.
    await tx
      .update(tasks)
      .set({ deletedAt: now })
      .where(and(eq(tasks.projectId, id), isNull(tasks.deletedAt), sql`${tasks.status} <> 'done'`));
    await tx
      .update(applications)
      .set({ deletedAt: now })
      .where(and(eq(applications.projectId, id), isNull(applications.deletedAt)));
    await cancelRemindersOf(tx, "project", id);
    await recordAudit(
      { userId, action: "delete", entityType: "project", entityId: id, before },
      tx,
    );
  });
}

// --- Templates --------------------------------------------------------------
export const listTemplates = () =>
  db
    .select({
      template: projectTemplates,
      tradeName: tradeNames.name,
      service: services.name,
      items: sql<number>`(select count(*)::int from ${projectTemplateItems} where ${projectTemplateItems.templateId} = ${projectTemplates.id})`,
    })
    .from(projectTemplates)
    .innerJoin(tradeNames, eq(tradeNames.id, projectTemplates.tradeNameId))
    .leftJoin(services, eq(services.id, projectTemplates.serviceId))
    .orderBy(asc(projectTemplates.name));
export async function getTemplate(id: string) {
  const [t] = await db.select().from(projectTemplates).where(eq(projectTemplates.id, id));
  if (!t) return null;
  const items = await db
    .select()
    .from(projectTemplateItems)
    .where(eq(projectTemplateItems.templateId, id))
    .orderBy(asc(projectTemplateItems.sortOrder));
  return { ...t, items };
}
export async function saveTemplate(v: TemplateValues, userId: string) {
  const { id, items, ...values } = v;
  return db.transaction(async (tx) => {
    const [t] = id
      ? await tx.update(projectTemplates).set(values).where(eq(projectTemplates.id, id)).returning()
      : await tx.insert(projectTemplates).values(values).returning();
    if (!t) throw new UserError("common.notFound");
    // Steps keep their id: the tasks they generated in each project are tied to it.
    const old = await tx
      .select({ id: projectTemplateItems.id })
      .from(projectTemplateItems)
      .where(eq(projectTemplateItems.templateId, t.id));
    const gone = old.map((o) => o.id).filter((o) => !items.some((i) => i.id === o));
    if (gone.length) {
      // Tasks already generated keep living on their own; only the link to the old item goes.
      await tx
        .update(tasks)
        .set({ templateItemId: null })
        .where(inArray(tasks.templateItemId, gone));
      await tx.delete(projectTemplateItems).where(inArray(projectTemplateItems.id, gone));
    }
    for (const [sortOrder, { id: itemId, ...i }] of items.entries())
      if (itemId && old.some((o) => o.id === itemId))
        await tx
          .update(projectTemplateItems)
          .set({ ...i, sortOrder })
          .where(eq(projectTemplateItems.id, itemId));
      else await tx.insert(projectTemplateItems).values({ ...i, templateId: t.id, sortOrder });
    await recordAudit(
      {
        userId,
        action: id ? "update" : "create",
        entityType: "project_template",
        entityId: t.id,
        after: { ...t, items },
      },
      tx,
    );
    return t.id;
  });
}

/** The dates a template can count from. A date not known yet is null. */
async function anchors(tx: Tx, p: typeof projects.$inferSelect) {
  const [first] = await tx
    .select({ d: sql<string | null>`min(${applicationDeadlines.dueDate})::text` })
    .from(applicationDeadlines)
    .innerJoin(applications, eq(applications.id, applicationDeadlines.applicationId))
    .where(
      and(
        eq(applications.projectId, p.id),
        isNull(applications.deletedAt),
        isNull(applicationDeadlines.doneAt),
      ),
    );
  const [intake] = await tx
    .select({ i: sql<string | null>`min(${applications.intake})` })
    .from(applications)
    .where(
      and(
        eq(applications.projectId, p.id),
        isNull(applications.deletedAt),
        sql`${applications.intake} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`,
      ),
    );
  let target = intake?.i ? `${intake.i}-01` : null;
  if (!target && p.customerContactId) {
    const [c] = await tx.select().from(contacts).where(eq(contacts.id, p.customerContactId));
    if (c?.targetStartYear) target = `${c.targetStartYear}-09-01`;
  }
  return { project_start: p.startDate, target_intake: target, first_deadline: first?.d ?? null };
}

/**
 * Generates the template's tasks and reminders with relative dates. A project
 * gets its tasks once, when the template is chosen (`create`): later changes to
 * the template only reach new projects. Running it again fills in dates that
 * were not known yet, such as the first deadline.
 */
async function applyTemplate(
  tx: Tx,
  projectId: string,
  userId: string,
  create: boolean,
): Promise<Delegated | null> {
  const [p] = await tx.select().from(projects).where(eq(projects.id, projectId));
  if (!p?.templateId || p.status === "completed" || p.status === "cancelled") return null;
  const items = await tx
    .select()
    .from(projectTemplateItems)
    .where(eq(projectTemplateItems.templateId, p.templateId))
    .orderBy(asc(projectTemplateItems.sortOrder));
  if (!items.length) return null;
  const delegated: Delegated = { projectId, projectName: p.name, tasks: new Map() };
  const dates = await anchors(tx, p);
  const allowed = env().ALLOWED_EMAILS;
  const team = (await tx.select().from(users)).filter((u) => allowed.includes(u.email));
  const other = team.find((u) => u.id !== p.ownerUserId)?.id ?? p.ownerUserId;
  for (const [index, item] of items.entries()) {
    const anchor = dates[item.anchor];
    const due = anchor ? addDays(anchor, item.offsetDays) : null;
    const people =
      item.assignTo === "both"
        ? [...new Set([p.ownerUserId, other])]
        : [item.assignTo === "other" ? other : p.ownerUserId];
    if (item.type === "reminder") {
      if (!due) continue;
      const remindAt = amsterdamToUtc(due, "08:00");
      const sourceKey = `tpl:${p.id}:${item.id}:reminder`;
      if (!create && item.anchor === "project_start") {
        await tx
          .update(reminders)
          .set({ remindAt })
          .where(and(eq(reminders.sourceKey, sourceKey), eq(reminders.status, "pending")));
        continue;
      }
      await tx
        .insert(reminders)
        .values({
          title: `${p.name}: ${item.title}`,
          notes: item.description,
          remindAt,
          userId: item.assignTo === "both" ? null : people[0],
          entityType: "project",
          entityId: p.id,
          href: `/projects/${p.id}`,
          sourceKey,
          createdBy: userId,
        })
        .onConflictDoUpdate({
          target: reminders.sourceKey,
          set: { remindAt },
          setWhere: eq(reminders.status, "pending"),
        });
      continue;
    }
    for (const [n, assigneeId] of people.entries()) {
      const [created] = !create
        ? []
        : await tx
            .insert(tasks)
            .values({
              title: item.title,
              description: item.description ? `<p>${escapeText(item.description)}</p>` : null,
              projectId: p.id,
              contactId: p.customerContactId,
              organisationId: p.customerOrganisationId,
              assigneeId,
              creatorId: userId,
              dueAt: due ? amsterdamToUtc(due, "12:00") : null,
              priority: item.priority,
              templateItemId: item.id,
              sourceKey: `tpl:${p.id}:${item.id}:${n}`,
              sortOrder: index,
            })
            .onConflictDoNothing({ target: tasks.sourceKey })
            .returning({ id: tasks.id });
      if (created) {
        await tx
          .insert(taskAssignments)
          .values({ taskId: created.id, toUserId: assigneeId, changedBy: userId });
        await tx.insert(taskWatchers).values({ taskId: created.id, userId }).onConflictDoNothing();
        if (assigneeId !== userId)
          delegated.tasks.set(assigneeId, [...(delegated.tasks.get(assigneeId) ?? []), item.title]);
      } else if (due)
        await tx
          .update(tasks)
          .set({ dueAt: amsterdamToUtc(due, "12:00") })
          .where(
            and(
              eq(tasks.sourceKey, `tpl:${p.id}:${item.id}:${n}`),
              isNull(tasks.dueAt),
              sql`${tasks.status} <> 'done'`,
            ),
          );
    }
  }
  return delegated;
}
const escapeText = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// --- Applications -----------------------------------------------------------
export async function listApplications(projectId: string) {
  const apps = await db
    .select()
    .from(applications)
    .where(and(eq(applications.projectId, projectId), isNull(applications.deletedAt)))
    .orderBy(asc(applications.createdAt));
  const deadlines = apps.length
    ? await db
        .select()
        .from(applicationDeadlines)
        .where(
          inArray(
            applicationDeadlines.applicationId,
            apps.map((a) => a.id),
          ),
        )
        .orderBy(asc(applicationDeadlines.dueDate))
    : [];
  return apps.map((a) => ({ ...a, deadlines: deadlines.filter((d) => d.applicationId === a.id) }));
}
export async function projectOfApplication(id: string) {
  const [a] = await db
    .select({ projectId: applications.projectId })
    .from(applications)
    .where(and(eq(applications.id, id), isNull(applications.deletedAt)));
  return a?.projectId ?? null;
}
export async function saveApplication(v: ApplicationValues, userId: string) {
  const { id, projectId, deadlines, ...rest } = v;
  // The date field is hidden without numerus fixus but still sends what it held.
  const values = { ...rest, selectionDate: rest.numerusFixus ? rest.selectionDate : null };
  await db.transaction(async (tx) => {
    const [p] = await tx.select().from(projects).where(eq(projects.id, projectId));
    if (!p || p.deletedAt) throw new UserError("common.notFound");
    if (!p.customerContactId) throw new UserError("projects.errors.noStudent");
    const [before] = id ? await tx.select().from(applications).where(eq(applications.id, id)) : [];
    if (id && (!before || before.projectId !== projectId)) throw new UserError("common.notFound");
    const [app] = before
      ? await tx.update(applications).set(values).where(eq(applications.id, before.id)).returning()
      : await tx
          .insert(applications)
          .values({ ...values, projectId, studentContactId: p.customerContactId })
          .returning();
    // Keep ids of deadlines that stay, so "done" marks and reminders survive an edit.
    const existing = await tx
      .select()
      .from(applicationDeadlines)
      .where(eq(applicationDeadlines.applicationId, app.id));
    const keep = new Set(deadlines.map((d) => d.id).filter(Boolean));
    const gone = existing.filter((e) => !keep.has(e.id)).map((e) => e.id);
    if (gone.length)
      await tx.delete(applicationDeadlines).where(inArray(applicationDeadlines.id, gone));
    for (const { id: deadlineId, label, ...d } of deadlines) {
      const row = { ...d, label: label ?? "" };
      if (deadlineId && existing.some((e) => e.id === deadlineId))
        await tx
          .update(applicationDeadlines)
          .set(row)
          .where(eq(applicationDeadlines.id, deadlineId));
      else await tx.insert(applicationDeadlines).values({ ...row, applicationId: app.id });
    }
    await recordAudit(
      {
        userId,
        action: before ? "update" : "create",
        entityType: "application",
        entityId: app.id,
        before,
        after: { ...app, deadlines },
      },
      tx,
    );
    await applyTemplate(tx, projectId, userId, false);
  });
}
export async function setApplicationStatus(
  id: string,
  status: ApplicationValues["status"],
  userId: string,
) {
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(applications).where(eq(applications.id, id));
    if (!before || before.deletedAt) throw new UserError("common.notFound");
    const [after] = await tx
      .update(applications)
      .set({ status })
      .where(eq(applications.id, id))
      .returning();
    await recordAudit(
      { userId, action: "update", entityType: "application", entityId: id, before, after },
      tx,
    );
  });
}
export async function deleteApplication(id: string, userId: string) {
  await db.transaction(async (tx) => {
    const [before] = await tx
      .update(applications)
      .set({ deletedAt: new Date() })
      .where(and(eq(applications.id, id), isNull(applications.deletedAt)))
      .returning();
    if (!before) throw new UserError("common.notFound");
    await cancelRemindersOf(tx, "application", id);
    await recordAudit(
      { userId, action: "delete", entityType: "application", entityId: id, before },
      tx,
    );
  });
}
export async function toggleDeadline(id: string, done: boolean) {
  await db
    .update(applicationDeadlines)
    .set({ doneAt: done ? new Date() : null })
    .where(eq(applicationDeadlines.id, id));
}

// --- Document checklist -----------------------------------------------------
export const listStudentDocuments = (contactId: string) =>
  db
    .select()
    .from(studentDocuments)
    .where(eq(studentDocuments.contactId, contactId))
    .orderBy(asc(studentDocuments.createdAt), asc(studentDocuments.type));
export async function saveStudentDocument(
  v: { id: string | null } & Pick<
    typeof studentDocuments.$inferInsert,
    "contactId" | "projectId" | "type" | "label" | "status" | "expiresOn" | "notes"
  >,
) {
  const { id, contactId, projectId, ...values } = v;
  if (id) await db.update(studentDocuments).set(values).where(eq(studentDocuments.id, id));
  else await db.insert(studentDocuments).values({ ...values, contactId, projectId });
}
export async function setDocumentStatus(id: string, status: "missing" | "received" | "approved") {
  await db.update(studentDocuments).set({ status }).where(eq(studentDocuments.id, id));
}

// --- Instalment plan --------------------------------------------------------
export const listInstalments = (projectId: string) =>
  db
    .select()
    .from(projectInstalments)
    .where(eq(projectInstalments.projectId, projectId))
    .orderBy(asc(projectInstalments.sortOrder));
export async function saveInstalments(
  projectId: string,
  rows: {
    id: string | null;
    label: string;
    percent: number | null;
    amountCents: number | null;
    trigger: "start" | "admission" | "date" | "manual";
    dueDate: string | null;
  }[],
  userId: string,
) {
  await db.transaction(async (tx) => {
    const existing = await tx
      .select()
      .from(projectInstalments)
      .where(eq(projectInstalments.projectId, projectId))
      .for("update");
    const invoiced = existing.filter((e) => e.invoiceId);
    // An invoiced instalment is history: it can't be removed or changed here.
    for (const i of invoiced)
      if (!rows.some((r) => r.id === i.id))
        throw new UserError("projects.errors.instalmentInvoiced");
    const open = existing.filter((e) => !e.invoiceId).map((e) => e.id);
    if (open.length)
      await tx.delete(projectInstalments).where(inArray(projectInstalments.id, open));
    for (const [sortOrder, { id, percent, ...r }] of rows.entries()) {
      if (id && invoiced.some((i) => i.id === id)) {
        await tx.update(projectInstalments).set({ sortOrder }).where(eq(projectInstalments.id, id));
        continue;
      }
      await tx.insert(projectInstalments).values({
        ...r,
        projectId,
        percentBp: percent === null ? null : Math.round(percent * 100),
        sortOrder,
      });
    }
    await recordAudit(
      {
        userId,
        action: "update",
        entityType: "project_instalments",
        entityId: projectId,
        before: { rows: existing },
        after: { rows },
      },
      tx,
    );
  });
}
