import { relations } from "drizzle-orm";
import { users } from "./auth";
import { tradeNames, numberSequences } from "./company";
import {
  contacts,
  organisations,
  languageCertificates,
  contactTags,
  tags,
  activities,
} from "./crm";
import {
  projects,
  applications,
  applicationDeadlines,
  studentDocuments,
  projectTemplates,
  projectTemplateItems,
} from "./projects";
import { tasks, taskChecklistItems, taskComments, taskAssignments, taskWatchers } from "./tasks";
import { invoices, invoiceLines, payments, quotes, quoteLines } from "./invoices";
import { expenses, expenseFiles } from "./book";
import { files } from "./files";

export const tradeNamesRelations = relations(tradeNames, ({ many }) => ({
  sequences: many(numberSequences),
}));
export const numberSequencesRelations = relations(numberSequences, ({ one }) => ({
  tradeName: one(tradeNames, {
    fields: [numberSequences.tradeNameId],
    references: [tradeNames.id],
  }),
}));

export const contactsRelations = relations(contacts, ({ one, many }) => ({
  payer: one(contacts, {
    fields: [contacts.payerContactId],
    references: [contacts.id],
    relationName: "payer",
  }),
  payerOrganisation: one(organisations, {
    fields: [contacts.payerOrganisationId],
    references: [organisations.id],
    relationName: "payerOrg",
  }),
  organisation: one(organisations, {
    fields: [contacts.organisationId],
    references: [organisations.id],
    relationName: "memberOf",
  }),
  owner: one(users, { fields: [contacts.ownerUserId], references: [users.id] }),
  tradeName: one(tradeNames, { fields: [contacts.tradeNameId], references: [tradeNames.id] }),
  certificates: many(languageCertificates),
  tags: many(contactTags),
  activities: many(activities),
  documents: many(studentDocuments),
}));
export const languageCertificatesRelations = relations(languageCertificates, ({ one }) => ({
  contact: one(contacts, { fields: [languageCertificates.contactId], references: [contacts.id] }),
}));
export const contactTagsRelations = relations(contactTags, ({ one }) => ({
  contact: one(contacts, { fields: [contactTags.contactId], references: [contacts.id] }),
  tag: one(tags, { fields: [contactTags.tagId], references: [tags.id] }),
}));
export const activitiesRelations = relations(activities, ({ one }) => ({
  contact: one(contacts, { fields: [activities.contactId], references: [contacts.id] }),
  author: one(users, { fields: [activities.createdBy], references: [users.id] }),
}));

export const projectsRelations = relations(projects, ({ one, many }) => ({
  tradeName: one(tradeNames, { fields: [projects.tradeNameId], references: [tradeNames.id] }),
  customerContact: one(contacts, {
    fields: [projects.customerContactId],
    references: [contacts.id],
  }),
  customerOrganisation: one(organisations, {
    fields: [projects.customerOrganisationId],
    references: [organisations.id],
  }),
  owner: one(users, { fields: [projects.ownerUserId], references: [users.id] }),
  applications: many(applications),
  tasks: many(tasks),
  invoices: many(invoices),
}));
export const projectTemplatesRelations = relations(projectTemplates, ({ many }) => ({
  items: many(projectTemplateItems),
}));
export const projectTemplateItemsRelations = relations(projectTemplateItems, ({ one }) => ({
  template: one(projectTemplates, {
    fields: [projectTemplateItems.templateId],
    references: [projectTemplates.id],
  }),
}));
export const applicationsRelations = relations(applications, ({ one, many }) => ({
  project: one(projects, { fields: [applications.projectId], references: [projects.id] }),
  student: one(contacts, { fields: [applications.studentContactId], references: [contacts.id] }),
  deadlines: many(applicationDeadlines),
}));
export const applicationDeadlinesRelations = relations(applicationDeadlines, ({ one }) => ({
  application: one(applications, {
    fields: [applicationDeadlines.applicationId],
    references: [applications.id],
  }),
}));
export const studentDocumentsRelations = relations(studentDocuments, ({ one }) => ({
  contact: one(contacts, { fields: [studentDocuments.contactId], references: [contacts.id] }),
}));

export const tasksRelations = relations(tasks, ({ one, many }) => ({
  assignee: one(users, {
    fields: [tasks.assigneeId],
    references: [users.id],
    relationName: "assignee",
  }),
  creator: one(users, {
    fields: [tasks.creatorId],
    references: [users.id],
    relationName: "creator",
  }),
  project: one(projects, { fields: [tasks.projectId], references: [projects.id] }),
  contact: one(contacts, { fields: [tasks.contactId], references: [contacts.id] }),
  checklist: many(taskChecklistItems),
  comments: many(taskComments),
  assignments: many(taskAssignments),
  watchers: many(taskWatchers),
}));
export const taskChecklistItemsRelations = relations(taskChecklistItems, ({ one }) => ({
  task: one(tasks, { fields: [taskChecklistItems.taskId], references: [tasks.id] }),
}));
export const taskCommentsRelations = relations(taskComments, ({ one }) => ({
  task: one(tasks, { fields: [taskComments.taskId], references: [tasks.id] }),
  author: one(users, { fields: [taskComments.authorId], references: [users.id] }),
}));
export const taskAssignmentsRelations = relations(taskAssignments, ({ one }) => ({
  task: one(tasks, { fields: [taskAssignments.taskId], references: [tasks.id] }),
}));
export const taskWatchersRelations = relations(taskWatchers, ({ one }) => ({
  task: one(tasks, { fields: [taskWatchers.taskId], references: [tasks.id] }),
  user: one(users, { fields: [taskWatchers.userId], references: [users.id] }),
}));

export const invoicesRelations = relations(invoices, ({ one, many }) => ({
  tradeName: one(tradeNames, { fields: [invoices.tradeNameId], references: [tradeNames.id] }),
  customerContact: one(contacts, {
    fields: [invoices.customerContactId],
    references: [contacts.id],
  }),
  customerOrganisation: one(organisations, {
    fields: [invoices.customerOrganisationId],
    references: [organisations.id],
  }),
  project: one(projects, { fields: [invoices.projectId], references: [projects.id] }),
  credited: one(invoices, {
    fields: [invoices.creditedInvoiceId],
    references: [invoices.id],
    relationName: "credit",
  }),
  lines: many(invoiceLines),
  payments: many(payments),
}));
export const invoiceLinesRelations = relations(invoiceLines, ({ one }) => ({
  invoice: one(invoices, { fields: [invoiceLines.invoiceId], references: [invoices.id] }),
}));
export const paymentsRelations = relations(payments, ({ one }) => ({
  invoice: one(invoices, { fields: [payments.invoiceId], references: [invoices.id] }),
}));
export const quotesRelations = relations(quotes, ({ many, one }) => ({
  lines: many(quoteLines),
  tradeName: one(tradeNames, { fields: [quotes.tradeNameId], references: [tradeNames.id] }),
}));
export const quoteLinesRelations = relations(quoteLines, ({ one }) => ({
  quote: one(quotes, { fields: [quoteLines.quoteId], references: [quotes.id] }),
}));
export const expensesRelations = relations(expenses, ({ many }) => ({
  files: many(expenseFiles),
}));
export const expenseFilesRelations = relations(expenseFiles, ({ one }) => ({
  expense: one(expenses, { fields: [expenseFiles.expenseId], references: [expenses.id] }),
  file: one(files, { fields: [expenseFiles.fileId], references: [files.id] }),
}));
