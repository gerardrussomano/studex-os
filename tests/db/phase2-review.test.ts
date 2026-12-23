import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq, like } from "drizzle-orm";
import { freshDb } from "./setup";
import { db } from "@/lib/db";
import * as s from "@/db/schema";
import { DEFAULT_TAX_RULES } from "@/lib/tax-calendar/default-rules";
import { calendarItems, nextDeadline, overdueDeadlines } from "@/lib/calendar/service";
import { importContacts } from "@/lib/crm/import";
import { contactSchema } from "@/lib/crm/schemas";
import { deleteContact, getContact, moveLead, saveContact } from "@/lib/crm/service";
import { runDaily } from "@/lib/cron/daily";
import { translatorFor } from "@/lib/i18n/translator";
import {
  createProject,
  deleteApplication,
  deleteProject,
  getTemplate,
  saveApplication,
  saveProject,
  saveTemplate,
  toggleDeadline,
} from "@/lib/projects/service";
import {
  listReminders,
  reopenReminder,
  completeReminder,
  saveReminder,
  sendDueReminders,
  setTaxEventDone,
  syncReminders,
} from "@/lib/reminders/service";
import { listAssessments, saveAssessment } from "@/lib/settings/tax-service";
import { taskSchema } from "@/lib/tasks/schemas";
import { getTask, listTasks, saveTask } from "@/lib/tasks/service";

let ctx: Awaited<ReturnType<typeof freshDb>>;
let ana: string;
let marc: string;
let studex: string;
const t = translatorFor("es");
const TODAY = "2027-01-12";

const person = (over: Record<string, unknown> = {}) =>
  saveContact(
    contactSchema.parse({ kind: "student", firstName: "Lu", preferredLanguage: "es", ...over }),
    ana,
  );
const item = (title: string, over: Record<string, unknown> = {}) => ({
  id: null as string | null,
  type: "task" as const,
  title,
  anchor: "project_start" as const,
  offsetDays: 1,
  assignTo: "owner" as const,
  priority: "normal" as const,
  description: null,
  ...over,
});
const template = (items: ReturnType<typeof item>[], over: Record<string, unknown> = {}) => ({
  id: null as string | null,
  name: "Plan",
  tradeNameId: studex,
  serviceId: null as string | null,
  description: null,
  active: true,
  items,
  ...over,
});
const application = (projectId: string, over: Record<string, unknown> = {}) => ({
  id: null as string | null,
  projectId,
  university: "UvA",
  programme: "Psychology",
  country: "NL",
  intake: null,
  numerusFixus: false,
  selectionDate: null as string | null,
  portal: "studielink" as const,
  status: "preparing" as const,
  notes: null,
  deadlines: [] as {
    id: string | null;
    label: string | null;
    kind: "application";
    dueDate: string;
    dueTime: string | null;
  }[],
  ...over,
});
const due = (dueDate: string) => ({
  id: null,
  label: null,
  kind: "application" as const,
  dueDate,
  dueTime: null,
});
async function project(over: Record<string, unknown> = {}) {
  const contactId = await person();
  const id = await db.transaction((tx) =>
    createProject(
      tx,
      {
        name: "Lu",
        tradeNameId: studex,
        customerContactId: contactId,
        ownerUserId: ana,
        startDate: TODAY,
        ...over,
      },
      ana,
    ),
  );
  return { id, contactId };
}
const projectForm = (id: string, contactId: string, over: Record<string, unknown> = {}) => ({
  id,
  name: "Lu",
  customer: { customerContactId: contactId, customerOrganisationId: null },
  tradeNameId: studex,
  serviceId: null as string | null,
  templateId: null as string | null,
  status: "active" as const,
  startDate: TODAY,
  endDate: null,
  ownerUserId: ana,
  pricingType: "fixed" as const,
  fixedPriceCents: null,
  hourlyRateCents: null,
  ...over,
});
const titles = async (projectId: string) =>
  (await listTasks({ scope: "all", userId: ana, projectId })).map((x) => x.title).sort();
const remindersOf = (entityId: string) =>
  db.select().from(s.reminders).where(eq(s.reminders.entityId, entityId));

beforeAll(async () => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.useFakeTimers({ now: new Date(`${TODAY}T09:00:00Z`), toFake: ["Date"] });
  ctx = await freshDb();
  const users = await db
    .insert(s.users)
    .values([
      { email: "ana@studex.test", name: "Ana Martín", initials: "AM", isPartner: true },
      { email: "marc@studex.test", name: "Marc Puig", initials: "MP", isPartner: true },
    ])
    .returning();
  [ana, marc] = users.map((u) => u.id);
  const [tn] = await db
    .insert(s.tradeNames)
    .values({
      slug: "studex",
      name: "Studex",
      brand: "studex",
      invoicePrefix: "STX",
      creditNotePrefix: "STX-CN",
      quotePrefix: "STX-Q",
    })
    .returning();
  studex = tn.id;
  await db
    .insert(s.company)
    .values({ id: 1, legalName: "X", legalForm: "vof", startDate: "2027-01-11" });
  await db.insert(s.taxRules).values(DEFAULT_TAX_RULES);
});
afterAll(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await ctx.sql.end();
});

describe("tax deadlines", () => {
  it("undoing 'done' brings back the reminders that are still ahead", async () => {
    await syncReminders(TODAY);
    const [q1] = await db
      .select()
      .from(s.taxEvents)
      .where(and(eq(s.taxEvents.ruleCode, "vat_return"), eq(s.taxEvents.periodKey, "2027-Q1")));
    await setTaxEventDone(q1.id, true, ana);
    expect((await remindersOf(q1.id)).every((r) => r.status === "done")).toBe(true);
    await setTaxEventDone(q1.id, false, ana);
    await syncReminders(TODAY);
    const rows = await remindersOf(q1.id);
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.status === "pending")).toBe(true);
  });
  it("editing a provisional assessment keeps its instalments and their 'done' marks", async () => {
    const letter = {
      id: null as string | null,
      year: 2027,
      taxType: "income_tax" as const,
      userId: ana,
      reference: null,
      note: null as string | null,
      instalments: [
        { id: null as string | null, dueDate: "2027-02-28", amountCents: 10000 },
        { id: null as string | null, dueDate: "2027-03-31", amountCents: 10000 },
      ],
    };
    await saveAssessment(letter, ana);
    await syncReminders(TODAY);
    const events = () =>
      db.select().from(s.taxEvents).where(eq(s.taxEvents.ruleCode, "provisional_assessment"));
    const feb = (await events()).find((e) => e.dueDate === "2027-02-28")!;
    await setTaxEventDone(feb.id, true, ana);
    const [saved] = await listAssessments();
    await saveAssessment(
      {
        ...letter,
        id: saved.id,
        note: "Carta",
        instalments: saved.instalments.map((i) => ({
          id: i.id,
          dueDate: i.dueDate,
          amountCents: i.amountCents,
        })),
      },
      ana,
    );
    await syncReminders(TODAY);
    const after = await events();
    expect(after).toHaveLength(2);
    expect(after.find((e) => e.id === feb.id)!.doneAt).not.toBeNull();
  });
  it("an unfiled return stays visible after its date", async () => {
    const items = await overdueDeadlines(t, "2027-05-03");
    expect(items.map((i) => i.title)).toContain("Declaración y pago del IVA, T1 2027");
    // The oldest open one first: here, the instalment of the letter above.
    expect((await nextDeadline(t, "2027-05-03", "all", true))!.date).toBe("2027-03-31");
  });
});

describe("templates", () => {
  it("editing a template neither duplicates nor adds steps in projects that already use it", async () => {
    const templateId = await saveTemplate(template([item("A"), item("B")]), ana);
    const p = await project({ templateId });
    const before = (await getTemplate(templateId))!;
    await saveTemplate(
      template([item("NEW"), ...before.items.map((i) => item(i.title, { id: i.id }))], {
        id: templateId,
      }),
      ana,
    );
    const after = (await getTemplate(templateId))!;
    expect(after.items.map((i) => i.title)).toEqual(["NEW", "A", "B"]);
    expect(after.items.slice(1).map((i) => i.id)).toEqual(before.items.map((i) => i.id));
    await saveApplication(application(p.id), ana);
    await saveProject(projectForm(p.id, p.contactId, { templateId }), ana);
    expect(await titles(p.id)).toEqual(["A", "B"]);
    expect(await titles((await project({ templateId })).id)).toEqual(["A", "B", "NEW"]);
  });
  it("choosing the service later creates its template's tasks", async () => {
    const [service] = await db
      .insert(s.services)
      .values({ tradeNameId: studex, code: "x1", name: { es: "Plan" } })
      .returning();
    await saveTemplate(template([item("Del servicio")], { serviceId: service.id }), ana);
    const p = await project();
    expect(await titles(p.id)).toEqual([]);
    await saveProject(projectForm(p.id, p.contactId, { serviceId: service.id }), ana);
    expect(await titles(p.id)).toEqual(["Del servicio"]);
  });
  it("tells the other person, once per project, about the tasks they got", async () => {
    const templateId = await saveTemplate(
      template([item("Uno", { assignTo: "other" }), item("Dos", { assignTo: "both" })]),
      ana,
    );
    const contactId = await person();
    await saveProject(
      { ...projectForm("", contactId, { templateId, name: "Proyecto Nou" }), id: null },
      ana,
    );
    const got = (await db.select().from(s.notifications)).filter((n) =>
      n.title.includes("Proyecto Nou"),
    );
    expect(got.map((n) => n.userId)).toEqual([marc]);
    expect(got[0].title).toContain("2");
  });
});

describe("student reminders", () => {
  it("name the deadline's date, not the reminder's", async () => {
    const p = await project();
    await saveApplication(application(p.id, { deadlines: [due("2027-01-26")] }), ana);
    await syncReminders(TODAY);
    const [d] = await db.select().from(s.applicationDeadlines);
    expect((await listReminders(t, {})).find((r) => r.entityId === d.id)!.deadline).toBe(
      "2027-01-26",
    );
    await sendDueReminders(new Date(`${TODAY}T09:00:00Z`));
    const [n] = (await db.select().from(s.notifications)).filter((x) => x.title.includes("UvA"));
    expect(n.body).toContain("26 de enero de 2027");

    // Once done (or gone) nothing about it is left open…
    await toggleDeadline(d.id, true);
    await syncReminders(TODAY);
    expect(
      (await remindersOf(d.id)).filter((r) => ["pending", "sent", "snoozed"].includes(r.status)),
    ).toHaveLength(0);
    // …and undoing it brings back what is still ahead.
    await toggleDeadline(d.id, false);
    await syncReminders(TODAY);
    expect((await remindersOf(d.id)).filter((r) => r.status === "pending").length).toBeGreaterThan(
      0,
    );
    const [app] = await db.select().from(s.applications).where(eq(s.applications.projectId, p.id));
    await deleteApplication(app.id, ana);
    await syncReminders(TODAY);
    expect((await remindersOf(d.id)).filter((r) => r.status === "pending")).toHaveLength(0);
  });
  it("a numerus fixus selection date gets reminders; without numerus fixus the date is dropped", async () => {
    const p = await project();
    await saveApplication(
      application(p.id, { university: "VU", numerusFixus: true, selectionDate: "2027-03-01" }),
      ana,
    );
    await syncReminders(TODAY);
    const [app] = await db.select().from(s.applications).where(eq(s.applications.projectId, p.id));
    expect((await remindersOf(app.id)).length).toBeGreaterThan(0);
    await saveApplication(
      application(p.id, {
        id: app.id,
        university: "VU",
        numerusFixus: false,
        selectionDate: "2027-03-01",
      }),
      ana,
    );
    await syncReminders(TODAY);
    expect((await remindersOf(app.id)).filter((r) => r.status === "pending")).toHaveLength(0);
    expect(
      await calendarItems(t, { from: "2027-03-01", to: "2027-03-01", layers: ["student"] }),
    ).toHaveLength(0);
  });
  it("deleting one project keeps the student's document expiries", async () => {
    const p = await project();
    const other = await db.transaction((tx) =>
      createProject(
        tx,
        { name: "Dos", tradeNameId: studex, customerContactId: p.contactId, ownerUserId: ana },
        ana,
      ),
    );
    await db
      .update(s.studentDocuments)
      .set({ expiresOn: "2027-06-15" })
      .where(
        and(eq(s.studentDocuments.contactId, p.contactId), eq(s.studentDocuments.type, "passport")),
      );
    await deleteProject(p.id, ana);
    const items = await calendarItems(t, {
      from: "2027-06-15",
      to: "2027-06-15",
      layers: ["student"],
    });
    expect(items).toHaveLength(1);
    expect(items[0].href).toBe(`/contacts/${p.contactId}`);
    expect(other).toBeTruthy();
  });
});

describe("reminders of your own", () => {
  const own = (over: Record<string, unknown> = {}) => ({
    id: null,
    title: "Llamar",
    notes: null,
    date: TODAY,
    time: "17:00",
    userId: ana,
    ...over,
  });
  const status = async (title: string) =>
    (await db.select().from(s.reminders).where(eq(s.reminders.title, title)))[0].status;
  it("go out around their time, and the last run of the day sends the rest", async () => {
    await saveReminder(own(), ana);
    await saveReminder(own({ title: "Noche", time: "22:30" }), ana);
    await sendDueReminders(new Date(`${TODAY}T10:00:00Z`));
    expect(await status("Llamar")).toBe("pending");
    await sendDueReminders(new Date(`${TODAY}T15:20:00Z`));
    expect(await status("Llamar")).toBe("sent");
    expect(await status("Noche")).toBe("pending");
    await sendDueReminders(new Date(`${TODAY}T18:10:00Z`));
    expect(await status("Noche")).toBe("sent");
  });
  it("one that fails to deliver stays open for the next run and doesn't block the others", async () => {
    await saveReminder(own({ title: "Falla", time: "08:00", userId: null }), ana);
    await saveReminder(own({ title: "Va bien", time: "08:01", userId: null }), ana);
    const deliver = vi.fn(async (n: { values: Record<string, string | number> }) => {
      if (n.values.title === "Falla") throw new Error("db down");
    });
    await expect(sendDueReminders(new Date(`${TODAY}T10:00:00Z`), deliver)).rejects.toThrow();
    expect(await status("Falla")).toBe("pending");
    expect(await status("Va bien")).toBe("sent");
    await sendDueReminders(new Date(`${TODAY}T11:00:00Z`));
    expect(await status("Falla")).toBe("sent");
  });
  it("'done' can be undone", async () => {
    await saveReminder(own({ title: "Undo", date: "2027-02-01" }), ana);
    const [r] = await db.select().from(s.reminders).where(eq(s.reminders.title, "Undo"));
    await completeReminder(r.id, ana);
    await reopenReminder(r.id);
    expect(await status("Undo")).toBe("pending");
  });
  it("a deleted contact takes its reminders along", async () => {
    const id = await person();
    await saveReminder(own({ title: "Borrado", entityType: "contact", entityId: id }), ana);
    await deleteContact(id, ana);
    expect(await status("Borrado")).toBe("cancelled");
  });
});

describe("tasks", () => {
  it("the board query is not crowded out by old finished tasks", async () => {
    await db.insert(s.tasks).values(
      Array.from({ length: 320 }, (_, i) => ({
        title: `Vieja ${i}`,
        assigneeId: ana,
        creatorId: ana,
        status: "done" as const,
        dueAt: new Date("2026-06-01T10:00:00Z"),
        completedAt: new Date("2026-06-01T10:00:00Z"),
      })),
    );
    await saveTask(taskSchema.parse({ title: "Abierta", assigneeId: ana }), ana);
    const rows = await listTasks({
      scope: "mine",
      userId: ana,
      state: "recent",
      doneSince: "2026-12-29",
    });
    expect(rows.map((r) => r.title)).toContain("Abierta");
    expect(rows.some((r) => r.title.startsWith("Vieja"))).toBe(false);
  });
  it("editing a title keeps the intended day of a month-end task", async () => {
    const [x] = await db
      .insert(s.tasks)
      .values({
        title: "Cierre",
        assigneeId: ana,
        creatorId: ana,
        dueAt: new Date("2027-02-28T11:00:00Z"),
        recurrenceRule: "FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=31",
      })
      .returning();
    const form = { id: x.id, title: "Cierre de mes", assigneeId: ana, recurrence: "monthly" };
    await saveTask(taskSchema.parse({ ...form, dueDate: "2027-02-28" }), ana);
    expect((await getTask(x.id))!.recurrenceRule).toContain("BYMONTHDAY=31");
    await saveTask(taskSchema.parse({ ...form, dueDate: "2027-02-15" }), ana);
    expect((await getTask(x.id))!.recurrenceRule).toContain("BYMONTHDAY=15");
  });
});

describe("customers", () => {
  it("winning a returning customer opens a new project when the old one is finished", async () => {
    const id = await person({ firstName: "Vuelve", isLead: true });
    const first = await moveLead({ id, stage: "won", reason: null }, ana);
    expect(first.created).toBe(true);
    await db
      .update(s.projects)
      .set({ status: "completed" })
      .where(eq(s.projects.id, first.projectId!));
    await moveLead({ id, stage: "new", reason: null }, ana);
    const second = await moveLead({ id, stage: "won", reason: null }, ana);
    expect(second.created).toBe(true);
    expect(second.projectId).not.toBe(first.projectId);
    await moveLead({ id, stage: "new", reason: null }, ana);
    expect(await moveLead({ id, stage: "won", reason: null }, ana)).toEqual({
      projectId: second.projectId,
      created: false,
    });
  });
  it("a won business contact is billed through their organisation", async () => {
    const [org] = await db.insert(s.organisations).values({ name: "Forn Puig" }).returning();
    const id = await person({ kind: "business", isLead: true, organisationId: org.id });
    const { projectId } = await moveLead({ id, stage: "won", reason: null }, ana);
    const [p] = await db.select().from(s.projects).where(eq(s.projects.id, projectId!));
    expect([p.customerOrganisationId, p.customerContactId]).toEqual([org.id, null]);
  });
  it("can't be deleted while they pay for someone or have a paused project", async () => {
    const mother = await person({ firstName: "Mare", kind: "parent" });
    await person({ firstName: "Filla", payerContactId: mother });
    await expect(deleteContact(mother, ana)).rejects.toThrow("crm.errors.isPayer");
    const p = await project({ status: "on_hold" });
    await expect(deleteContact(p.contactId, ana)).rejects.toThrow("crm.errors.hasProjects");
  });
});

describe("contact import", () => {
  const byName = async (firstName: string) =>
    getContact(
      (await db.select().from(s.contacts).where(eq(s.contacts.firstName, firstName)))[0].id,
    );
  it("keeps the stage, so an export can be imported back", async () => {
    const res = await importContacts(
      "firstName,leadStage,lostReason\nGuanyat,won,\nPerdut,lost,Precio\nMal,rarisimo,",
      false,
      ana,
    );
    expect(res.created).toBe(2);
    expect(res.errors.map((e) => [e.line, e.field])).toEqual([[4, "leadStage"]]);
    expect(await byName("Guanyat")).toMatchObject({ leadStage: "won" });
    expect(await byName("Perdut")).toMatchObject({ leadStage: "lost", lostReason: "Precio" });
  });
  it("understands labels in Spanish and Catalan, whatever the case or accents", async () => {
    const res = await importContacts(
      "Nom;Tipus;Idioma;Origen;Data de naixement;Pressupost\nOna;Estudiant;Català;Instagram;31/12/2008;2.500\nPep;ESTUDIANTE;espanol;recomendación;;",
      false,
      ana,
    );
    expect(res.errors).toEqual([]);
    expect(res.unknownColumns).toEqual([]);
    expect(await byName("Ona")).toMatchObject({
      kind: "student",
      preferredLanguage: "ca",
      source: "instagram",
      dateOfBirth: "2008-12-31",
      budgetCents: 250000,
    });
    expect(await byName("Pep")).toMatchObject({ preferredLanguage: "es", source: "referral" });
  });
  it("says so when a file is too long, and saves nothing", async () => {
    const res = await importContacts(
      ["firstName", ...Array.from({ length: 1001 }, (_, i) => `Masiva${i}`)].join("\n"),
      false,
      ana,
    );
    expect(res).toMatchObject({ ready: 0, created: 0 });
    expect(res.errors[0].message).toBe("crm.import.tooMany");
    expect(
      await db.select().from(s.contacts).where(like(s.contacts.firstName, "Masiva%")),
    ).toHaveLength(0);
  });
});

describe("cron hours", () => {
  it("a later digest hour delays the digest only, not the reminders", async () => {
    await db
      .insert(s.settings)
      .values({ key: "digest.schedule", value: { dailyHour: 9, weeklyWeekday: 1 } })
      .onConflictDoUpdate({
        target: s.settings.key,
        set: { value: { dailyHour: 9, weeklyWeekday: 1 } },
      });
    await saveReminder(
      { id: null, title: "Temprano", notes: null, date: "2027-01-13", time: "08:00", userId: ana },
      ana,
    );
    const digests = async () =>
      (await db.select().from(s.emailLog)).filter((m) => m.templateKey === "digest.daily").length;
    await runDaily(new Date("2027-01-13T07:10:00Z")); // 08:10
    const [r] = await db.select().from(s.reminders).where(eq(s.reminders.title, "Temprano"));
    expect(r.status).toBe("sent");
    expect(await digests()).toBe(0);
    await runDaily(new Date("2027-01-13T08:10:00Z")); // 09:10
    expect(await digests()).toBe(2);
    await runDaily(new Date("2027-01-13T13:10:00Z"));
    expect(await digests()).toBe(2);
  });
});
