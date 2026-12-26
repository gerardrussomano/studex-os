import "server-only";
import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import {
  applicationDeadlines,
  applications,
  calls,
  contacts,
  emailLog,
  files,
  officeJobs,
  quotes,
  quoteSigners,
  withdrawals,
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
  // Contracts in their name, and those they signed as a guardian.
  const signed = await tx
    .select({ id: quoteSigners.quoteId })
    .from(quoteSigners)
    .where(eq(quoteSigners.contactId, contactId));
  const contracts = await tx
    .select()
    .from(quotes)
    .where(
      and(
        eq(quotes.flow, "contract"),
        any(eq(quotes.customerContactId, contactId), among(quotes.id, idsOf(signed))),
      ),
    );
  const contractFiles = contracts.length
    ? await tx
        .select()
        .from(files)
        .where(and(eq(files.entityType, "quote"), inArray(files.entityId, idsOf(contracts))))
    : [];
  const withdrawalRows = await tx
    .select()
    .from(withdrawals)
    .where(
      any(
        among(withdrawals.quoteId, idsOf(contracts)),
        contact.email ? sql`lower(${withdrawals.email}) = lower(${contact.email})` : undefined,
        sql`false`,
      ),
    );
  const callRows = await tx.select().from(calls).where(eq(calls.contactId, contactId));
  return {
    contact,
    projects: projectRows,
    /** Projects that are only about this person. */
    own,
    applications: mine,
    deadlines,
    documents,
    tasks: taskRows,
    calls: callRows,
    hours,
    /** Deleted ones too: they are still stored. */
    files: fileRows,
    contracts,
    contractFiles,
    withdrawals: withdrawalRows,
  };
}
/** Messages to the person, with a copy to them, or about their records. Not by name: others share it. */
export const emailsAbout = (
  tx: Tx | typeof db,
  contact: { email: string | null },
  subjects: string[],
) =>
  tx
    .select()
    .from(emailLog)
    .where(
      any(
        among(emailLog.entityId, subjects),
        contact.email
          ? sql`lower(${contact.email}) in (lower(${emailLog.to}), lower(${emailLog.cc}))`
          : undefined,
      ),
    );
/** What was asked of Claude in the office that ended in something saved about them. Not by name either. */
export const chatsAbout = async (tx: Tx | typeof db, subjects: string[]) =>
  (await tx.select().from(officeJobs)).filter((j) =>
    j.links.some((l) => subjects.some((id) => l.href.includes(id))),
  );
export type PersonScope = NonNullable<Awaited<ReturnType<typeof personScope>>>;
export const notDeleted = <T extends { deletedAt: Date | null }>(rows: T[]) =>
  rows.filter((r) => !r.deletedAt);
export { idsOf };
