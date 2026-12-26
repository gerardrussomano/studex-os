import "server-only";
import { and, asc, eq, inArray, or } from "drizzle-orm";
import {
  activities,
  contactTags,
  invoiceLines,
  invoices,
  languageCertificates,
  leadStageHistory,
  fileVersions,
  mileageEntries,
  payments,
  quoteLines,
  quotePayments,
  quotes,
  quoteSigners,
  recurringInvoices,
  reminders,
  tags,
  taskChecklistItems,
  taskComments,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { fileEntry, textEntry, zipStream } from "@/lib/book/export";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import type { AnyTranslator } from "@/lib/i18n/translator";
import { among, chatsAbout, emailsAbout, idsOf, notDeleted, personScope } from "./scope";

/** Everything the app holds about one person: one JSON document and their files (GDPR art. 15, 20). */
export async function personData(contactId: string) {
  const scope = await personScope(db, contactId);
  if (!scope) throw new UserError("common.notFound");
  const { contact } = scope;
  const taskIds = idsOf(scope.tasks);
  const [certificates, tagRows, stages, notes, invoiceRows, quoteRows, comments, items] =
    await Promise.all([
      db.select().from(languageCertificates).where(eq(languageCertificates.contactId, contactId)),
      db
        .select({ name: tags.name })
        .from(contactTags)
        .innerJoin(tags, eq(tags.id, contactTags.tagId))
        .where(eq(contactTags.contactId, contactId)),
      db.select().from(leadStageHistory).where(eq(leadStageHistory.contactId, contactId)),
      db
        .select()
        .from(activities)
        .where(or(eq(activities.contactId, contactId), among(activities.projectId, scope.own)))
        .orderBy(asc(activities.occurredAt)),
      db.select().from(invoices).where(eq(invoices.customerContactId, contactId)),
      db.select().from(quotes).where(eq(quotes.customerContactId, contactId)),
      taskIds.length
        ? db.select().from(taskComments).where(inArray(taskComments.taskId, taskIds))
        : [],
      taskIds.length
        ? db.select().from(taskChecklistItems).where(inArray(taskChecklistItems.taskId, taskIds))
        : [],
    ]);
  const projectIds = idsOf(scope.projects);
  const subjects = [
    contactId,
    ...scope.own,
    ...taskIds,
    ...idsOf(scope.applications),
    ...idsOf(scope.deadlines),
    ...idsOf(scope.documents),
    ...idsOf(scope.calls),
    ...idsOf(invoiceRows),
    ...idsOf(quoteRows),
    ...idsOf(scope.contracts),
  ];
  const [emails, chats, remindersAbout, trips, recurring, versions] = await Promise.all([
    emailsAbout(db, contact, subjects),
    chatsAbout(db, subjects),
    db.select().from(reminders).where(inArray(reminders.entityId, subjects)),
    projectIds.length
      ? db.select().from(mileageEntries).where(inArray(mileageEntries.projectId, projectIds))
      : [],
    db.select().from(recurringInvoices).where(eq(recurringInvoices.customerContactId, contactId)),
    scope.files.length
      ? db
          .select()
          .from(fileVersions)
          .where(inArray(fileVersions.fileId, idsOf(scope.files)))
      : [],
  ]);
  const [lines, paid, offered] = await Promise.all([
    invoiceRows.length
      ? db
          .select()
          .from(invoiceLines)
          .where(inArray(invoiceLines.invoiceId, idsOf(invoiceRows)))
      : [],
    invoiceRows.length
      ? db
          .select()
          .from(payments)
          .where(and(inArray(payments.invoiceId, idsOf(invoiceRows))))
      : [],
    quoteRows.length
      ? db
          .select()
          .from(quoteLines)
          .where(inArray(quoteLines.quoteId, idsOf(quoteRows)))
      : [],
  ]);
  const contractIds = idsOf(scope.contracts);
  const [signatures, plan] = contractIds.length
    ? await Promise.all([
        db.select().from(quoteSigners).where(inArray(quoteSigners.quoteId, contractIds)),
        db.select().from(quotePayments).where(inArray(quotePayments.quoteId, contractIds)),
      ])
    : [[], []];
  // Their own signature, not the drawing of whoever signed with them.
  const others = new Set(
    signatures.flatMap((s) =>
      s.contactId !== contactId && s.method === "online" ? (s.signatureFileId ?? []) : [],
    ),
  );
  const contractFiles = notDeleted(scope.contractFiles).filter((f) => !others.has(f.id));
  const files = notDeleted(scope.files);
  const pdfs = [...invoiceRows, ...quoteRows.filter((q) => q.flow === "simple")].flatMap((d) =>
    d.pdfFileId && d.number ? [{ id: d.pdfFileId, name: `${d.number}.pdf` }] : [],
  );
  const data = {
    exportedAt: new Date(),
    contact,
    tags: tagRows.map((x) => x.name),
    certificates,
    stages,
    projects: notDeleted(scope.projects),
    applications: notDeleted(scope.applications).map((a) => ({
      ...a,
      deadlines: scope.deadlines.filter((d) => d.applicationId === a.id),
    })),
    studentDocuments: scope.documents,
    tasks: notDeleted(scope.tasks).map((x) => ({
      ...x,
      comments: notDeleted(comments).filter((c) => c.taskId === x.id),
      checklist: items.filter((i) => i.taskId === x.id),
    })),
    timeline: notDeleted(notes),
    calls: scope.calls
      .filter((c) => c.status === "booked" || c.status === "cancelled")
      .map((c) => ({
        startsAt: c.startsAt,
        endsAt: c.endsAt,
        status: c.status,
        language: c.language,
        toEmail: c.toEmail,
        ccEmail: c.ccEmail,
        meetUrl: c.meetUrl,
        createdAt: c.createdAt,
        cancelledAt: c.cancelledAt,
      })),
    hours: notDeleted(scope.hours),
    quotes: notDeleted(quoteRows.filter((q) => q.flow === "simple")).map((q) => ({
      ...q,
      acceptTokenHash: undefined,
      lines: offered.filter((l) => l.quoteId === q.id),
    })),
    contracts: notDeleted(scope.contracts).map((q) => ({
      ...q,
      acceptTokenHash: undefined,
      payments: plan.filter((p) => p.quoteId === q.id),
      signatures: signatures.filter((s) => s.quoteId === q.id),
    })),
    withdrawals: scope.withdrawals,
    invoices: notDeleted(invoiceRows).map((i) => ({
      ...i,
      lines: lines.filter((l) => l.invoiceId === i.id),
      payments: notDeleted(paid).filter((p) => p.invoiceId === i.id),
    })),
    emails,
    assistantChats: chats.map((j) => ({
      request: j.request,
      reply: j.reply,
      createdAt: j.createdAt,
    })),
    reminders: remindersAbout,
    trips: notDeleted(trips),
    recurringInvoices: recurring,
    files: [...files, ...contractFiles].map((f) => ({
      name: f.originalName,
      type: f.contentType,
      sizeBytes: f.sizeBytes,
      createdAt: f.createdAt,
    })),
  };
  const older = versions.flatMap((v) => {
    const f = files.find((x) => x.id === v.fileId);
    return f && v.version !== f.currentVersion
      ? [{ id: f.id, name: `v${v.version}-${f.originalName}`, version: v.version }]
      : [];
  });
  return {
    data,
    files: [
      ...[...files, ...contractFiles].map((f) => ({ id: f.id, name: f.originalName })),
      ...older,
      ...pdfs,
    ] as {
      id: string;
      name: string;
      version?: number;
    }[],
  };
}

export async function personExport(t: AnyTranslator, contactId: string, userId: string) {
  const { data, files } = await personData(contactId);
  await recordAudit({ userId, action: "export", entityType: "contact", entityId: contactId });
  return zipStream(
    [
      textEntry(`${t("privacy.files.data")}.json`, JSON.stringify(data, null, 2)),
      ...files.map((f) => fileEntry(`${t("privacy.files.folder")}/${f.name}`, f.id, f.version)),
    ],
    `${t("privacy.files.missing")}.txt`,
  );
}
