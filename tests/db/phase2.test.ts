import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq, isNull } from "drizzle-orm";
import { freshDb } from "./setup";
import { db } from "@/lib/db";
import * as s from "@/db/schema";
import { DEFAULT_TAX_RULES } from "@/lib/tax-calendar/default-rules";
import { contactSchema } from "@/lib/crm/schemas";
import { getContact, listContacts, moveLead, saveContact, timeline } from "@/lib/crm/service";
import { listApplications, saveApplication, saveTemplate } from "@/lib/projects/service";
import {
  addComment,
  getTask,
  listTasks,
  reassignTask,
  saveTask,
  setTaskStatus,
} from "@/lib/tasks/service";
import { taskSchema } from "@/lib/tasks/schemas";
import { calendarItems, nextDeadline } from "@/lib/calendar/service";
import {
  completeReminder,
  listReminders,
  saveReminder,
  sendDueReminders,
  snoozeReminder,
  syncReminders,
} from "@/lib/reminders/service";
import { regenerateFeed, renderFeed } from "@/lib/calendar/feeds";
import { runDaily } from "@/lib/cron/daily";
import { translatorFor } from "@/lib/i18n/translator";

let ctx: Awaited<ReturnType<typeof freshDb>>;
let ana: string;
let marc: string;
let studex: string;
const t = translatorFor("es");

function contact(over: Record<string, unknown> = {}) {
  return contactSchema.parse({
    kind: "student",
    firstName: "Lucía",
    lastName: "Ferrer",
    preferredLanguage: "es",
    phoneIsWhatsapp: true,
    isLead: true,
    tags: "psicología, sept 2027",
    ...over,
  });
}
const task = (over: Record<string, unknown> = {}) =>
  taskSchema.parse({ title: "Revisar carta", assigneeId: ana, ...over });

beforeAll(async () => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  ctx = await freshDb();
  const users = await db
    .insert(s.users)
    .values([
      { email: "ana@studex.test", name: "Ana Martín", initials: "AM" },
      { email: "marc@studex.test", name: "Marc Puig", initials: "MP", locale: "ca" },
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
  vi.restoreAllMocks();
  await ctx.sql.end();
});

describe("contacts", () => {
  it("saves tags, certificates and consent, audits, and finds by accent-insensitive-free text", async () => {
    const id = await saveContact(
      contact({
        gdprConsentAt: "2027-01-12",
        certificates: [{ type: "ielts", score: "7.0", takenOn: "2026-11-02" }],
      }),
      ana,
    );
    const c = (await getContact(id))!;
    expect(c.tags).toEqual(["psicología", "sept 2027"]);
    expect(c.certificates[0].score).toBe("7.0");
    expect(c.leadStage).toBe("new");
    expect((await listContacts({ q: "lucía fer" })).total).toBe(1);
    expect((await listContacts({ q: "%" })).total).toBe(0);
    expect((await listContacts({ tag: "psicología", stage: "new" })).total).toBe(1);
    const log = await db.select().from(s.auditLog).where(eq(s.auditLog.entityId, id));
    expect(log.map((l) => l.action)).toEqual(["create"]);
  });
  it("editing a lead keeps its stage", async () => {
    const id = await saveContact(contact({ firstName: "Pau" }), ana);
    await moveLead({ id, stage: "call_done", reason: null }, ana);
    await saveContact(contact({ id, firstName: "Pau", lastName: "Soler" }), ana);
    expect((await getContact(id))!.leadStage).toBe("call_done");
  });
});

describe("pipeline → customer and project", () => {
  it("won creates one project with checklist, template tasks and reminders, only once", async () => {
    const id = await saveContact(
      contact({ firstName: "Marta", targetStartYear: "2027", tradeNameId: studex }),
      ana,
    );
    const first = await moveLead({ id, stage: "won", reason: null }, ana);
    expect(first.projectId).toBeTruthy();
    await moveLead({ id, stage: "proposal_sent", reason: null }, ana);
    const second = await moveLead({ id, stage: "won", reason: null }, ana);
    expect(second.projectId).toBe(first.projectId);
    expect((await getContact(id))!.customerSince).not.toBeNull();
    const docs = await db
      .select()
      .from(s.studentDocuments)
      .where(eq(s.studentDocuments.contactId, id));
    expect(docs).toHaveLength(7);
    expect(
      (await timeline({ contactId: id })).filter((x) => x.type === "stage_change"),
    ).toHaveLength(4);
  });
});

describe("project templates", () => {
  it("dates are relative; a task waiting for the first deadline is dated once it exists", async () => {
    const templateId = await saveTemplate(
      {
        id: null,
        name: "Plan completo",
        tradeNameId: studex,
        serviceId: null,
        description: null,
        active: true,
        items: [
          {
            id: null,
            type: "task",
            title: "Llamada inicial",
            anchor: "project_start",
            offsetDays: 3,
            assignTo: "owner",
            priority: "high",
            description: null,
          },
          {
            id: null,
            type: "task",
            title: "Enviar solicitud",
            anchor: "first_deadline",
            offsetDays: -14,
            assignTo: "both",
            priority: "normal",
            description: null,
          },
          {
            id: null,
            type: "reminder",
            title: "Alojamiento",
            anchor: "target_intake",
            offsetDays: -90,
            assignTo: "both",
            priority: "normal",
            description: null,
          },
        ],
      },
      ana,
    );
    const student = await saveContact(
      contact({ firstName: "Júlia", targetStartYear: "2027" }),
      ana,
    );
    const { createProject } = await import("@/lib/projects/service");
    const projectId = await db.transaction((tx) =>
      createProject(
        tx,
        {
          name: "Júlia",
          tradeNameId: studex,
          customerContactId: student,
          ownerUserId: ana,
          templateId,
          startDate: "2027-01-20",
        },
        ana,
      ),
    );
    let rows = await listTasks({ scope: "all", userId: ana, projectId });
    expect(rows.find((r) => r.title === "Llamada inicial")!.dueDate).toBe("2027-01-23");
    expect(rows.filter((r) => r.title === "Enviar solicitud").map((r) => r.dueDate)).toEqual([
      null,
      null,
    ]);
    const [rem] = await db.select().from(s.reminders).where(eq(s.reminders.entityId, projectId));
    expect(rem.remindAt.toISOString()).toBe("2027-06-03T06:00:00.000Z");

    await saveApplication(
      {
        id: null,
        projectId,
        university: "Universiteit Utrecht",
        programme: "Psychology",
        country: "NL",
        intake: null,
        numerusFixus: true,
        selectionDate: "2027-02-20",
        portal: "studielink",
        status: "preparing",
        notes: null,
        deadlines: [
          { id: null, label: null, kind: "application", dueDate: "2027-01-31", dueTime: null },
        ],
      },
      ana,
    );
    rows = await listTasks({ scope: "all", userId: ana, projectId });
    expect(rows).toHaveLength(3);
    expect(rows.filter((r) => r.title === "Enviar solicitud").map((r) => r.dueDate)).toEqual([
      "2027-01-17",
      "2027-01-17",
    ]);
    expect((await listApplications(projectId))[0].deadlines).toHaveLength(1);

    const items = await calendarItems(t, {
      from: "2027-01-01",
      to: "2027-02-28",
      layers: ["student"],
    });
    expect(items.map((i) => i.date)).toEqual(["2027-01-31", "2027-02-20"]);
  });
});

describe("tasks and delegation", () => {
  it("delegating notifies the other person in-app and by email, and keeps the history", async () => {
    const id = await saveTask(task({ assigneeId: marc }), ana);
    const n = await db.select().from(s.notifications).where(eq(s.notifications.userId, marc));
    expect(n.at(-1)).toMatchObject({ type: "task.delegated", href: `/tasks/${id}` });
    const mail = await db.select().from(s.emailLog).where(eq(s.emailLog.to, "marc@studex.test"));
    expect(mail.at(-1)!.status).toBe("sent");
    expect((await listTasks({ scope: "delegated", userId: ana })).map((x) => x.id)).toContain(id);
    await reassignTask(id, ana, marc);
    await reassignTask(id, marc, ana);
    expect((await getTask(id))!.assignments).toHaveLength(3);
  });
  it("the creator hears about comments and completion, not about their own", async () => {
    const id = await saveTask(task({ title: "Pedir notas", assigneeId: marc }), ana);
    await addComment(id, "Hecho mañana", marc);
    await setTaskStatus(id, "done", marc);
    const types = (
      await db
        .select()
        .from(s.notifications)
        .where(and(eq(s.notifications.userId, ana), eq(s.notifications.href, `/tasks/${id}`)))
    ).map((x) => x.type);
    expect(types.sort()).toEqual(["task.commented", "task.completed"]);
  });
  it("completing a recurring task creates exactly one next occurrence", async () => {
    const id = await saveTask(
      task({ title: "Factura gestoría", dueDate: "2099-01-31", recurrence: "monthly" }),
      ana,
    );
    await setTaskStatus(id, "done", ana);
    await setTaskStatus(id, "todo", ana);
    await setTaskStatus(id, "done", ana);
    const next = await db.select().from(s.tasks).where(eq(s.tasks.recurrenceParentId, id));
    expect(next).toHaveLength(1);
    expect((await getTask(next[0].id))!.dueDate).toBe("2099-02-28");
  });
  it("stores only safe HTML", async () => {
    const id = await saveTask(
      task({
        description:
          '<p onclick="x()">Hola <script>alert(1)</script><a href="javascript:x">y</a></p>',
      }),
      ana,
    );
    expect((await getTask(id))!.description).toBe(
      '<p>Hola <a rel="noopener noreferrer" target="_blank">y</a></p>',
    );
  });
});

describe("tax calendar, reminders, feed", () => {
  it("sync is idempotent, one income-tax event per vof partner, reminders before the working day", async () => {
    await syncReminders("2027-01-12");
    const count = (await db.select().from(s.taxEvents)).length;
    const rem = (await db.select().from(s.reminders)).length;
    await syncReminders("2027-01-12");
    expect((await db.select().from(s.taxEvents)).length).toBe(count);
    expect((await db.select().from(s.reminders)).length).toBe(rem);
    const income = await db
      .select()
      .from(s.taxEvents)
      .where(and(eq(s.taxEvents.ruleCode, "income_tax"), eq(s.taxEvents.periodKey, "2027")));
    expect(income.map((e) => e.userId).sort()).toEqual([ana, marc].sort());
    const keys = (await db.select().from(s.reminders))
      .filter((r) => r.sourceKey?.startsWith("tax:vat_return:2027-Q2"))
      .map((r) => r.remindAt.toISOString().slice(0, 10));
    expect(keys.sort()).toEqual(["2027-07-09", "2027-07-23", "2027-07-28"]);
  });
  it("switching off a rule removes its open events", async () => {
    await db
      .update(s.taxRules)
      .set({ enabled: false })
      .where(eq(s.taxRules.code, "internal_reconcile"));
    await syncReminders("2027-01-12");
    expect(
      await db.select().from(s.taxEvents).where(eq(s.taxEvents.ruleCode, "internal_reconcile")),
    ).toHaveLength(0);
    await db
      .update(s.taxRules)
      .set({ enabled: true })
      .where(eq(s.taxRules.code, "internal_reconcile"));
    await syncReminders("2027-01-12");
  });
  it("the next official deadline skips internal routines", async () => {
    const d = await nextDeadline(t, "2027-04-01", "all", true);
    expect(d).toMatchObject({
      date: "2027-04-30",
      official: true,
      title: "Declaración y pago del IVA, T1 2027",
    });
  });
  it("due reminders go out once, to both or to one", async () => {
    await saveReminder(
      {
        id: null,
        title: "Llamar a DUO",
        notes: null,
        date: "2027-01-13",
        time: "15:00",
        userId: marc,
      },
      ana,
    );
    const at = new Date("2027-01-13T13:30:00Z");
    expect(await sendDueReminders(at)).toBeGreaterThan(0);
    expect(await sendDueReminders(at)).toBe(0);
    const got = (
      await db.select().from(s.notifications).where(eq(s.notifications.type, "reminder.due"))
    ).filter((n) => n.title.includes("DUO"));
    expect(got.map((n) => n.userId)).toEqual([marc]);
  });
  it("snooze and done", async () => {
    await saveReminder(
      { id: null, title: "Seguro", notes: null, date: "2027-01-13", time: "09:00", userId: null },
      ana,
    );
    const find = async () =>
      (await listReminders(t, { userId: ana })).find((r) => r.title === "Seguro")!;
    await snoozeReminder((await find()).id, 3);
    expect((await find()).status).toBe("snoozed");
    await completeReminder((await find()).id, ana);
    expect(
      (await listReminders(t, { userId: ana, open: true })).some((r) => r.title === "Seguro"),
    ).toBe(false);
  });
  it("the iCal feed works with its secret address only, and a new address revokes the old", async () => {
    const url = await regenerateFeed(ana, ["tasks", "tax"]);
    const token = url.split("/").pop()!;
    const body = (await renderFeed(token))!;
    expect(body.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    await regenerateFeed(ana, ["tax"]);
    expect(await renderFeed(token)).toBeNull();
    expect(await renderFeed("x".repeat(43))).toBeNull();
    const open = await db.select().from(s.calendarFeeds).where(isNull(s.calendarFeeds.revokedAt));
    expect(open).toHaveLength(1);
    expect(JSON.stringify(open)).not.toContain(token);
  });
});

describe("morning cron", () => {
  it("sends no digest before 08:00 in Amsterdam, then one even if called twice", async () => {
    expect((await runDaily(new Date("2027-01-18T05:30:00Z"))).status).toBe("too_early");
    await runDaily(new Date("2027-01-18T06:30:00Z"));
    const sent = async () =>
      (await db.select().from(s.emailLog)).filter((m) => m.templateKey?.startsWith("digest."))
        .length;
    expect(await sent()).toBe(0);
    await runDaily(new Date("2027-01-18T07:10:00Z"));
    expect(await sent()).toBe(4); // Monday: daily + weekly, two people
    await runDaily(new Date("2027-01-18T07:40:00Z"));
    expect(await sent()).toBe(4);
  });
});
