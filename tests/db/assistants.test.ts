import { createHash } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import * as s from "@/db/schema";
import {
  addAssistant,
  answerUrl,
  approve,
  type Assistant,
  authenticate,
  createKey,
  exchangeCode,
  isClient,
  listAssistants,
  mcpUrl,
  readAuthorizeRequest,
  recentActions,
  refresh,
  registerClient,
  removeAssistant,
  setCanWrite,
} from "@/lib/assistants/service";
import { runTool, TOOLS } from "@/lib/assistants/tools";
import { db } from "@/lib/db";
import { exportedTables } from "@/lib/privacy/full-export";
import { freshDb } from "./setup";

vi.mock("next-auth", () => ({ default: () => ({}) }));
vi.mock("@/lib/auth", () => ({ auth: async () => null }));

let ctx: Awaited<ReturnType<typeof freshDb>>;
let ana: string, marc: string, tn: string, serviceId: string, category: string;
let me: Assistant;
const call = (name: string, args: Record<string, unknown> = {}, who = me) =>
  runTool(
    TOOLS.find((t) => t.name === name)!,
    args,
    who,
  );
const ok = async (name: string, args: Record<string, unknown> = {}) => {
  const r = await call(name, args);
  if (!r.ok) throw new Error(`${name}: ${r.error}`);
  return r.data as Record<string, never> & { id: string };
};
const newAssistant = async (name: string, canWrite = true): Promise<Assistant> => {
  const id = await db.transaction((tx) =>
    addAssistant(tx, { kind: "claude", name, canWrite }, ana),
  );
  const [a] = await db.select().from(s.assistants).where(eq(s.assistants.id, id));
  return { id, userId: a.userId, name, kind: "claude", canWrite, founderId: ana };
};

beforeAll(async () => {
  ctx = await freshDb();
  [ana, marc] = (
    await db
      .insert(s.users)
      .values([
        { email: "ana@studex.test", name: "Ana" },
        { email: "marc@studex.test", name: "Marc" },
      ])
      .returning()
  ).map((u) => u.id);
  [{ id: tn }] = await db
    .insert(s.tradeNames)
    .values({
      name: "Studex",
      slug: "studex",
      brand: "studex",
      invoicePrefix: "STX",
      creditNotePrefix: "STX-CN",
      quotePrefix: "STX-Q",
    } as never)
    .returning();
  [{ id: serviceId }] = await db
    .insert(s.services)
    .values({ tradeNameId: tn, name: { es: "Plan" }, vatCode: "standard_21" } as never)
    .returning();
  [{ id: category }] = await db
    .insert(s.expenseCategories)
    .values({ name: { es: "Software" }, code: "software" } as never)
    .returning();
  await db.insert(s.company).values({ id: 1, legalName: "Studex" } as never);
  me = await newAssistant("Claude");
});
afterAll(async () => {
  await ctx.sql.end();
});

describe("signing in", () => {
  const verifier = "v".repeat(50);
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const redirect = "https://claude.ai/api/mcp/auth_callback";
  let clientId: string;
  const params = (o: Record<string, string | undefined> = {}) => ({
    client_id: clientId,
    redirect_uri: redirect,
    response_type: "code",
    code_challenge: challenge,
    code_challenge_method: "S256",
    state: "s1",
    resource: mcpUrl(),
    ...o,
  });
  const grant = async () => {
    const asked = (await readAuthorizeRequest(params()))!;
    const url = new URL(await approve(asked.request, { assistantId: me.id }, ana));
    return url.searchParams.get("code")!;
  };
  const swap = (code: string, o: Record<string, string> = {}) =>
    exchangeCode({ code, clientId, redirectUri: redirect, verifier, ...o });
  const bearer = (t: string) => authenticate(`Bearer ${t}`);

  beforeEach(async () => {
    clientId ??= (await registerClient({ name: "Claude", redirectUris: [redirect] })).id;
  });

  it.each([
    ["an unknown app", { client_id: "00000000-0000-4000-8000-000000000000" }],
    ["another address", { redirect_uri: "https://evil.example/cb" }],
    ["no PKCE", { code_challenge: undefined }],
    ["plain PKCE", { code_challenge_method: "plain" }],
    ["another answer type", { response_type: "token" }],
    ["another server's token", { resource: "https://other.example/mcp" }],
  ])("refuses %s", async (_n, o) => {
    expect(await readAuthorizeRequest(params(o))).toBeNull();
  });

  it("answers with state and who answers", async () => {
    const { request } = (await readAuthorizeRequest(params()))!;
    const u = new URL(answerUrl(request, { error: "access_denied" }));
    expect(u.origin + u.pathname).toBe(redirect);
    expect(Object.fromEntries(u.searchParams)).toEqual({
      error: "access_denied",
      iss: "http://localhost:3000",
      state: "s1",
    });
  });

  it("approval → code → tokens → in", async () => {
    const t = (await swap(await grant()))!;
    expect(t).toMatchObject({ token_type: "Bearer", expires_in: 3600 });
    expect(await bearer(t.access_token)).toMatchObject({ id: me.id, name: "Claude" });
    // The refresh token and the code open nothing by themselves.
    expect(await bearer(t.refresh_token)).toBeNull();
    const stored = await db.select().from(s.assistantTokens);
    expect(JSON.stringify(stored)).not.toContain(t.access_token);
  });

  it("a code works once, with its own app, address and verifier", async () => {
    expect(await swap(await grant(), { verifier: "x".repeat(50) })).toBeNull();
    expect(await swap(await grant(), { redirectUri: "https://claude.ai/other" })).toBeNull();
    const other = await registerClient({ name: "X", redirectUris: [redirect] });
    expect(await swap(await grant(), { clientId: other.id })).toBeNull();
    const code = await grant();
    const t = (await swap(code))!;
    expect(await swap(code)).toBeNull();
    // Someone else had the code: what came from it stops too.
    expect(await bearer(t.access_token)).toBeNull();
  });

  it("a code that comes back after it expired also ends the connection", async () => {
    const code = await grant();
    const t = (await swap(code))!;
    await db.execute(
      sql`update assistant_tokens set expires_at = now() - interval '1 minute' where kind = 'code'`,
    );
    expect(await swap(code)).toBeNull();
    expect(await bearer(t.access_token)).toBeNull();
  });

  it("a wrong verifier burns the code", async () => {
    const code = await grant();
    expect(await swap(code, { verifier: "x".repeat(50) })).toBeNull();
    expect(await swap(code)).toBeNull();
  });

  it("refresh tokens rotate; an old one ends the grant", async () => {
    const a = (await swap(await grant()))!;
    const b = (await refresh({ token: a.refresh_token, clientId }))!;
    expect(await bearer(b.access_token)).not.toBeNull();
    // A lost answer may be asked for again straight away…
    expect(await refresh({ token: a.refresh_token, clientId })).not.toBeNull();
    // …but not later.
    await db.execute(
      sql`update assistant_tokens set used_at = used_at - interval '5 minutes' where used_at is not null`,
    );
    expect(await refresh({ token: a.refresh_token, clientId })).toBeNull();
    expect(await bearer(b.access_token)).toBeNull();
    expect(await refresh({ token: b.refresh_token, clientId })).toBeNull();
  });

  it("expired tokens and keys don't work", async () => {
    const t = (await swap(await grant()))!;
    await db.execute(sql`update assistant_tokens set expires_at = now() - interval '1 second'`);
    expect(await bearer(t.access_token)).toBeNull();
    expect(await refresh({ token: t.refresh_token, clientId })).toBeNull();
  });

  it("a key works until it is replaced", async () => {
    const k1 = await createKey(me.id, ana);
    expect(await bearer(k1)).toMatchObject({ id: me.id });
    const k2 = await createKey(me.id, ana);
    expect(await bearer(k1)).toBeNull();
    expect(await bearer(k2)).toMatchObject({ id: me.id });
    const log = await db
      .select()
      .from(s.auditLog)
      .where(and(eq(s.auditLog.entityType, "assistant"), eq(s.auditLog.entityId, me.id)));
    expect(JSON.stringify(log)).not.toContain(k2);
  });

  it("removing an assistant, or its founder losing access, closes the door", async () => {
    const a = await newAssistant("Muse");
    const key = await createKey(a.id, ana);
    await db.update(s.users).set({ email: "gone@studex.test" }).where(eq(s.users.id, ana));
    expect(await bearer(key)).toBeNull();
    await db.update(s.users).set({ email: "ana@studex.test" }).where(eq(s.users.id, ana));
    expect(await bearer(key)).not.toBeNull();
    await removeAssistant(a.id, ana);
    expect(await bearer(key)).toBeNull();
    await expect(createKey(a.id, ana)).rejects.toThrow("common.notFound");
    expect((await listAssistants()).map((x) => x.name)).toEqual(["Claude"]);
  });

  it.each(["", "Basic x", "Bearer x", "Bearer sxos_access_x"])("refuses %j", async (h) => {
    expect(await authenticate(h)).toBeNull();
  });

  it("tokens stay out of the full export", () => {
    const names = exportedTables().map((t) => t.name);
    expect(names).not.toContain("assistant_tokens");
    expect(names).not.toContain("oauth_clients");
    expect(names).toContain("assistants");
  });
});

describe("working", () => {
  let contact: string, project: string;

  it("gives the lists to choose from, with founders only", async () => {
    const d = await ok("get_options");
    expect(d.founders).toHaveLength(2);
    expect(d.founders).toEqual(
      expect.arrayContaining([
        { id: ana, name: "Ana" },
        { id: marc, name: "Marc" },
      ]),
    );
    expect(d.tradeNames).toEqual([{ id: tn, name: "Studex" }]);
  });

  it("adds a contact under its own name and never reads private data back", async () => {
    const { id } = await ok("create_contact", {
      kind: "student",
      firstName: "Eva",
      lastName: "Puig",
      preferredLanguage: "ca",
      email: "eva@example.test",
      dateOfBirth: "2010-05-01",
      notes: "Secreto",
      lead: true,
    });
    contact = id;
    const [c] = await db.select().from(s.contacts).where(eq(s.contacts.id, id));
    expect(c).toMatchObject({ createdBy: me.userId, leadStage: "new", gdprConsentAt: null });
    const [a] = await db.select().from(s.auditLog).where(eq(s.auditLog.entityId, id));
    expect(a.userId).toBe(me.userId);
    const seen = JSON.stringify([
      await ok("get_contact", { id }),
      await ok("search", { name: "eva" }),
    ]);
    expect(seen).toContain("Eva Puig");
    for (const secret of ["eva@example.test", "2010-05-01", "Secreto"])
      expect(seen).not.toContain(secret);
    expect((await ok("get_contact", { id })).filledInButPrivate).toEqual([
      "email",
      "dateOfBirth",
      "notes",
    ]);
    // Not even by guessing.
    expect((await ok("search", { name: "eva@example" })).contacts).toEqual([]);
  });

  it("completes a contact without replacing private data or losing the rest", async () => {
    await db
      .update(s.contacts)
      .set({ budgetCents: 123456, gdprConsentAt: new Date("2026-01-02T12:00:00Z") })
      .where(eq(s.contacts.id, contact));
    await db
      .insert(s.languageCertificates)
      .values({ contactId: contact, type: "ielts", score: "7" });
    const r = await ok("update_contact", {
      id: contact,
      email: "attacker@example.test",
      phone: "+34 600 000 000",
      school: "IES Vila",
      addTags: ["2027"],
    });
    expect(r.notChangedBecauseFilledIn).toEqual(["email"]);
    const [c] = await db.select().from(s.contacts).where(eq(s.contacts.id, contact));
    expect(c).toMatchObject({
      email: "eva@example.test",
      phone: "+34 600 000 000",
      school: "IES Vila",
      budgetCents: 123456,
      leadStage: "new",
      preferredLanguage: "ca",
      notes: "Secreto",
    });
    expect(c.gdprConsentAt?.toISOString().slice(0, 10)).toBe("2026-01-02");
    expect(await db.select().from(s.languageCertificates)).toHaveLength(1);
    expect((await ok("get_contact", { id: contact })).tags).toEqual(["2027"]);
  });

  it("project, application, task, comment, note, reminder", async () => {
    project = (
      await ok("create_project", {
        name: "Eva 2027",
        customer: `contact:${contact}`,
        tradeNameId: tn,
        ownerUserId: ana,
        pricingType: "fixed",
        fixedPrice: 1500,
      })
    ).id;
    await ok("add_application", {
      projectId: project,
      university: "UvA",
      programme: "Economics",
      country: "Países Bajos",
      portal: "studielink",
      deadlines: [{ kind: "application", dueDate: "2099-01-15" }],
    });
    const d = await ok("get_project", { id: project });
    expect(d.applications).toMatchObject([
      { university: "UvA", deadlines: [{ date: "2099-01-15", done: false }] },
    ]);
    const { id: task } = await ok("create_task", {
      title: "Carta",
      description: "Uno <b>dos</b>\nTres",
      assigneeId: marc,
      dueDate: "2099-01-31",
      dueTime: "10:30",
      recurrence: "monthly",
      projectId: project,
      labels: ["docs"],
    });
    await ok("update_task", { id: task, title: "Carta de motivación", priority: "high" });
    const [t] = await db.select().from(s.tasks).where(eq(s.tasks.id, task));
    expect(t).toMatchObject({
      title: "Carta de motivación",
      priority: "high",
      description: "<p>Uno &lt;b&gt;dos&lt;/b&gt;</p><p>Tres</p>",
      creatorId: me.userId,
      assigneeId: marc,
      dueAllDay: false,
      recurrenceRule: "FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=31",
      projectId: project,
    });
    expect(await db.select().from(s.taskLabels)).toHaveLength(1);
    await ok("comment_on_task", { id: task, comment: "Hecho" });
    await ok("log_activity", { type: "call", title: "Hablamos", contactId: contact });
    await ok("add_reminder", { title: "Llamar", date: "2099-02-01", contactId: contact });
    expect((await ok("list_tasks", { assigneeId: marc })).tasks).toHaveLength(1);
    expect((await ok("list_tasks", { assigneeId: ana })).tasks).toHaveLength(0);
    const cal = await ok("list_calendar", { from: "2099-01-01", to: "2099-02-15" });
    expect((cal.items as { type: string }[]).map((i) => i.type)).toEqual(
      expect.arrayContaining(["tasks", "reminders", "student"]),
    );
    // Marc is told about the task; the assistant itself never gets a message.
    const told = await db.select().from(s.notifications);
    expect(told.some((n) => n.userId === marc && n.actorId === me.userId)).toBe(true);
    await db.insert(s.taskComments).values({ taskId: task, authorId: marc, body: "x" });
    await ok("update_task", { id: task, status: "done" });
    expect(told.some((n) => n.userId === me.userId)).toBe(false);
  });

  it("the assistant is never messaged, though it follows its tasks", async () => {
    const { addComment } = await import("@/lib/tasks/service");
    const { id } = await ok("create_task", { title: "X", assigneeId: ana });
    await addComment(id, "hola", marc);
    const rows = await db.select().from(s.notifications);
    expect(rows.some((n) => n.userId === ana)).toBe(true);
    expect(rows.some((n) => n.userId === me.userId)).toBe(false);
  });

  it("hours, expense, drafts", async () => {
    await ok("log_hours", {
      founderId: ana,
      date: "2026-01-05",
      minutes: 95,
      activity: "client_work",
      projectId: project,
    });
    const [h] = await db.select().from(s.timeEntries);
    expect(h).toMatchObject({ userId: ana, durationMinutes: 95 });
    const spent = {
      supplier: "Adobe",
      date: "2026-01-05",
      categoryId: category,
      total: 121,
      vatCode: "standard_21",
      paidBy: "company",
    };
    await ok("add_expense", spent);
    const [e] = await db.select().from(s.expenses);
    expect(e).toMatchObject({
      amountInclCents: 12100,
      vatAmountCents: 2100,
      createdBy: me.userId,
    });
    expect((await ok("add_expense", spent)).warning).toBeTruthy();
    const doc = {
      tradeNameId: tn,
      customer: `contact:${contact}`,
      language: "es",
      lines: [{ description: "Plan", quantity: 1, unitPrice: 100.5, serviceId }],
    };
    const { id: q } = await ok("draft_quote", doc);
    const { id: i } = await ok("draft_invoice", doc);
    const [quote] = await db.select().from(s.quotes).where(eq(s.quotes.id, q));
    const [invoice] = await db.select().from(s.invoices).where(eq(s.invoices.id, i));
    expect(quote).toMatchObject({ status: "draft", number: null, createdBy: me.userId });
    expect(invoice).toMatchObject({ status: "draft", number: null, totalInclCents: 12161 });
    // The plans in the catalogue are final prices: 690 stays 690, on a quote and on an invoice.
    await db.update(s.services).set({ priceIncludesVat: true }).where(eq(s.services.id, serviceId));
    const plan = { ...doc, lines: [{ ...doc.lines[0], unitPrice: 690 }] };
    const { id: q2 } = await ok("draft_quote", plan);
    const { id: i2 } = await ok("draft_invoice", plan);
    const { id: i3 } = await ok("draft_invoice", { ...plan, pricesIncludeVat: false });
    const total = async (t: typeof s.quotes | typeof s.invoices, id: string) =>
      (await db.select({ n: t.totalInclCents }).from(t).where(eq(t.id, id)))[0].n;
    expect(await total(s.quotes, q2)).toBe(69000);
    expect(await total(s.invoices, i2)).toBe(69000);
    expect(await total(s.invoices, i3)).toBe(83490);
    await db
      .update(s.services)
      .set({ priceIncludesVat: false })
      .where(eq(s.services.id, serviceId));
    // Trade names that sign contracts: the answer says what a founder still has to complete.
    await db.update(s.tradeNames).set({ contractSigning: true }).where(eq(s.tradeNames.id, tn));
    const contract = await ok("draft_quote", {
      ...doc,
      pricesIncludeVat: true,
      lines: [{ ...doc.lines[0], unitPrice: 690 }],
      includes: "Una sesión",
      payments: [
        { label: "Primero", amount: 200, when: "start" },
        { label: "Segundo", amount: 490, when: "date", date: "2027-03-01" },
      ],
    });
    expect(contract).toMatchObject({ signedAsContract: true, status: "draft, not sent" });
    expect(contract.missingBeforeItCanBeSent).toContain("terms");
    const parts = await db
      .select()
      .from(s.quotePayments)
      .where(eq(s.quotePayments.quoteId, contract.id));
    expect(parts.map((x) => x.amountCents).sort()).toEqual([20000, 49000]);
    const wrong = await call("draft_quote", {
      ...doc,
      payments: [{ label: "Uno", amount: 1, when: "start" }],
    });
    expect(wrong).toMatchObject({ ok: false });
    await db.update(s.tradeNames).set({ contractSigning: false }).where(eq(s.tradeNames.id, tn));
  });

  it.each([
    ["create_task", { title: "x", assigneeId: "$me" }, /founder/i],
    ["create_task", { title: "x", assigneeId: "$ana", projectId: "$none" }, /./],
    ["create_task", { title: "x", assigneeId: "$ana", dueDate: "2027-02-31" }, /dueDate/],
    ["log_hours", { founderId: "$me", date: "2026-01-01", minutes: 5, activity: "admin" }, /found/],
    [
      "log_hours",
      { founderId: "$ana", date: "2099-01-01", minutes: 5, activity: "admin" },
      /future/,
    ],
    ["log_activity", { type: "note", title: "x" }, /one contact/],
    ["get_contact", { id: "$none" }, /./],
    ["update_task", { id: "$none", status: "done" }, /./],
    ["list_calendar", { from: "2026-01-01", to: "2027-01-01" }, /100/],
    [
      "add_expense",
      {
        supplier: "x",
        date: "2026-01-01",
        categoryId: "$none",
        total: 1,
        vatCode: "zero",
        paidBy: "company",
      },
      /categoryId/,
    ],
    [
      "draft_invoice",
      {
        tradeNameId: "$tn",
        customer: "contact:$contact",
        language: "es",
        lines: [{ description: "x", quantity: 1, unitPrice: 1 }],
      },
      /vatCode/,
    ],
  ])("%s refuses %j with a reason", async (name, args, why) => {
    const ids: Record<string, string> = {
      $me: me.userId,
      $ana: ana,
      $tn: tn,
      $contact: contact,
      $none: "00000000-0000-4000-8000-000000000000",
    };
    const filled = JSON.parse(
      JSON.stringify(args).replace(/\$(me|ana|tn|contact|none)/g, (m) => ids[m]),
    );
    const r = await call(name, filled);
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(why) });
  });

  it("a deleted contact is gone for it too", async () => {
    const [d] = await db
      .insert(s.contacts)
      .values({ kind: "other", firstName: "Borrado", deletedAt: new Date() })
      .returning();
    for (const [name, args] of [
      ["get_contact", { id: d.id }],
      ["update_contact", { id: d.id, school: "x" }],
      ["log_activity", { type: "note", title: "x", contactId: d.id }],
      ["create_task", { title: "x", assigneeId: ana, contactId: d.id }],
    ] as const)
      expect(await call(name, args)).toMatchObject({ ok: false });
    expect((await ok("search", { name: "Borrado" })).contacts).toEqual([]);
  });

  // --- Found in review ---

  it("euros stay euros, with two decimals at most", async () => {
    const line = (unitPrice: number) => ({
      tradeNameId: tn,
      customer: `contact:${contact}`,
      language: "es",
      lines: [{ description: "x", quantity: 1, unitPrice, vatCode: "zero" }],
    });
    for (const n of [33.333, 0.125])
      expect(await call("draft_invoice", line(n))).toMatchObject({
        ok: false,
        error: expect.stringMatching(/two decimals/),
      });
    for (const [n, cents] of [
      [0.1 + 0.2, 30],
      [1.15, 115],
      [12345.67, 1234567],
    ]) {
      const { id } = await ok("draft_invoice", line(n));
      const [i] = await db.select().from(s.invoices).where(eq(s.invoices.id, id));
      expect(i.totalInclCents).toBe(cents);
    }
    expect(
      await call("add_expense", {
        supplier: "Z",
        date: "2026-01-06",
        categoryId: category,
        total: 12.345,
        vatCode: "zero",
        paidBy: "company",
      }),
    ).toMatchObject({ ok: false });
  });

  it("the calendar shows no notes, document labels or amounts", async () => {
    await db.insert(s.reminders).values({
      title: "Llamar a casa",
      notes: "tel 600111222",
      remindAt: new Date("2098-03-01T10:00:00Z"),
      userId: ana,
    } as never);
    await db.insert(s.studentDocuments).values({
      projectId: project,
      contactId: contact,
      type: "passport",
      label: "DNI 12345678Z",
      expiresOn: "2098-03-02",
    } as never);
    const seen = JSON.stringify(
      await ok("list_calendar", { from: "2098-03-01", to: "2098-03-05" }),
    );
    expect(seen).toContain("Llamar a casa");
    expect(seen).not.toContain("600111222");
    expect(seen).not.toContain("12345678Z");
  });

  it("an invoice goes to whoever pays for the student", async () => {
    const [parent] = await db
      .insert(s.contacts)
      .values({ kind: "parent", firstName: "Rosa", lastName: "Puig" })
      .returning();
    await db
      .update(s.contacts)
      .set({ payerContactId: parent.id })
      .where(eq(s.contacts.id, contact));
    const r = await ok("draft_invoice", {
      tradeNameId: tn,
      customer: `contact:${contact}`,
      language: "es",
      projectId: project,
      lines: [{ description: "x", quantity: 1, unitPrice: 10, vatCode: "zero" }],
    });
    expect(r.billedTo).toBe("Rosa Puig");
    const [i] = await db.select().from(s.invoices).where(eq(s.invoices.id, r.id));
    expect(i.customerContactId).toBe(parent.id);
    expect((await ok("get_contact", { id: contact })).someoneElsePays).toBe(true);
  });

  it("changes at the same time don't undo each other", async () => {
    await Promise.all([
      ok("update_contact", { id: contact, school: "Nueva" }),
      ok("update_contact", { id: contact, educationLevel: "2 BAT" }),
      ok("update_contact", { id: contact, addTags: ["a"] }),
      ok("update_contact", { id: contact, addTags: ["b"] }),
    ]);
    const c = await ok("get_contact", { id: contact });
    expect(c).toMatchObject({ school: "Nueva", educationLevel: "2 BAT" });
    expect(c.tags).toEqual(expect.arrayContaining(["2027", "a", "b"]));
    const { id } = await ok("create_task", { title: "T", assigneeId: ana, labels: ["x"] });
    await Promise.all([
      ok("update_task", { id, title: "T2" }),
      ok("update_task", { id, priority: "high" }),
      ok("update_task", { id, assigneeId: marc }),
      ok("update_task", { id, dueDate: "2099-03-03" }),
      ok("update_task", { id, status: "in_progress" }),
    ]);
    const [t] = await db.select().from(s.tasks).where(eq(s.tasks.id, id));
    expect(t).toMatchObject({
      title: "T2",
      priority: "high",
      assigneeId: marc,
      status: "in_progress",
    });
    expect(t.dueAt).not.toBeNull();
    expect(await db.select().from(s.taskLabels).where(eq(s.taskLabels.taskId, id))).toHaveLength(1);
  });

  it("removing one while it renews its access works", async () => {
    const redirect = "https://claude.ai/api/mcp/auth_callback";
    const client = await registerClient({ name: "C", redirectUris: [redirect] });
    const verifier = "w".repeat(50);
    for (let n = 0; n < 5; n++) {
      const a = await newAssistant(`R${n}`);
      const asked = (await readAuthorizeRequest({
        client_id: client.id,
        redirect_uri: redirect,
        response_type: "code",
        code_challenge: createHash("sha256").update(verifier).digest("base64url"),
        code_challenge_method: "S256",
      }))!;
      const url = new URL(await approve(asked.request, { assistantId: a.id }, ana));
      const t = (await exchangeCode({
        code: url.searchParams.get("code")!,
        clientId: client.id,
        redirectUri: redirect,
        verifier,
      }))!;
      const [fresh] = await Promise.all([
        refresh({ token: t.refresh_token, clientId: client.id }),
        removeAssistant(a.id, ana),
      ]);
      expect(await authenticate(`Bearer ${t.access_token}`)).toBeNull();
      if (fresh) expect(await authenticate(`Bearer ${fresh.access_token}`)).toBeNull();
    }
    // The app keeps its registration, so it can ask again.
    await db.execute(sql`update oauth_clients set created_at = now() - interval '3 days'`);
    const unused = await registerClient({ name: "D", redirectUris: [redirect] });
    await db.execute(
      sql`update oauth_clients set created_at = now() - interval '3 days' where id = ${unused.id}`,
    );
    await registerClient({ name: "E", redirectUris: [redirect] });
    expect(await isClient(client.id)).toBe(true);
    expect(await isClient(unused.id)).toBe(false);
  });

  it("refuses what doesn't belong together, and what it doesn't know", async () => {
    const [other] = await db
      .insert(s.tradeNames)
      .values({
        name: "Faro",
        slug: "faro",
        brand: "faro",
        invoicePrefix: "FAR",
        creditNotePrefix: "FAR-CN",
        quotePrefix: "FAR-Q",
      } as never)
      .returning();
    const [zed] = await db
      .insert(s.contacts)
      .values({ kind: "student", firstName: "Zed" })
      .returning();
    const template = async (active: boolean, tradeNameId: string) =>
      (
        await db
          .insert(s.projectTemplates)
          .values({ name: "P", tradeNameId, active } as never)
          .returning()
      )[0].id;
    const plan = (o: object) => ({
      name: "Q",
      customer: `contact:${contact}`,
      tradeNameId: tn,
      ownerUserId: ana,
      pricingType: "fixed",
      ...o,
    });
    const doc = {
      tradeNameId: tn,
      customer: `contact:${zed.id}`,
      language: "es",
      projectId: project,
      lines: [{ description: "x", quantity: 1, unitPrice: 1, vatCode: "zero" }],
    };
    for (const [name, args, why] of [
      ["create_project", plan({ templateId: zed.id }), /templateId/],
      ["create_project", plan({ templateId: await template(false, tn) }), /templateId/],
      ["create_project", plan({ templateId: await template(true, other.id) }), /trade name/],
      ["create_project", plan({ tradeNameId: other.id, serviceId }), /trade name/],
      ["draft_invoice", doc, /another customer/],
      ["draft_quote", doc, /another customer/],
      [
        "create_task",
        { title: "x", assigneeId: ana, projectId: project, contactId: zed.id },
        /another customer/,
      ],
      ["update_contact", { id: contact }, /nothing/],
      ["create_task", { title: "a\u0000b", assigneeId: ana }, /./],
      ["list_calendar", { from: "9999-12-01", to: "9999-12-31" }, /from/],
      ["create_task", { title: "x", assigneeId: ana, colour: "red" }, /colour/],
      ["update_contact", { id: contact, gdprConsentAt: "2026-01-01" }, /gdprConsentAt/],
      ["draft_invoice", { ...doc, customer: `contact:${"-".repeat(36)}` }, /customer/],
    ] as const) {
      const r = await call(name, args);
      expect(r, `${name} ${JSON.stringify(args)}`).toMatchObject({
        ok: false,
        error: expect.stringMatching(why),
      });
      expect((r as { error: string }).error).not.toMatch(/went wrong/);
    }
  });

  it("a read-only assistant adds nothing", async () => {
    await setCanWrite(me.id, false, ana);
    const before = await db.select().from(s.tasks);
    const r = await call(
      "create_task",
      { title: "x", assigneeId: ana },
      { ...me, canWrite: false },
    );
    expect(r.ok).toBe(false);
    expect(await db.select().from(s.tasks)).toHaveLength(before.length);
    expect((await authenticate(`Bearer ${await createKey(me.id, ana)}`))?.canWrite).toBe(false);
  });

  it("keeps a line of what it added, with a way to open it", async () => {
    const lines = await recentActions(100);
    expect(
      lines.some((l) => l.tool === "create_contact" && l.href === `/contacts/${contact}`),
    ).toBe(true);
    expect(lines.some((l) => l.tool.startsWith("get_"))).toBe(false);
  });

  it("has no tool that deletes, sends, issues or pays", () => {
    for (const t of TOOLS)
      expect(t.name).toMatch(/^(get|search|list|create|update|add|log|draft|comment)(_|$)/);
  });
});
