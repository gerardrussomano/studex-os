import "server-only";
import { and, count, eq, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import {
  activities,
  applicationDeadlines,
  applications,
  auditLog,
  calls,
  contacts,
  contactTags,
  emailLog,
  expenses,
  files,
  fileTags,
  fileVersions,
  folders,
  generatedDocuments,
  guideRequests,
  invoiceLines,
  invoices,
  languageCertificates,
  leadStageHistory,
  mileageEntries,
  notifications,
  officeJobs,
  projects,
  quoteLines,
  quoteLinks,
  quotes,
  quoteSigners,
  recurringInvoices,
  reminders,
  studentDocuments,
  taskChecklistItems,
  taskComments,
  tasks,
  timeEntries,
  users,
  withdrawals,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { assertNoCalls } from "@/lib/calls/to-come";
import { fullName } from "@/lib/crm/name";
import { db, type Tx } from "@/lib/db";
import { PAGE_SIZE, pageOf } from "@/lib/documents/service";
import { UserError } from "@/lib/errors";
import { storage } from "@/lib/files/storage";
import { balancesOf } from "@/lib/invoices/balances";
import { among, chatsAbout, emailsAbout, idsOf, personScope, type PersonScope } from "./scope";
import { scrubber } from "./scrub";

/** What still has to be finished before the person's data can go. */
async function blockers(tx: Tx, scope: PersonScope) {
  const { contact, projects: theirs } = scope;
  const id = contact.id;
  if (theirs.some((p) => !p.deletedAt && ["active", "on_hold"].includes(p.status)))
    throw new UserError("crm.errors.hasProjects");
  const [pays] = await tx
    .select({ n: count() })
    .from(contacts)
    .where(
      and(
        eq(contacts.payerContactId, id),
        isNull(contacts.deletedAt),
        isNull(contacts.anonymisedAt),
      ),
    );
  if (pays.n) throw new UserError("crm.errors.isPayer");
  const docs = await tx
    .select()
    .from(invoices)
    .where(and(eq(invoices.customerContactId, id), isNull(invoices.deletedAt)));
  const [open] = await tx
    .select({ n: count() })
    .from(quotes)
    .where(
      and(
        or(eq(quotes.customerContactId, id), among(quotes.id, idsOf(scope.contracts))),
        inArray(quotes.status, ["draft", "sent", "viewed", "partially_signed"]),
        isNull(quotes.deletedAt),
      ),
    );
  if (open.n || docs.some((d) => d.status === "draft"))
    throw new UserError("privacy.errors.drafts");
  // A refund somebody still has to decide or pay.
  if (scope.withdrawals.some((w) => !w.refundedAt && w.refundCents !== 0))
    throw new UserError("privacy.errors.refund");
  if (balancesOf(docs).length) throw new UserError("privacy.errors.unpaid");
  const [recurring] = await tx
    .select({ n: count() })
    .from(recurringInvoices)
    .where(and(eq(recurringInvoices.customerContactId, id), ne(recurringInvoices.active, "ended")));
  if (recurring.n) throw new UserError("privacy.errors.recurring");
  await assertNoCalls(tx, { contactId: id });
}

/**
 * Anonymises a person (GDPR art. 17) and can't be undone. What tax law asks us to
 * keep stays as it is: issued invoices, numbered quotes, payments and their PDFs,
 * the contracts of invoiced projects, contracts everybody signed (with the proof of
 * each signature, for as long as Settings says), and the hours (without the name).
 * A contract that was never completed goes: its PDF, signatures and personal data.
 * Without a user it is the retention job; its `guard` can still call it off once
 * the person is locked.
 */
export async function anonymiseContact(
  contactId: string,
  userId: string | null,
  guard?: (tx: Tx) => Promise<void>,
) {
  await db.transaction(async (tx) => {
    const [locked] = await tx
      .select()
      .from(contacts)
      .where(eq(contacts.id, contactId))
      .for("update");
    if (!locked || locked.anonymisedAt) throw new UserError("common.notFound");
    await guard?.(tx);
    const scope = (await personScope(tx, contactId))!;
    await blockers(tx, scope);

    const alias = `Anónimo ${contactId.slice(0, 6)}`;
    const scrub = scrubber(locked, alias);
    const clean = <T extends string | null>(s: T) => (s ? (scrub.text(s) as T) : s);
    const { own } = scope;
    const taskIds = idsOf(scope.tasks);

    // --- The person
    await tx
      .update(contacts)
      .set({
        firstName: alias,
        lastName: null,
        email: null,
        phone: null,
        addressLine1: null,
        addressLine2: null,
        postalCode: null,
        city: null,
        country: null,
        dateOfBirth: null,
        nationality: null,
        school: null,
        educationLevel: null,
        targetField: null,
        targetStartYear: null,
        budgetCents: null,
        sourceDetail: null,
        payerContactId: null,
        payerOrganisationId: null,
        organisationId: null,
        lostReason: locked.lostReason === null ? null : "–",
        notes: null,
        eraseOn: null,
        anonymisedAt: new Date(),
      })
      .where(eq(contacts.id, contactId));
    await tx.delete(contactTags).where(eq(contactTags.contactId, contactId));
    await tx.delete(languageCertificates).where(eq(languageCertificates.contactId, contactId));
    await tx
      .update(leadStageHistory)
      .set({ reason: null })
      .where(eq(leadStageHistory.contactId, contactId));
    const gone = await tx
      .delete(activities)
      .where(or(eq(activities.contactId, contactId), among(activities.projectId, own)))
      .returning({ id: activities.id });

    // --- Their projects, applications and tasks
    for (const p of scope.projects)
      await tx
        .update(projects)
        .set({ name: clean(p.name), notes: own.includes(p.id) ? null : clean(p.notes) })
        .where(eq(projects.id, p.id));
    await tx
      .update(applications)
      .set({ notes: null })
      .where(eq(applications.studentContactId, contactId));
    for (const d of scope.deadlines)
      await tx
        .update(applicationDeadlines)
        .set({ label: clean(d.label) })
        .where(eq(applicationDeadlines.id, d.id));
    for (const k of scope.tasks)
      await tx
        .update(tasks)
        .set({ title: clean(k.title), description: null })
        .where(eq(tasks.id, k.id));
    if (taskIds.length) {
      await tx.delete(taskComments).where(inArray(taskComments.taskId, taskIds));
      await tx.delete(taskChecklistItems).where(inArray(taskChecklistItems.taskId, taskIds));
    }

    // --- Bookkeeping that stays, without the name
    for (const h of scope.hours)
      if (h.notes)
        await tx
          .update(timeEntries)
          .set({ notes: clean(h.notes) })
          .where(eq(timeEntries.id, h.id));
    const projectIds = idsOf(scope.projects);
    const trips = projectIds.length
      ? await tx.select().from(mileageEntries).where(inArray(mileageEntries.projectId, projectIds))
      : [];
    for (const m of trips)
      await tx
        .update(mileageEntries)
        .set({
          purpose: clean(m.purpose),
          fromLocation: clean(m.fromLocation),
          toLocation: clean(m.toLocation),
        })
        .where(eq(mileageEntries.id, m.id));
    const costs = projectIds.length
      ? await tx.select().from(expenses).where(inArray(expenses.projectId, projectIds))
      : [];
    for (const e of costs)
      await tx
        .update(expenses)
        .set({ description: clean(e.description), notes: clean(e.notes) })
        .where(eq(expenses.id, e.id));
    // Drafts that were thrown away never became part of the books.
    const draftQuotes = await tx
      .update(quotes)
      .set({ introText: null, notes: null })
      .where(and(eq(quotes.customerContactId, contactId), isNull(quotes.number)))
      .returning({ id: quotes.id });
    const draftInvoices = await tx
      .update(invoices)
      .set({ notes: null })
      .where(and(eq(invoices.customerContactId, contactId), eq(invoices.status, "draft")))
      .returning({ id: invoices.id });
    if (draftQuotes.length)
      await tx.delete(quoteLines).where(inArray(quoteLines.quoteId, idsOf(draftQuotes)));
    if (draftInvoices.length)
      await tx.delete(invoiceLines).where(inArray(invoiceLines.invoiceId, idsOf(draftInvoices)));
    const series = await tx
      .select()
      .from(recurringInvoices)
      .where(eq(recurringInvoices.customerContactId, contactId));
    for (const r of series)
      await tx
        .update(recurringInvoices)
        .set({
          name: clean(r.name),
          lines: r.lines.map((l) => ({ ...l, description: clean(l.description) })),
        })
        .where(eq(recurringInvoices.id, r.id));

    // --- Contracts that never came to be. The ones that did are kept, with their proof.
    const unfinished = scope.contracts.filter((q) => !q.concludedOn);
    const unfinishedIds = idsOf(unfinished);
    if (unfinished.length) {
      await tx.execute(sql`set local studex.anonymise = 'on'`);
      const people = await tx
        .select({ id: quoteSigners.id })
        .from(quoteSigners)
        .where(inArray(quoteSigners.quoteId, unfinishedIds));
      if (people.length)
        await tx.delete(quoteLinks).where(inArray(quoteLinks.signerId, idsOf(people)));
      await tx.delete(quoteSigners).where(inArray(quoteSigners.quoteId, unfinishedIds));
      await tx
        .update(quotes)
        .set({
          contractSnapshot: null,
          customerSnapshot: null,
          introText: null,
          notes: null,
          pdfFileId: null,
        })
        .where(inArray(quotes.id, unfinishedIds));
      await tx.execute(sql`set local studex.anonymise = 'off'`);
    }
    const loose = scope.withdrawals.filter((w) => !w.quoteId || unfinishedIds.includes(w.quoteId));
    if (loose.length)
      await tx
        .update(withdrawals)
        .set({ name: alias, email: "–", contractReference: "–", statement: "–" })
        .where(inArray(withdrawals.id, idsOf(loose)));

    // --- Calls: the hourly run takes the events out of Google and then these rows
    await tx
      .update(calls)
      .set({
        status: "erased",
        googleTodo: "remove",
        toEmail: null,
        ccEmail: null,
        meetUrl: null,
      })
      .where(eq(calls.contactId, contactId));
    // Somebody else's, where they were written to or got a copy.
    if (locked.email)
      for (const [key, col] of [
        ["toEmail", calls.toEmail],
        ["ccEmail", calls.ccEmail],
      ] as const)
        await tx
          .update(calls)
          .set({ [key]: null })
          .where(sql`lower(${col}) = lower(${locked.email})`);

    // --- The free guides they asked for on the website
    if (locked.email)
      await tx
        .delete(guideRequests)
        .where(sql`lower(${guideRequests.email}) = lower(${locked.email})`);

    // --- Messages about them
    const bills = await tx
      .select({ id: invoices.id })
      .from(invoices)
      .where(eq(invoices.customerContactId, contactId));
    const offers = await tx
      .select({ id: quotes.id })
      .from(quotes)
      .where(eq(quotes.customerContactId, contactId));
    const subjects = [
      contactId,
      ...own,
      ...taskIds,
      ...idsOf(scope.applications),
      ...idsOf(scope.deadlines),
      ...idsOf(scope.documents),
      ...idsOf(scope.calls),
      ...idsOf(bills),
      ...idsOf(offers),
    ];
    await tx.delete(reminders).where(inArray(reminders.entityId, subjects));
    await tx
      .delete(notifications)
      .where(
        sql`substring(${notifications.href} from '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}') in ${subjects}`,
      );
    // Chats go in a month anyway: one that may be about them goes now, whole.
    const chats = new Set([
      ...idsOf(await chatsAbout(tx, subjects)),
      ...(await tx.select().from(officeJobs))
        .filter((j) => scrub.hits(`${j.request}\n${j.reply ?? ""}`))
        .map((j) => j.id),
    ]);
    if (chats.size) await tx.delete(officeJobs).where(inArray(officeJobs.id, [...chats]));
    const team = new Set(
      (await tx.select({ email: users.email }).from(users)).map((u) => u.email.toLowerCase()),
    );
    const theirs = (address: string | null) =>
      !!address && address.toLowerCase() === locked.email?.toLowerCase();
    const messages = await emailsAbout(tx, locked, subjects);
    for (const m of messages) {
      const toUs = team.has(m.to.toLowerCase());
      const about = subjects.includes(m.entityId ?? "");
      // With only a copy to them it is somebody else's message, and stays that.
      const main = about || theirs(m.to);
      await tx
        .update(emailLog)
        .set({
          to: toUs || !main ? m.to : alias,
          cc: m.cc && (about || theirs(m.cc)) ? alias : m.cc,
          // Ours start with the name of a colleague, who may share theirs: goes whole.
          subject: !main ? m.subject : toUs ? alias : clean(m.subject),
          error: m.error ? "–" : null,
        })
        .where(eq(emailLog.id, m.id));
    }
    // What we wrote stays on the timeline of whoever it was about, without their address.
    if (locked.email && messages.length) {
      const address = scrubber(
        { firstName: "", lastName: null, email: locked.email, phone: null },
        alias,
      );
      const lines = await tx
        .select()
        .from(activities)
        .where(
          and(eq(activities.refTable, "email_log"), inArray(activities.refId, idsOf(messages))),
        );
      for (const l of lines)
        if (l.body && address.hits(l.body))
          await tx
            .update(activities)
            .set({ body: address.text(l.body) })
            .where(eq(activities.id, l.id));
    }
    // Notifications about something else that name them in full; a first name alone may be anyone's.
    if (locked.lastName) {
      const whole = scrubber(
        { firstName: fullName(locked), lastName: null, email: null, phone: null },
        alias,
      );
      const ours = await tx
        .select({ id: emailLog.id, subject: emailLog.subject })
        .from(emailLog)
        .where(sql`${emailLog.templateKey} like 'notification.%'`);
      const naming = ours.filter((m) => whole.hits(m.subject)).map((m) => m.id);
      if (naming.length)
        await tx.update(emailLog).set({ subject: alias }).where(inArray(emailLog.id, naming));
    }

    // --- What the audit log remembers of all this; who did what and when stays
    await tx.execute(sql`set local studex.anonymise = 'on'`);
    const wiped = [
      contactId,
      ...own,
      ...taskIds,
      ...idsOf(gone),
      ...idsOf(scope.applications),
      ...idsOf(scope.documents),
      ...idsOf(scope.calls),
      ...idsOf(draftQuotes),
      ...unfinishedIds,
      ...idsOf(loose),
      ...idsOf(draftInvoices),
      ...idsOf(series),
    ];
    const named = await tx
      .select()
      .from(auditLog)
      .where(
        inArray(auditLog.entityId, [
          ...projectIds,
          ...idsOf(scope.hours),
          ...idsOf(trips),
          ...idsOf(costs),
          contactId,
        ]),
      );
    const rows = named
      .filter((a) => scrub.hits(JSON.stringify([a.before, a.after])))
      .map((a) => a.id);
    await tx
      .update(auditLog)
      .set({ before: null, after: null })
      .where(
        and(
          or(
            inArray(auditLog.entityId, wiped),
            rows.length ? inArray(auditLog.id, rows) : undefined,
          ),
          or(isNotNull(auditLog.before), isNotNull(auditLog.after)),
        ),
      );
    await tx.execute(sql`set local studex.anonymise = 'off'`);
    await recordAudit(
      {
        userId,
        action: "anonymise",
        entityType: "contact",
        entityId: contactId,
        after: guard ? { reason: "retention" } : null,
      },
      tx,
    );

    // --- Files, last: when the storage fails, nothing above is kept either and it can be repeated
    const invoiced = own.length
      ? await tx
          .selectDistinct({ id: invoices.projectId })
          .from(invoices)
          .where(and(inArray(invoices.projectId, own), ne(invoices.status, "draft")))
      : [];
    const keepContract = new Set(invoiced.map((i) => i.id));
    const drop = [
      ...scope.files.filter(
        (f) => !f.retainUntil && !(f.entityType === "contract" && keepContract.has(f.entityId)),
      ),
      ...scope.contractFiles.filter((f) => !f.retainUntil && unfinishedIds.includes(f.entityId!)),
    ];
    if (own.length)
      await tx
        .update(generatedDocuments)
        .set({ mergeData: null })
        .where(inArray(generatedDocuments.projectId, own));
    await tx
      .delete(folders)
      .where(or(eq(folders.contactId, contactId), among(folders.projectId, own)));
    await tx.delete(studentDocuments).where(eq(studentDocuments.contactId, contactId));
    if (!drop.length) return;
    const ids = idsOf(drop);
    await tx.delete(fileTags).where(inArray(fileTags.fileId, ids));
    const versions = await tx
      .select({ path: fileVersions.blobPathname })
      .from(fileVersions)
      .where(inArray(fileVersions.fileId, ids));
    await tx
      .update(files)
      .set({ originalName: "–", sha256: null, deletedAt: new Date() })
      .where(inArray(files.id, ids));
    await storage().remove([
      ...new Set([...drop.map((f) => f.blobPathname), ...versions.map((v) => v.path)]),
    ]);
  });
}

/** People deleted from the lists whose data is still stored. */
export async function deletedContacts(asked: number) {
  const where = and(isNotNull(contacts.deletedAt), isNull(contacts.anonymisedAt));
  const [{ n }] = await db.select({ n: count() }).from(contacts).where(where);
  const at = pageOf(asked, n);
  const rows = await db
    .select()
    .from(contacts)
    .where(where)
    .orderBy(contacts.deletedAt)
    .limit(PAGE_SIZE)
    .offset((at.page - 1) * PAGE_SIZE);
  return { rows, ...at };
}
