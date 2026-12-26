import "server-only";
import { and, asc, eq, ilike, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import {
  assistantActions,
  contacts,
  expenseCategories,
  organisations,
  projects,
  projectTemplates,
  quotes,
  services,
  tasks,
  tradeNames,
} from "@/db/schema";
import { draftAgreement } from "@/lib/agreements/model";
import { PAYMENT_TRIGGERS } from "@/lib/agreements/schedule";
import { getTeam } from "@/lib/auth/session";
import { PAYMENT_METHODS } from "@/lib/book/constants";
import { saveExpense } from "@/lib/book/expenses";
import { saveMileage } from "@/lib/book/mileage";
import { expenseSchema, mileageSchema } from "@/lib/book/schemas";
import { calendarItems } from "@/lib/calendar/service";
import { zodFieldErrors } from "@/lib/company/schemas";
import { CONTACT_KINDS, DOC_LOCALES, LEAD_SOURCES } from "@/lib/crm/constants";
import { fullName } from "@/lib/crm/name";
import { contactSchema, noteSchema, organisationSchema } from "@/lib/crm/schemas";
import {
  addActivity,
  getContact,
  like,
  patchContact,
  saveContact,
  saveOrganisation,
} from "@/lib/crm/service";
import { addDays, amsterdamParts, diffDays } from "@/lib/dates";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { UserError } from "@/lib/errors";
import { assertRecord } from "@/lib/files/service";
import { todayInAmsterdam } from "@/lib/format";
import { localText } from "@/lib/i18n/local-text";
import { translatorFor } from "@/lib/i18n/translator";
import { invoiceSchema, quoteSchema } from "@/lib/invoices/schemas";
import { billTo, type CustomerRef, readParty } from "@/lib/invoices/party";
import { customerKey, customerRef, saveInvoice } from "@/lib/invoices/service";
import { moneyInput } from "@/lib/money";
import {
  APPLICATION_STATUSES,
  DEADLINE_KINDS,
  PORTALS,
  PROJECT_STATUSES,
} from "@/lib/projects/constants";
import { applicationSchema, projectSchema } from "@/lib/projects/schemas";
import { getProject, listApplications, saveApplication, saveProject } from "@/lib/projects/service";
import { saveQuote } from "@/lib/quotes/service";
import { rateLimit } from "@/lib/rate-limit";
import { saveReminder, syncReminders } from "@/lib/reminders/service";
import { TASK_PRIORITIES, TASK_STATUSES } from "@/lib/tasks/constants";
import { recurrenceOf, RECURRENCES } from "@/lib/tasks/recurrence";
import { taskSchema } from "@/lib/tasks/schemas";
import { addComment, getTask, listTasks, saveTask } from "@/lib/tasks/service";
import { ACTIVITIES, BILLABLE } from "@/lib/time/constants";
import { entrySchema, isCustomerRef } from "@/lib/time/schemas";
import { saveEntry } from "@/lib/time/service";
import { optText, reqDate, reqText, reqTime } from "@/lib/validation/fields";
import { VAT_CODES } from "@/lib/vat";
import type { Assistant } from "./service";

/** What the assistant gets back, and where a founder can see it. */
interface Outcome {
  data: Record<string, unknown>;
  href?: string;
}
export interface Tool {
  name: string;
  title: string;
  description: string;
  input: z.ZodObject;
  write: boolean;
  run: (args: never, me: Assistant) => Promise<Outcome>;
}
export const tool = <S extends z.ZodObject>(t: {
  name: string;
  title: string;
  description: string;
  input: S;
  write?: true;
  run: (args: z.output<S>, me: Assistant) => Promise<Outcome>;
  // Unknown fields are refused: ignoring them would look as if they were saved.
}): Tool => ({ ...t, input: t.input.strict(), write: t.write ?? false });

// --- Inputs -------------------------------------------------------------------
const id = (what: string) => z.string().uuid().describe(`Id of ${what}`);
const day = (what: string) =>
  z
    .string()
    .regex(/^(19|20|21)\d{2}-\d{2}-\d{2}$/)
    .describe(`${what}, YYYY-MM-DD`);
const clock = (what: string) =>
  z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .describe(`${what}, HH:MM (24 h, Amsterdam time)`);
const short = (what: string) => z.string().max(300).describe(what);
const long = (what: string) => z.string().max(5000).describe(what);
const euros = (what: string) =>
  z
    .number()
    .min(-10_000_000)
    .max(10_000_000)
    .describe(`${what}, in euros with at most two decimals, e.g. 49.95`);
const founder = (what: string) => id(`${what} (a founder's id from get_options)`);
const customerId = z
  .string()
  .refine(isCustomerRef)
  .describe('Customer: "contact:<id>" or "organisation:<id>", from search');

/** A number in euros → the text the forms take. In typed text "33.333" would mean thousands. */
function money(value: number | undefined, field: string) {
  if (value === undefined) return undefined;
  const cents = Math.round(value * 100);
  if (Math.abs(value * 100 - cents) > 0.001) throw new UserError("assistants.errors.cents", field);
  return moneyInput(cents);
}

// --- Checks -------------------------------------------------------------------
/** The same rules as the app's own forms. */
function check<S extends z.ZodType>(schema: S, values: unknown): z.output<S> {
  const parsed = schema.safeParse(values);
  if (parsed.success) return parsed.data;
  const [field, message] = Object.entries(zodFieldErrors(parsed.error))[0];
  throw new UserError(message, field);
}
async function founderId(value: string, field: string) {
  if (!(await getTeam()).some((u) => u.id === value))
    throw new UserError("assistants.errors.founder", field);
  return value;
}
/** Everything an assistant refers to must exist and not be deleted. */
async function refs(v: {
  contactId?: string | null;
  organisationId?: string | null;
  projectId?: string | null;
  taskId?: string | null;
  customer?: string;
}) {
  const [kind, ref] = v.customer?.split(":") ?? [];
  const all = [
    ["contact", v.contactId],
    ["organisation", v.organisationId],
    ["project", v.projectId],
    ["task", v.taskId],
    [kind, ref],
  ] as const;
  for (const [type, value] of all)
    if (value) await assertRecord(type as "contact" | "organisation" | "project" | "task", value);
}
const tradeName = async (value: string) => {
  const [row] = await db.select().from(tradeNames).where(eq(tradeNames.id, value));
  if (!row) throw new UserError("common.invalidField", "tradeNameId");
  return row;
};
const service = async (value: string | undefined, tradeNameId: string) => {
  if (!value) return null;
  const [row] = await db
    .select()
    .from(services)
    .where(and(eq(services.id, value), eq(services.active, true), isNull(services.deletedAt)));
  if (!row) throw new UserError("common.invalidField", "serviceId");
  if (row.tradeNameId !== tradeNameId)
    throw new UserError("assistants.errors.tradeName", "serviceId");
  return row;
};
/** The project must be this customer's, or that of someone they pay for. */
async function projectFits(projectId: string | undefined, customers: CustomerRef[]) {
  if (!projectId) return;
  const [p] = await db.select().from(projects).where(eq(projects.id, projectId));
  const own = [p, await billTo(db, p)].map(customerKey);
  if (!customers.some((c) => own.includes(customerKey(c))))
    throw new UserError("assistants.errors.projectCustomer", "projectId");
}
const somethingIn = (patch: object) => {
  if (!Object.values(patch).some((v) => v !== undefined))
    throw new UserError("assistants.errors.nothing");
};
/** Plain text → the editor's HTML. */
const paragraphs = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .split(/\n+/)
    .map((p) => `<p>${p}</p>`)
    .join("");
const url = (href: string) => `${new URL(env().APP_URL).origin}${href}`;
const saved = (href: string, data: Record<string, unknown> = {}): Outcome => ({
  href,
  data: { saved: true, ...data, url: url(href) },
});
const taskRow = (r: Awaited<ReturnType<typeof listTasks>>[number]) => ({
  id: r.id,
  title: r.title,
  status: r.status,
  priority: r.priority,
  dueDate: r.dueDate,
  dueTime: r.dueTime,
  assigneeId: r.assigneeId,
  projectId: r.projectId,
  project: r.projectName,
  customer: r.customer,
});

/** Asked for once and never shown to an assistant; it may only fill them in while they are empty. */
const PRIVATE = [
  "email",
  "phone",
  "addressLine1",
  "postalCode",
  "city",
  "dateOfBirth",
  "nationality",
  "notes",
] as const;
const contactFields = {
  lastName: short("Last name").optional(),
  email: short("Email address").optional(),
  phone: short("Phone number").optional(),
  addressLine1: short("Street and number").optional(),
  postalCode: short("Postal code").optional(),
  city: short("City").optional(),
  dateOfBirth: day("Date of birth").optional(),
  nationality: short("Nationality").optional(),
  notes: long("Notes on the contact's card").optional(),
  country: short("Country").optional(),
  school: short("Current school").optional(),
  educationLevel: short("Level of education").optional(),
  targetField: short("What the student wants to study").optional(),
  targetStartYear: z.number().int().describe("Year they want to start").optional(),
  source: z.enum(LEAD_SOURCES).describe("How they found us").optional(),
  sourceDetail: short("More about how they found us").optional(),
  tradeNameId: id("the trade name (get_options)").optional(),
  ownerUserId: founder("Who looks after them").optional(),
};
const documentLine = z.strictObject({
  description: z.string().max(1000),
  quantity: z.number().min(-100_000).max(100_000).describe("At most three decimals"),
  unitPrice: euros("Price per unit; pricesIncludeVat says whether VAT is in it"),
  serviceId: id("the service (get_options)").optional(),
  vatCode: z
    .enum(VAT_CODES)
    .describe("Leave out to use the service's VAT. Without a service, ask the person; don't guess")
    .optional(),
});
const documentFields = {
  tradeNameId: id("the trade name (get_options)"),
  customer: customerId,
  projectId: id("the project").optional(),
  language: z.enum(DOC_LOCALES).describe("Language of the document"),
  notes: z.string().max(2000).describe("Text shown to the customer below the lines").optional(),
  pricesIncludeVat: z
    .boolean()
    .describe(
      "True when the unit prices are final prices, VAT included, as for private persons. Left out: true when every line is a service whose price includes VAT (get_options), otherwise false",
    )
    .optional(),
  lines: z.array(documentLine).min(1).max(60),
};
/** For quotes that are signed as a contract: what a founder still has to complete. */
async function agreementState(id: string) {
  const [q] = await db.select().from(quotes).where(eq(quotes.id, id));
  if (q.flow !== "contract") return { signedAsContract: false };
  const { blockers, minor } = await draftAgreement(db, q, todayInAmsterdam());
  return {
    signedAsContract: true,
    needsGuardianSignature: minor,
    missingBeforeItCanBeSent: blockers.map((b) => b.key),
  };
}
async function documentValues(v: {
  tradeNameId: string;
  customer: string;
  projectId?: string;
  language: string;
  notes?: string;
  pricesIncludeVat?: boolean;
  lines: z.output<typeof documentLine>[];
}) {
  await refs(v);
  await projectFits(v.projectId, [customerRef(v.customer)]);
  const lines = [];
  const final: boolean[] = [];
  for (const [i, l] of v.lines.entries()) {
    const chosen = await service(l.serviceId, v.tradeNameId);
    final.push(Boolean(chosen?.priceIncludesVat));
    const vatCode = l.vatCode ?? chosen?.vatCode;
    if (!vatCode) throw new UserError("common.required", `lines.${i}.vatCode`);
    lines.push({
      ...l,
      vatCode,
      unitPriceCents: money(l.unitPrice, `lines.${i}.unitPrice`),
    });
  }
  return { ...v, pricesIncludeVat: v.pricesIncludeVat ?? final.every(Boolean), lines };
}

// --- Tools --------------------------------------------------------------------
export const TOOLS: Tool[] = [
  tool({
    name: "get_options",
    title: "Lists to choose from",
    description:
      "Today's date and the ids other tools need: founders, trade names, services, project templates and expense categories. Call this first.",
    input: z.object({}),
    run: async () => {
      const [team, names, serviceRows, templates, categories] = [
        await getTeam(),
        await db.select().from(tradeNames).orderBy(asc(tradeNames.sortOrder)),
        await db
          .select()
          .from(services)
          .where(and(eq(services.active, true), isNull(services.deletedAt)))
          .orderBy(asc(services.sortOrder)),
        await db.select().from(projectTemplates).where(eq(projectTemplates.active, true)),
        await db
          .select()
          .from(expenseCategories)
          .where(eq(expenseCategories.active, true))
          .orderBy(asc(expenseCategories.sortOrder)),
      ];
      return {
        data: {
          today: todayInAmsterdam(),
          founders: team.map((u) => ({ id: u.id, name: u.name ?? u.initials })),
          tradeNames: names.map((n) => ({ id: n.id, name: n.name })),
          services: serviceRows.map((s) => ({
            id: s.id,
            name: localText(s.name, "es"),
            tradeNameId: s.tradeNameId,
            vatCode: s.vatCode,
            price: s.priceCents / 100,
            priceIncludesVat: s.priceIncludesVat,
          })),
          projectTemplates: templates.map((x) => ({
            id: x.id,
            name: x.name,
            tradeNameId: x.tradeNameId,
          })),
          expenseCategories: categories.map((c) => ({ id: c.id, name: localText(c.name, "es") })),
        },
      };
    },
  }),
  tool({
    name: "search",
    title: "Find people, organisations and projects",
    description:
      "Finds contacts, organisations and projects by name. Always search before adding someone, so nobody is added twice.",
    input: z.object({ name: z.string().trim().min(2).max(100) }),
    run: async ({ name }) => {
      const pattern = like(name);
      const people = await db
        .select({
          id: contacts.id,
          firstName: contacts.firstName,
          lastName: contacts.lastName,
          kind: contacts.kind,
          stage: contacts.leadStage,
        })
        .from(contacts)
        .where(
          and(
            isNull(contacts.deletedAt),
            isNull(contacts.anonymisedAt),
            ilike(sql`concat_ws(' ', ${contacts.firstName}, ${contacts.lastName})`, pattern),
          ),
        )
        .orderBy(asc(contacts.firstName))
        .limit(20);
      const orgs = await db
        .select({ id: organisations.id, name: organisations.name })
        .from(organisations)
        .where(
          and(
            isNull(organisations.deletedAt),
            isNull(organisations.anonymisedAt),
            ilike(organisations.name, pattern),
          ),
        )
        .orderBy(asc(organisations.name))
        .limit(20);
      const work = await db
        .select({ id: projects.id, name: projects.name, status: projects.status })
        .from(projects)
        .where(and(isNull(projects.deletedAt), ilike(projects.name, pattern)))
        .orderBy(asc(projects.name))
        .limit(20);
      return {
        data: {
          contacts: people.map((c) => ({
            id: c.id,
            name: fullName(c),
            kind: c.kind,
            leadStage: c.stage,
          })),
          organisations: orgs,
          projects: work,
        },
      };
    },
  }),
  tool({
    name: "get_contact",
    title: "Look at a contact",
    description:
      "A contact's study plans, projects and open tasks. Contact details, date of birth and notes are private: only whether they are filled in is shown.",
    input: z.object({ id: id("the contact") }),
    run: async (v) => {
      await assertRecord("contact", v.id);
      const c = (await getContact(v.id))!;
      const work = await db
        .select({ id: projects.id, name: projects.name, status: projects.status })
        .from(projects)
        .where(and(isNull(projects.deletedAt), eq(projects.customerContactId, v.id)));
      const open = await db
        .select({ id: tasks.id, title: tasks.title, status: tasks.status })
        .from(tasks)
        .where(and(isNull(tasks.deletedAt), eq(tasks.contactId, v.id), ne(tasks.status, "done")))
        .limit(50);
      return {
        data: {
          id: c.id,
          name: fullName(c),
          kind: c.kind,
          leadStage: c.leadStage,
          ownerUserId: c.ownerUserId,
          tradeNameId: c.tradeNameId,
          preferredLanguage: c.preferredLanguage,
          country: c.country,
          school: c.school,
          educationLevel: c.educationLevel,
          targetField: c.targetField,
          targetStartYear: c.targetStartYear,
          source: c.source,
          tags: c.tags,
          someoneElsePays: Boolean(c.payerContactId || c.payerOrganisationId),
          filledInButPrivate: PRIVATE.filter((k) => c[k]),
          projects: work,
          openTasks: open,
          url: url(`/contacts/${c.id}`),
        },
      };
    },
  }),
  tool({
    name: "get_project",
    title: "Look at a project",
    description: "A project with its university applications, deadlines and open tasks.",
    input: z.object({ id: id("the project") }),
    run: async (v) => {
      const p = await getProject(v.id);
      if (!p) throw new UserError("common.notFound");
      const apps = await listApplications(v.id);
      const open = await db
        .select({ id: tasks.id, title: tasks.title, status: tasks.status })
        .from(tasks)
        .where(and(isNull(tasks.deletedAt), eq(tasks.projectId, v.id), ne(tasks.status, "done")))
        .limit(100);
      return {
        data: {
          id: p.project.id,
          name: p.project.name,
          status: p.project.status,
          customer: p.contact
            ? { ref: `contact:${p.contact.id}`, name: fullName(p.contact) }
            : p.organisation && {
                ref: `organisation:${p.organisation.id}`,
                name: p.organisation.name,
              },
          tradeName: p.tradeName.name,
          service: p.service && localText(p.service.name, "es"),
          startDate: p.project.startDate,
          endDate: p.project.endDate,
          ownerUserId: p.project.ownerUserId,
          applications: apps.map((a) => ({
            university: a.university,
            programme: a.programme,
            country: a.country,
            intake: a.intake,
            status: a.status,
            deadlines: a.deadlines.map((d) => ({
              kind: d.kind,
              label: d.label,
              date: d.dueDate,
              time: d.dueTime,
              done: Boolean(d.doneAt),
            })),
          })),
          openTasks: open,
          url: url(`/projects/${p.project.id}`),
        },
      };
    },
  }),
  tool({
    name: "list_tasks",
    title: "List tasks",
    description: "Open tasks, soonest first. Can be narrowed to one founder or a period.",
    input: z.object({
      assigneeId: founder("Whose tasks").optional(),
      from: day("Due from").optional(),
      to: day("Due up to").optional(),
    }),
    run: async (v) => {
      if (v.assigneeId) await founderId(v.assigneeId, "assigneeId");
      const rows = await listTasks({
        scope: v.assigneeId ? "mine" : "all",
        userId: v.assigneeId ?? "",
        from: v.from && check(reqDate, v.from),
        to: v.to && check(reqDate, v.to),
        brand: "all",
        state: "open",
        limit: 200,
      });
      return { data: { tasks: rows.map(taskRow) } };
    },
  }),
  tool({
    name: "list_calendar",
    title: "Look at the calendar",
    description:
      "Tasks, calls with customers, reminders, application deadlines, invoice dates and tax dates between two days (at most 100 days).",
    input: z.object({ from: day("First day"), to: day("Last day") }),
    run: async (v) => {
      const [from, to] = [check(reqDate, v.from), check(reqDate, v.to)];
      if (to < from || diffDays(from, to) > 100)
        throw new UserError("assistants.errors.period", "to");
      const items = await calendarItems(translatorFor("en"), {
        from,
        to,
        plainDocuments: true,
      });
      return {
        data: {
          items: items.map((i) => ({
            date: i.date,
            time: i.time,
            type: i.layer,
            title: i.title,
            // Elsewhere this holds a reminder's notes, or what a customer owes.
            detail: i.layer === "tasks" ? i.detail : undefined,
            done: i.done,
          })),
        },
      };
    },
  }),

  tool({
    name: "create_contact",
    title: "Add a contact",
    description:
      "Adds a person: student, parent, business contact or other. Search first. With lead=true they also go into the sales pipeline as new.",
    write: true,
    input: z.object({
      kind: z.enum(CONTACT_KINDS),
      firstName: short("First name"),
      preferredLanguage: z.enum(DOC_LOCALES).describe("Language to write to them in"),
      lead: z.boolean().describe("Put them in the sales pipeline").default(false),
      ...contactFields,
      organisationId: id("the organisation they work for").optional(),
      tags: z.array(z.string().max(40)).max(30).optional(),
    }),
    run: async (v, me) => {
      await refs({ organisationId: v.organisationId });
      if (v.tradeNameId) await tradeName(v.tradeNameId);
      if (v.ownerUserId) await founderId(v.ownerUserId, "ownerUserId");
      const values = check(contactSchema, { ...v, isLead: v.lead });
      const newId = await saveContact(values, me.userId);
      return saved(`/contacts/${newId}`, { id: newId });
    },
  }),
  tool({
    name: "update_contact",
    title: "Complete a contact",
    description:
      "Changes study plans and other details of a contact, and adds tags. Email, phone, address, date of birth, nationality and notes are only filled in while empty; if they already have a value they stay, and the answer lists them.",
    write: true,
    input: z.object({
      id: id("the contact"),
      ...contactFields,
      addTags: z.array(z.string().max(40)).max(30).optional(),
    }),
    run: async ({ id: contactId, addTags = [], ...patch }, me) => {
      if (!addTags.length) somethingIn(patch);
      if (patch.tradeNameId) await tradeName(patch.tradeNameId);
      if (patch.ownerUserId) await founderId(patch.ownerUserId, "ownerUserId");
      let kept: string[] = [];
      await patchContact(contactId, me.userId, ({ contact: c, tags, certificates }) => {
        kept = PRIVATE.filter((k) => patch[k] !== undefined && c[k]);
        return check(contactSchema, {
          ...c,
          certificates,
          budgetCents: moneyInput(c.budgetCents),
          gdprConsentAt: c.gdprConsentAt && amsterdamParts(c.gdprConsentAt).date,
          isLead: Boolean(c.leadStage),
          ...Object.fromEntries(Object.entries(patch).filter(([k]) => !kept.includes(k))),
          tags: [...tags, ...addTags],
        });
      });
      return saved(`/contacts/${contactId}`, { notChangedBecauseFilledIn: kept });
    },
  }),
  tool({
    name: "create_organisation",
    title: "Add an organisation",
    description: "Adds a school, company or other organisation. Search first.",
    write: true,
    input: z.object({
      name: short("Name"),
      preferredLanguage: z.enum(DOC_LOCALES).describe("Language to write to them in"),
      legalName: short("Legal name").optional(),
      kvkNumber: short("KvK number").optional(),
      vatNumber: short("VAT number").optional(),
      email: short("Email address").optional(),
      phone: short("Phone number").optional(),
      website: short("Website, starting with https://").optional(),
      addressLine1: short("Street and number").optional(),
      postalCode: short("Postal code").optional(),
      city: short("City").optional(),
      country: short("Country").optional(),
      tradeNameId: id("the trade name (get_options)").optional(),
      ownerUserId: founder("Who looks after them").optional(),
      notes: long("Notes").optional(),
      tags: z.array(z.string().max(40)).max(30).optional(),
    }),
    run: async (v, me) => {
      if (v.tradeNameId) await tradeName(v.tradeNameId);
      if (v.ownerUserId) await founderId(v.ownerUserId, "ownerUserId");
      const newId = await saveOrganisation(check(organisationSchema, v), me.userId);
      return saved(`/contacts/organisations/${newId}`, { id: newId });
    },
  }),
  tool({
    name: "create_project",
    title: "Add a project",
    description:
      "Starts a project for a customer. With a template, its tasks and reminders are created too.",
    write: true,
    input: z.object({
      name: short("Name"),
      customer: customerId,
      tradeNameId: id("the trade name (get_options)"),
      ownerUserId: founder("Who runs it"),
      serviceId: id("the service (get_options)").optional(),
      templateId: id("the project template (get_options)").optional(),
      status: z.enum(PROJECT_STATUSES).default("active"),
      startDate: day("Start; today if left out").optional(),
      endDate: day("End").optional(),
      pricingType: z.enum(["fixed", "hourly"]),
      fixedPrice: euros("Fixed price, excluding VAT").optional(),
      hourlyRate: euros("Hourly rate, excluding VAT").optional(),
    }),
    run: async (v, me) => {
      await refs(v);
      await tradeName(v.tradeNameId);
      await service(v.serviceId, v.tradeNameId);
      if (v.templateId) {
        const [x] = await db
          .select()
          .from(projectTemplates)
          .where(and(eq(projectTemplates.id, v.templateId), eq(projectTemplates.active, true)));
        if (!x) throw new UserError("common.invalidField", "templateId");
        if (x.tradeNameId !== v.tradeNameId)
          throw new UserError("assistants.errors.tradeName", "templateId");
      }
      await founderId(v.ownerUserId, "ownerUserId");
      const values = check(projectSchema, {
        ...v,
        fixedPriceCents: money(v.fixedPrice, "fixedPrice"),
        hourlyRateCents: money(v.hourlyRate, "hourlyRate"),
      });
      const newId = await saveProject(values, me.userId);
      return saved(`/projects/${newId}`, { id: newId });
    },
  }),
  tool({
    name: "add_application",
    title: "Add a university application",
    description:
      "Adds an application to a student's project, with its deadlines. Deadlines get reminders by themselves. Only use dates the person gave you or that you checked on the university's own site.",
    write: true,
    input: z.object({
      projectId: id("the student's project"),
      university: short("University"),
      programme: short("Programme"),
      country: short("Country"),
      intake: short('Start, e.g. "2027-09"').optional(),
      numerusFixus: z.boolean().describe("Has a limited number of places").default(false),
      selectionDate: day("Selection day, only with numerus fixus").optional(),
      portal: z.enum(PORTALS),
      status: z.enum(APPLICATION_STATUSES).default("researching"),
      notes: long("Notes").optional(),
      deadlines: z
        .array(
          z.strictObject({
            kind: z.enum(DEADLINE_KINDS),
            label: short("What it is for").optional(),
            dueDate: day("Date"),
            dueTime: clock("Time").optional(),
          }),
        )
        .max(20)
        .default([]),
    }),
    run: async (v, me) => {
      await refs(v);
      await saveApplication(check(applicationSchema, v), me.userId);
      // The application is saved by now; the nightly job catches up if this fails.
      await syncReminders().catch((e) => console.error("reminders not synced", nameOfError(e)));
      return saved(`/projects/${v.projectId}?tab=applications`);
    },
  }),
  tool({
    name: "create_task",
    title: "Add a task",
    description: "Adds a task for one of the founders, who is told about it.",
    write: true,
    input: z.object({
      title: short("What has to be done"),
      assigneeId: founder("Who does it"),
      description: long("Details, as plain text").optional(),
      dueDate: day("Due date").optional(),
      dueTime: clock("Due time").optional(),
      priority: z.enum(TASK_PRIORITIES).default("normal"),
      recurrence: z.enum(RECURRENCES).describe("Repeats; needs a due date").optional(),
      projectId: id("the project it belongs to").optional(),
      contactId: id("the contact it is about").optional(),
      organisationId: id("the organisation it is about").optional(),
      labels: z.array(z.string().max(40)).max(30).optional(),
    }),
    run: async (v, me) => {
      await refs(v);
      await founderId(v.assigneeId, "assigneeId");
      const about = [
        v.contactId && { customerContactId: v.contactId, customerOrganisationId: null },
        v.organisationId && { customerContactId: null, customerOrganisationId: v.organisationId },
      ].filter((x) => Boolean(x)) as CustomerRef[];
      if (about.length) await projectFits(v.projectId, about);
      const values = check(taskSchema, {
        ...v,
        description: v.description && paragraphs(v.description),
      });
      const newId = await saveTask(values, me.userId);
      return saved(`/tasks/${newId}`, { id: newId });
    },
  }),
  tool({
    name: "update_task",
    title: "Change a task",
    description:
      "Changes a task or marks it done. Only send what changes. To add information, use comment_on_task.",
    write: true,
    input: z.object({
      id: id("the task"),
      title: short("What has to be done").optional(),
      assigneeId: founder("Who does it").optional(),
      dueDate: day("Due date").optional(),
      dueTime: clock("Due time").optional(),
      priority: z.enum(TASK_PRIORITIES).optional(),
      status: z.enum(TASK_STATUSES).optional(),
    }),
    run: async ({ id: taskId, ...patch }, me) => {
      somethingIn(patch);
      const before = await getTask(taskId);
      if (!before) throw new UserError("common.notFound");
      if (patch.assigneeId) await founderId(patch.assigneeId, "assigneeId");
      const values = check(taskSchema, {
        ...before,
        recurrence: recurrenceOf(before.recurrenceRule),
        ...patch,
      });
      await saveTask(
        values,
        me.userId,
        (Object.keys(patch) as (keyof typeof patch)[]).filter((k) => patch[k] !== undefined),
      );
      return saved(`/tasks/${taskId}`);
    },
  }),
  tool({
    name: "comment_on_task",
    title: "Comment on a task",
    description: "Adds a comment to a task. The founders following it are told.",
    write: true,
    input: z.object({ id: id("the task"), comment: long("The comment, as plain text") }),
    run: async (v, me) => {
      await addComment(v.id, check(reqText(5000), v.comment), me.userId);
      return saved(`/tasks/${v.id}`);
    },
  }),
  tool({
    name: "log_activity",
    title: "Log a note, call or meeting",
    description:
      "Adds a note, call or meeting to the history of a contact, organisation or project (exactly one). Nothing is sent to anyone.",
    write: true,
    input: z.object({
      type: z.enum(["note", "call", "meeting"]),
      title: z.string().max(200).describe("One-line summary"),
      details: long("Details").optional(),
      date: day("When it happened; today if left out").optional(),
      contactId: id("the contact").optional(),
      organisationId: id("the organisation").optional(),
      projectId: id("the project").optional(),
    }),
    run: async (v, me) => {
      if ([v.contactId, v.organisationId, v.projectId].filter(Boolean).length !== 1)
        throw new UserError("assistants.errors.oneSubject");
      await refs(v);
      const values = check(noteSchema, { ...v, body: v.details, occurredOn: v.date });
      await addActivity(values, me.userId);
      return saved(
        v.contactId
          ? `/contacts/${v.contactId}`
          : v.organisationId
            ? `/contacts/organisations/${v.organisationId}`
            : `/projects/${v.projectId}`,
      );
    },
  }),
  tool({
    name: "add_reminder",
    title: "Add a reminder",
    description: "Reminds one founder, or both, at a date and time.",
    write: true,
    input: z.object({
      title: short("What to be reminded of"),
      date: day("Date"),
      time: clock("Time").default("09:00"),
      founderId: founder("Who to remind; both if left out").optional(),
      notes: z.string().max(2000).describe("Details").optional(),
      contactId: id("the contact it is about").optional(),
      projectId: id("the project it is about").optional(),
    }),
    run: async (v, me) => {
      await refs(v);
      if (v.founderId) await founderId(v.founderId, "founderId");
      const about = v.projectId
        ? { entityType: "project", entityId: v.projectId, href: `/projects/${v.projectId}` }
        : v.contactId
          ? { entityType: "contact", entityId: v.contactId, href: `/contacts/${v.contactId}` }
          : {};
      const date = check(reqDate, v.date);
      await saveReminder(
        {
          id: null,
          title: check(reqText(200), v.title),
          notes: check(optText(2000), v.notes),
          date,
          time: check(reqTime, v.time),
          userId: v.founderId ?? null,
          ...about,
        },
        me.userId,
      );
      return saved("/calendar");
    },
  }),
  tool({
    name: "log_hours",
    title: "Log hours",
    description:
      "Logs hours a founder worked. Hours count for the tax office's hours criterion: only log what the person tells you, never an estimate of your own.",
    write: true,
    input: z.object({
      founderId: founder("Who worked"),
      date: day("Day"),
      minutes: z.number().int().min(1).max(1440).describe("Minutes worked"),
      activity: z.enum(ACTIVITIES),
      projectId: id("the project").optional(),
      customer: customerId.optional(),
      billable: z.enum(BILLABLE).default("auto"),
      notes: z.string().max(2000).describe("What was done").optional(),
    }),
    run: async (v, me) => {
      await refs(v);
      const userId = await founderId(v.founderId, "founderId");
      if (v.date > todayInAmsterdam()) throw new UserError("assistants.errors.future", "date");
      const duration = `${v.minutes}m`;
      await saveEntry(check(entrySchema, { ...v, userId, duration }), me.userId);
      return saved(`/time/entries?period=${v.date.slice(0, 7)}`);
    },
  }),
  tool({
    name: "add_expense",
    title: "Add an expense",
    description:
      "Adds an expense to the company book. The receipt itself is added by a founder in the app. Take the amount and VAT from the receipt; if you don't know them, ask.",
    write: true,
    input: z.object({
      supplier: z.string().max(200),
      date: day("Date on the receipt"),
      categoryId: id("the expense category (get_options)"),
      total: euros("Total including VAT; negative for a refund"),
      vatCode: z.enum(VAT_CODES).describe("VAT on the receipt"),
      vatAmount: euros("VAT on the receipt; worked out from the total if left out").optional(),
      paidBy: z
        .string()
        .describe('"company", or the id of the founder who paid it and gets it back'),
      paymentMethod: z.enum(PAYMENT_METHODS).optional(),
      tradeNameId: id("the trade name; leave out if shared").optional(),
      projectId: id("the project").optional(),
      description: z.string().max(500).optional(),
      notes: z.string().max(2000).optional(),
    }),
    run: async (v, me) => {
      await refs(v);
      if (v.tradeNameId) await tradeName(v.tradeNameId);
      if (v.paidBy !== "company") await founderId(v.paidBy, "paidBy");
      const [category] = await db
        .select()
        .from(expenseCategories)
        .where(and(eq(expenseCategories.id, v.categoryId), eq(expenseCategories.active, true)));
      if (!category) throw new UserError("common.invalidField", "categoryId");
      const { id: newId, duplicate } = await saveExpense(
        check(expenseSchema, {
          ...v,
          amountInclCents: money(v.total, "total"),
          vatAmountCents: money(v.vatAmount, "vatAmount"),
        }),
        me.userId,
      );
      return saved(`/book/expenses/${newId}`, {
        id: newId,
        receiptMissing: true,
        ...(duplicate ? { warning: "Same supplier, date and amount as another expense" } : {}),
      });
    },
  }),
  tool({
    name: "add_trip",
    title: "Add a business trip",
    description: "Adds kilometres a founder drove for work with their own car.",
    write: true,
    input: z.object({
      founderId: founder("Who drove"),
      date: day("Day"),
      from: z.string().max(200).describe("Where the trip started"),
      to: z.string().max(200).describe("Where it went"),
      km: z.number().positive().max(5000).describe("Kilometres one way"),
      roundTrip: z.boolean().describe("There and back: the kilometres count twice"),
      purpose: short("What for"),
      projectId: id("the project").optional(),
    }),
    run: async (v, me) => {
      await refs(v);
      const userId = await founderId(v.founderId, "founderId");
      if (v.date > todayInAmsterdam()) throw new UserError("assistants.errors.future", "date");
      await saveMileage(
        check(mileageSchema, { ...v, userId, fromLocation: v.from, toLocation: v.to }),
        me.userId,
      );
      return saved("/book/mileage");
    },
  }),
  tool({
    name: "draft_quote",
    title: "Prepare a quote",
    description:
      "Prepares a draft quote. It isn't sent and has no number: a founder checks it and sends it from the app.",
    write: true,
    input: z.object({
      ...documentFields,
      validUntil: day("Valid until; 30 days if left out").optional(),
      introText: z.string().max(2000).describe("Text above the lines").optional(),
      includes: z
        .string()
        .max(5000)
        .describe(
          "Contracts only: what the service includes, one item per line. Left out: the catalogue's text",
        )
        .optional(),
      excludes: z
        .string()
        .max(5000)
        .describe("Contracts only: what it does not include")
        .optional(),
      guardianContactId: id(
        "the parent or legal guardian who also signs when the student is a minor; left out: whoever pays for the student",
      ).optional(),
      payments: z
        .array(
          z.strictObject({
            label: z.string().max(120),
            amount: euros("Amount of this payment, VAT included"),
            when: z.enum(PAYMENT_TRIGGERS),
            date: day("Only when `when` is date").optional(),
            milestone: z.string().max(200).describe("Only when `when` is other").optional(),
          }),
        )
        .max(24)
        .describe(
          "Contracts only. Must add up to the total. Left out: half at the start, half when the application is sent",
        )
        .optional(),
    }),
    run: async (v, me) => {
      await tradeName(v.tradeNameId);
      const values = check(quoteSchema, {
        ...(await documentValues(v)),
        validUntil: v.validUntil ?? addDays(todayInAmsterdam(), 30),
        includesText: v.includes,
        excludesText: v.excludes,
        guardianContactId: v.guardianContactId,
        payments: v.payments?.map((p) => ({
          label: p.label,
          amountCents: String(p.amount),
          trigger: p.when,
          dueDate: p.date ?? "",
          milestone: p.milestone ?? "",
        })),
      });
      const newId = await saveQuote(values, me.userId);
      return saved(`/invoices/quotes/${newId}`, {
        id: newId,
        status: "draft, not sent",
        ...(await agreementState(newId)),
      });
    },
  }),
  tool({
    name: "draft_invoice",
    title: "Prepare an invoice",
    description:
      "Prepares a draft invoice. If someone else pays for this customer (a parent, a company), it is made out to them; the answer says who. It isn't issued or sent and has no number: a founder checks it and issues it from the app.",
    write: true,
    input: z.object({
      ...documentFields,
      serviceDateFrom: day("First day of the work").optional(),
      serviceDateTo: day("Last day of the work").optional(),
      paymentTermsDays: z
        .number()
        .int()
        .min(0)
        .max(120)
        .describe("Days to pay; the trade name's usual term if left out")
        .optional(),
    }),
    run: async (v, me) => {
      const brand = await tradeName(v.tradeNameId);
      const document = await documentValues(v);
      // As everywhere in the app: a parent or company who pays gets the invoice.
      const payer = await billTo(db, customerRef(v.customer));
      const values = check(invoiceSchema, {
        ...document,
        customer: customerKey(payer),
        paymentTermsDays: v.paymentTermsDays ?? brand.paymentTermsDays,
      });
      const newId = await saveInvoice(values, me.userId);
      return saved(`/invoices/${newId}`, {
        id: newId,
        status: "draft, not issued",
        billedTo: (await readParty(db, payer)).fields.name,
      });
    },
  }),
];

const nameOfError = (e: unknown) => (e instanceof Error ? e.name : "error");

export type ToolResult =
  { ok: true; data: Record<string, unknown>; href?: string } | { ok: false; error: string };

/** Runs a tool for an assistant, and keeps a line of what it added. */
export async function runTool(t: Tool, args: unknown, me: Assistant): Promise<ToolResult> {
  if (t.write && !me.canWrite) return { ok: false, error: "This assistant may only look." };
  try {
    // Postgres can't store it, and nobody types it.
    if (JSON.stringify(args ?? {}).includes("\\u0000")) throw new UserError("common.invalidField");
    const input = t.input.safeParse(args ?? {});
    if (!input.success)
      return {
        ok: false,
        error: input.error.issues
          .slice(0, 5)
          .map((i) => [i.path.join("."), i.message].filter(Boolean).join(": "))
          .join("; "),
      };
    const { data, href } = await t.run(input.data as never, me);
    if (t.write)
      await db
        .insert(assistantActions)
        .values({ assistantId: me.id, tool: t.name, href })
        // It is saved already: saying otherwise would make the assistant add it twice.
        .catch((e) => console.error("assistant action not logged", nameOfError(e)));
    return { ok: true, data, href };
  } catch (e) {
    if (!(e instanceof UserError)) throw e;
    const say = translatorFor("en");
    const message = say.has(e.message) ? say(e.message, e.values) : say("common.invalidField");
    return { ok: false, error: e.field ? `${e.field}: ${message}` : message };
  }
}

/** The door every assistant's call comes through: counted, run, and never an exception. */
export async function callTool(t: Tool, args: unknown, me: Assistant): Promise<ToolResult> {
  if (!(await rateLimit(`mcp:${t.write ? "write" : "read"}:${me.id}`, 300, 3600)))
    return { ok: false, error: "Too many requests this hour. Try again later." };
  try {
    return await runTool(t, args, me);
  } catch (e) {
    console.error(`assistant tool ${t.name} failed`, nameOfError(e));
    return {
      ok: false,
      error: "Something went wrong on our side. Nothing may have been saved.",
    };
  }
}
