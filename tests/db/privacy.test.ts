import { randomUUID } from "node:crypto";
import { strFromU8, unzipSync } from "fflate";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as s from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import {
  addActivity,
  customerOptions,
  deleteContact,
  listContacts,
  moveLead,
} from "@/lib/crm/service";
import { addDays } from "@/lib/dates";
import { db } from "@/lib/db";
import { addVersion, assertRecord, readFileContent, saveFile } from "@/lib/files/service";
import { storage } from "@/lib/files/storage";
import { todayInAmsterdam } from "@/lib/format";
import { translatorFor } from "@/lib/i18n/translator";
import { invoicePdf, issueInvoice } from "@/lib/invoices/issue";
import { recordPayment } from "@/lib/invoices/payments";
import { invoiceSchema } from "@/lib/invoices/schemas";
import { saveInvoice } from "@/lib/invoices/service";
import { anonymiseContact } from "@/lib/privacy/anonymise";
import { fullExport } from "@/lib/privacy/full-export";
import { personExport } from "@/lib/privacy/person";
import { freshDb } from "./setup";

let ctx: Awaited<ReturnType<typeof freshDb>>;
let ana: string, studex: string, lucia: string, project: string, invoice: string;
let passport: typeof s.files.$inferSelect;
const today = todayInAmsterdam();
const t = translatorFor("es");
const unzip = async (zip: ReadableStream<Uint8Array>) =>
  unzipSync(new Uint8Array(await new Response(zip).arrayBuffer()));
const text = (z: Record<string, Uint8Array>, path: string) => strFromU8(z[path]);

const callWith = (
  contactId: string,
  o: Partial<typeof s.calls.$inferInsert> = {},
): typeof s.calls.$inferInsert => ({
  contactId,
  tradeNameId: studex,
  userId: ana,
  language: "es",
  startsAt: new Date("2026-03-02T09:00:00Z"),
  endsAt: new Date("2026-03-02T09:30:00Z"),
  toEmail: "lucia@example.test",
  ccEmail: "rosa.ferrer@example.test",
  meetUrl: "https://meet.google.com/lucia",
  status: "booked",
  googleCalendarId: "cal",
  googleEventId: randomUUID().replace(/-/g, ""),
  ...o,
});
const toCome = { startsAt: new Date("2099-01-01T09:00Z"), endsAt: new Date("2099-01-01T10:00Z") };

beforeAll(async () => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  ctx = await freshDb();
  [{ id: ana }] = await db.insert(s.users).values({ email: "ana@studex.test" }).returning();
  [{ id: studex }] = await db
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
  await db.insert(s.company).values({
    id: 1,
    legalName: "Studex vof",
    legalForm: "vof",
    kvkNumber: "12345678",
    vatNumber: "NL123456789B01",
    addressLine1: "Damrak 1",
    postalCode: "1012 LG",
    city: "Ámsterdam",
    iban: "NL20INGB0001234567",
  });
  [{ id: lucia }] = await db
    .insert(s.contacts)
    .values({
      kind: "student",
      firstName: "Lucía",
      lastName: "Ferrer",
      email: "lucia@example.test",
      phone: "+34600111222",
      dateOfBirth: "2008-05-05",
      addressLine1: "Carrer Major 1",
      postalCode: "17001",
      city: "Girona",
      notes: "Tiene una beca",
      gdprConsentAt: new Date(),
    })
    .returning();
  [{ id: project }] = await db
    .insert(s.projects)
    .values({
      name: "Plan completo de Lucía Ferrer",
      tradeNameId: studex,
      ownerUserId: ana,
      customerContactId: lucia,
      notes: "Lucía quiere psicología",
    })
    .returning();
  const [doc] = await db
    .insert(s.studentDocuments)
    .values({ contactId: lucia, projectId: project, type: "passport", notes: "Ferrer" })
    .returning();
  passport = await saveFile({
    name: "pasaporte-lucia.pdf",
    data: new TextEncoder().encode("%PDF-pasaporte"),
    contentType: "application/pdf",
    entityType: "student_document",
    entityId: doc.id,
    userId: ana,
  });
  await db.insert(s.applications).values({
    projectId: project,
    studentContactId: lucia,
    university: "UvA",
    programme: "Psicología",
    notes: "Lucía duda",
  });
  const [task] = await db
    .insert(s.tasks)
    .values({
      title: "Llamar a Lucía",
      description: "<p>Madre: Rosa</p>",
      projectId: project,
      assigneeId: ana,
      creatorId: ana,
    })
    .returning();
  await db
    .insert(s.taskComments)
    .values({ taskId: task.id, authorId: ana, body: "Lucía no contesta" });
  const [claude] = await db
    .insert(s.assistants)
    .values({ userId: ana, kind: "claude", name: "Claude", createdBy: ana } as never)
    .returning();
  const chat = { assistantId: claude.id, userId: ana, status: "done" as const };
  await db.insert(s.officeJobs).values([
    { ...chat, request: "¿Qué le falta a Ferrer?", reply: "El pasaporte." },
    {
      ...chat,
      request: "Apunta que llame mañana",
      links: [{ tool: "create_task", href: `/projects/${project}?task=${task.id}` }],
    },
    { ...chat, request: "¿Qué tengo hoy?", reply: "Nada." },
  ]);
  await db.insert(s.activities).values({ type: "note", contactId: lucia, title: "Llamada" });
  await db.insert(s.timeEntries).values({
    userId: ana,
    date: today,
    durationMinutes: 60,
    projectId: project,
    notes: "Carta de Lucía Ferrer",
  });
  await db.insert(s.reminders).values({
    title: "Escribir a Lucía",
    remindAt: new Date(),
    entityType: "contact",
    entityId: lucia,
  });
  await db.insert(s.notifications).values({
    userId: ana,
    type: "task.delegated",
    title: "Llamar a Lucía",
    href: `/tasks/${task.id}`,
  });
  await db.insert(s.emailLog).values([
    { to: "Lucia@example.test", subject: "Hola, Lucía", status: "sent" },
    // To one of us: before notifications said what they were about, and since.
    {
      to: "ana@studex.test",
      subject: "Tarea: Lucía Ferrer",
      templateKey: "notification.task.delegated",
    },
    {
      to: "ana@studex.test",
      subject: "Llamar a Lucía",
      templateKey: "notification.task.delegated",
      entityType: "notification",
      entityId: task.id,
    },
    // Someone else with the same first name.
    {
      to: "ana@studex.test",
      subject: "Lucía Otero ha pagado",
      templateKey: "notification.task.delegated",
    },
  ]);
  // A call that took place, and its email with a copy to somebody else.
  const [call] = await db.insert(s.calls).values(callWith(lucia)).returning();
  await db.insert(s.emailLog).values({
    to: "lucia@example.test",
    cc: "rosa.ferrer@example.test",
    subject: "Tu llamada, Lucía",
    status: "sent",
    templateKey: "call_booked",
    entityType: "call",
    entityId: call.id,
  });
  await addVersion(passport.id, {
    name: "pasaporte-lucia.pdf",
    data: new TextEncoder().encode("%PDF-renovado"),
    declaredType: "application/pdf",
    userId: ana,
  });
  await recordAudit({
    userId: ana,
    action: "update",
    entityType: "contact",
    entityId: lucia,
    before: { email: "a@b.c" },
    after: { email: "lucia@example.test" },
  });
  invoice = await saveInvoice(
    invoiceSchema.parse({
      tradeNameId: studex,
      customer: `contact:${lucia}`,
      language: "es",
      serviceDateFrom: today,
      paymentTermsDays: "14",
      lines: [
        {
          id: "",
          serviceId: "",
          description: "Plan",
          quantity: "1",
          unitPriceCents: "1000",
          vatCode: "standard_21",
        },
      ],
    }),
    ana,
  );
});
afterAll(() => ctx.sql.end());

describe("a person's data", () => {
  it("comes out whole: every record as JSON, and the files", async () => {
    const z = await unzip(await personExport(t, lucia, ana));
    const data = JSON.parse(text(z, "datos.json"));
    expect(data.contact).toMatchObject({ email: "lucia@example.test", dateOfBirth: "2008-05-05" });
    expect(data.applications).toHaveLength(1);
    expect(data.studentDocuments).toHaveLength(1);
    expect(data.projects[0].name).toBe("Plan completo de Lucía Ferrer");
    expect(data.tasks[0].comments).toHaveLength(1);
    expect(data.emails).toHaveLength(3);
    expect(data.calls).toMatchObject([
      { startsAt: "2026-03-02T09:00:00.000Z", toEmail: "lucia@example.test" },
    ]);
    expect(JSON.stringify(data)).not.toContain("Otero");
    expect(data.reminders).toHaveLength(1);
    // By what it saved, not by name: others share it.
    expect(data.assistantChats).toMatchObject([{ request: "Apunta que llame mañana" }]);
    expect(text(z, "archivos/pasaporte-lucia.pdf")).toBe("%PDF-renovado");
    expect(text(z, "archivos/v1-pasaporte-lucia.pdf")).toBe("%PDF-pasaporte");
    const [log] = await db.select().from(s.auditLog).where(eq(s.auditLog.action, "export"));
    expect(log).toMatchObject({ entityType: "contact", entityId: lucia, before: null });
  });
});

describe("the full export", () => {
  it("has every table as JSON and CSV, and every file, but no secrets", async () => {
    await db.insert(s.calendarFeeds).values({ userId: ana, tokenHash: "secreto-1", layers: [] });
    await db.insert(s.accounts).values({
      userId: ana,
      type: "oidc",
      provider: "google",
      providerAccountId: "1",
      access_token: "secreto-2",
    });
    await db.insert(s.googleCalendar).values({
      email: "studex@gmail.test",
      calendarId: "cal",
      refreshToken: "secreto-3",
    });
    const z = await unzip(await fullExport(ana));
    expect(Object.keys(z)).not.toContain("json/google_calendar.json");
    await db.delete(s.googleCalendar);
    const paths = Object.keys(z);
    expect(JSON.parse(text(z, "json/contacts.json"))[0].email).toBe("lucia@example.test");
    expect(text(z, "csv/contacts.csv")).toContain("lucia@example.test");
    expect(paths).toEqual(expect.arrayContaining(["json/invoices.json", "csv/time_entries.csv"]));
    const stored = paths.filter((p) => p.startsWith(`archivos/${passport.id}`));
    expect(stored.map((p) => text(z, p))).toContain("%PDF-renovado");
    const all = paths.filter((p) => !p.startsWith("archivos/")).map((p) => text(z, p));
    expect(all.some((x) => x.includes("secreto-"))).toBe(false);
  });
});

describe("anonymising a person", () => {
  it("waits while there is something to finish with them", async () => {
    await expect(anonymiseContact(lucia, ana)).rejects.toThrow("crm.errors.hasProjects");
    await db.update(s.projects).set({ status: "completed" }).where(eq(s.projects.id, project));
    await expect(anonymiseContact(lucia, ana)).rejects.toThrow("privacy.errors.drafts");
    await issueInvoice(invoice, ana);
    await expect(anonymiseContact(lucia, ana)).rejects.toThrow("privacy.errors.unpaid");
    const [inv] = await db.select().from(s.invoices).where(eq(s.invoices.id, invoice));
    await db.transaction((tx) =>
      recordPayment(
        tx,
        {
          invoiceId: invoice,
          amountCents: inv.totalInclCents,
          date: today,
          method: "bank_transfer",
        },
        ana,
      ),
    );
    const [child] = await db
      .insert(s.contacts)
      .values({ firstName: "Pau", payerContactId: lucia })
      .returning();
    await expect(anonymiseContact(lucia, ana)).rejects.toThrow("crm.errors.isPayer");
    await db.delete(s.contacts).where(eq(s.contacts.id, child.id));
    const [call] = await db.insert(s.calls).values(callWith(lucia, toCome)).returning();
    await expect(anonymiseContact(lucia, ana)).rejects.toThrow("crm.errors.hasCalls");
    await expect(deleteContact(lucia, ana)).rejects.toThrow("crm.errors.hasCalls");
    await db.update(s.calls).set({ status: "cancelled" }).where(eq(s.calls.id, call.id));
  });

  it("leaves nothing that says who it was, except the invoices", async () => {
    await invoicePdf(invoice);
    const [cost] = await db
      .insert(s.expenses)
      .values({
        date: addDays(today, -1),
        supplier: "NS",
        description: "Tren con Lucía",
        amountInclCents: 1000,
        vatCode: "standard_21",
        vatAmountCents: 174,
        categoryId: (
          await db
            .insert(s.expenseCategories)
            .values({ code: "travel", name: { es: "Viajes" } })
            .returning()
        )[0].id,
        projectId: project,
      })
      .returning();
    await recordAudit({
      userId: ana,
      action: "create",
      entityType: "expense",
      entityId: cost.id,
      before: null,
      after: { description: "Tren con Lucía" },
    });
    await anonymiseContact(lucia, ana);
    const mails = await db.select().from(s.emailLog);
    expect(mails.map((m) => m.subject)).toContain("Lucía Otero ha pagado");
    expect(mails.filter((m) => m.to === "ana@studex.test")).toHaveLength(3);
    const [c] = await db.select().from(s.contacts).where(eq(s.contacts.id, lucia));
    expect(c).toMatchObject({ lastName: null, email: null, phone: null, dateOfBirth: null });
    expect(c.anonymisedAt).not.toBeNull();
    expect(await readFileContent(passport.id)).toBeNull();
    expect(await storage().get(passport.blobPathname)).toBeNull();

    // The invoice and its PDF are as they were.
    const [inv] = await db.select().from(s.invoices).where(eq(s.invoices.id, invoice));
    expect(inv.customerSnapshot?.name).toBe("Lucía Ferrer");
    expect(await readFileContent(inv.pdfFileId!)).not.toBeNull();
    // The hours still count.
    const [hours] = await db.select().from(s.timeEntries);
    expect(hours).toMatchObject({ durationMinutes: 60 });

    // The calls go from Google too; until then the row only says which event.
    const calls = await db.select().from(s.calls);
    expect(calls).toHaveLength(2);
    for (const k of calls)
      expect(k).toMatchObject({
        status: "erased",
        googleTodo: "remove",
        toEmail: null,
        ccEmail: null,
        meetUrl: null,
      });

    // Nowhere else in the database.
    const tables = await ctx.sql<{ table_name: string }[]>`
      select table_name from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'`;
    const found: string[] = [];
    for (const { table_name } of tables) {
      const rows = await ctx.sql.unsafe(`select to_jsonb(x)::text as row from "${table_name}" x`);
      if (
        rows.some(
          (r) => !r.row.includes("Otero") && /luc[ií]a|ferrer|\+34600111222|Rosa/i.test(r.row),
        )
      )
        found.push(table_name);
    }
    expect((await db.select().from(s.officeJobs)).map((j) => j.request)).toEqual([
      "¿Qué tengo hoy?",
    ]);
    // The audit trail of the invoice itself goes with the invoice.
    expect(found.sort()).toEqual(["audit_log", "invoices"]);
    const trail = await db.select().from(s.auditLog);
    const naming = trail.filter((a) => /luc[ií]a/i.test(JSON.stringify([a.before, a.after])));
    expect(new Set(naming.map((a) => a.entityType))).toEqual(new Set(["invoice"]));
    expect(trail.some((a) => a.action === "anonymise" && a.entityId === lucia)).toBe(true);
  });

  it("happens once, and the person leaves the lists", async () => {
    await expect(anonymiseContact(lucia, ana)).rejects.toThrow("common.notFound");
    const list = await listContacts({ brand: "all", page: 1 } as never);
    expect(list.rows.map((r) => r.id)).not.toContain(lucia);
    expect(JSON.stringify(await customerOptions())).not.toContain(lucia);
  });

  it("takes nothing new about them", async () => {
    await expect(assertRecord("contact", lucia)).rejects.toThrow("common.notFound");
    await expect(moveLead({ id: lucia, stage: "won", reason: null }, ana)).rejects.toThrow(
      "common.notFound",
    );
    const note = { contactId: lucia, organisationId: null, projectId: null, type: "note" as const };
    await expect(
      addActivity({ ...note, title: "x", body: null, occurredOn: null }, ana),
    ).rejects.toThrow("common.notFound");
  });

  it("keeps the audit log append-only for everything else", async () => {
    await expect(db.delete(s.auditLog)).rejects.toThrow();
    await expect(db.update(s.auditLog).set({ before: null, after: null })).rejects.toThrow();
    await expect(
      db.transaction(async (tx) => {
        await tx.execute("set local studex.anonymise = 'on'");
        await tx.update(s.auditLog).set({ userId: null, before: null, after: null });
      }),
    ).rejects.toThrow();
  });
});

describe("somebody who only got a copy", () => {
  it("disappears from the emails and calls of the other person, who stays as they are", async () => {
    const [rosa] = await db
      .insert(s.contacts)
      .values({ kind: "parent", firstName: "Rosa", lastName: "Vila", email: "rosa@example.test" })
      .returning();
    const [pau] = await db
      .insert(s.contacts)
      .values({ kind: "student", firstName: "Pau", lastName: "Soler", email: "pau@example.test" })
      .returning();
    const [mail] = await db
      .insert(s.emailLog)
      .values({
        to: "pau@example.test",
        cc: "Rosa@example.test",
        subject: "Documentos de Pau",
        status: "sent",
        entityType: "contact",
        entityId: pau.id,
      })
      .returning();
    const [line] = await db
      .insert(s.activities)
      .values({
        type: "email",
        contactId: pau.id,
        title: "Documentos de Pau",
        body: "pau@example.test, rosa@example.test\n\nHola, Pau",
        refTable: "email_log",
        refId: mail.id,
      })
      .returning();
    const [call] = await db
      .insert(s.calls)
      .values(callWith(pau.id, { toEmail: "pau@example.test", ccEmail: "rosa@example.test" }))
      .returning();
    await anonymiseContact(rosa.id, ana);
    const [after] = await db.select().from(s.emailLog).where(eq(s.emailLog.id, mail.id));
    expect(after).toMatchObject({ to: "pau@example.test", subject: "Documentos de Pau" });
    expect(after.cc).toMatch(/^Anónimo/);
    const [activity] = await db.select().from(s.activities).where(eq(s.activities.id, line.id));
    expect(activity.body).toMatch(/^pau@example\.test, Anónimo \w+\n\nHola, Pau$/);
    const [k] = await db.select().from(s.calls).where(eq(s.calls.id, call.id));
    expect(k).toMatchObject({ status: "booked", toEmail: "pau@example.test", ccEmail: null });
  });
});
