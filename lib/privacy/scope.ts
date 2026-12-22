import "server-only";
import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import {
  applicationDeadlines,
  applications,
  contacts,
  emailLog,
  files,
  projects,
  studentDocuments,
  tasks,
  timeEntries,
} from "@/db/schema";
import type { db, Tx } from "@/lib/db";

/** `inArray` that also takes an empty list. */
export const among = (col: Parameters<typeof inArray>[0], ids: string[]): SQL | undefined =>
  ids.length ? inArray(col, ids) : undefined;
const any = (...parts: (SQL | undefined)[]) => {
  const list = parts.filter(Boolean);
  return list.length ? or(...list) : undefined;
};
const idsOf = (rows: { id: string }[]) => rows.map((r) => r.id);

/**
 * Every record about one person. A project is theirs when no other student has
 * applications in it; in a shared one only their own part counts.
 */
export async function personScope(tx: Tx | typeof db, contactId: string) {
  const [contact] = await tx.select().from(contacts).where(eq(contacts.id, contactId));
  if (!contact) return null;
  const mine = await tx
    .select()
    .from(applications)
    .where(eq(applications.studentContactId, contactId));
  const projectRows = await tx
    .select()
    .from(projects)
    .where(
      any(
        eq(projects.customerContactId, contactId),
        among(
          projects.id,
          mine.map((a) => a.projectId),
        ),
      ),
    );
  const others = projectRows.length
    ? await tx
        .select({ projectId: applications.projectId, student: applications.studentContactId })
        .from(applications)
        .where(and(inArray(applications.projectId, idsOf(projectRows))))
    : [];
  const isShared = (id: string) =>
    others.some((o) => o.projectId === id && o.student !== contactId);
  const own = idsOf(projectRows).filter((id) => !isShared(id));
  const documents = await tx
    .select()
    .from(studentDocuments)
    .where(eq(studentDocuments.contactId, contactId));
  const taskRows = await tx
    .select()
    .from(tasks)
    .where(any(eq(tasks.contactId, contactId), among(tasks.projectId, own)));
  const deadlines = mine.length
    ? await tx
        .select()
        .from(applicationDeadlines)
        .where(inArray(applicationDeadlines.applicationId, idsOf(mine)))
    : [];
  const hours = await tx
    .select()
    .from(timeEntries)
    .where(
      any(
        eq(timeEntries.contactId, contactId),
        among(timeEntries.projectId, own),
        among(timeEntries.taskId, idsOf(taskRows)),
      ),
    );
  const attached = [contactId, ...own, ...idsOf(documents), ...idsOf(taskRows)];
  const fileRows = await tx
    .select()
    .from(files)
    .where(
      and(
        inArray(files.entityId, attached),
        // Receipts and invoices belong to the bookkeeping, not to the person's file.
        inArray(files.entityType, ["contact", "project", "contract", "student_document", "task"]),
      ),
    );
  return {
    contact,
    projects: projectRows,
    /** Projects that are only about this person. */
    own,
    applications: mine,
    deadlines,
    documents,
    tasks: taskRows,
    hours,
    /** Deleted ones too: they are still stored. */
    files: fileRows,
  };
}
/** Messages to the person, about their records, or to us and naming them. */
export async function emailsAbout(
  tx: Tx | typeof db,
  contact: { email: string | null; firstName: string },
  subjects: string[],
  names: (s: string) => boolean,
) {
  const rows = await tx
    .select()
    .from(emailLog)
    .where(
      any(
        among(emailLog.entityId, subjects),
        contact.email ? sql`lower(${emailLog.to}) = lower(${contact.email})` : undefined,
        // To one of us, about anything: only kept below if it names the person.
        sql`${emailLog.templateKey} like 'notification.%'`,
      ),
    );
  return rows.filter(
    (r) =>
      (r.entityId && subjects.includes(r.entityId)) ||
      r.to.toLowerCase() === contact.email?.toLowerCase() ||
      names(r.subject),
  );
}
export type PersonScope = NonNullable<Awaited<ReturnType<typeof personScope>>>;
export const notDeleted = <T extends { deletedAt: Date | null }>(rows: T[]) =>
  rows.filter((r) => !r.deletedAt);
export { idsOf };
