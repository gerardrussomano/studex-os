import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { desc } from "drizzle-orm";

vi.hoisted(() => (process.env.RESEND_API_KEY = "re_test"));
vi.mock("resend", async () => (await import("../helpers/mailbox")).resendModule);

import * as s from "@/db/schema";
import { db } from "@/lib/db";
import { sendCustomerEmail } from "@/lib/email/customer";
import { customerEmailHtml } from "@/lib/email/customer-html";
import { mailbox } from "../helpers/mailbox";
import { timeline } from "@/lib/crm/service";
import { sendTarget } from "@/lib/send/customer";
import { messageDraft, sendMessage } from "@/lib/send/email";
import { messageInput } from "@/lib/send/schemas";
import { freshDb } from "./setup";

let ctx: Awaited<ReturnType<typeof freshDb>>;
let studex: typeof s.tradeNames.$inferSelect;
let ana: string, rosa: string, pau: string;

beforeAll(async () => {
  ctx = await freshDb();
  [{ id: ana }] = await db.insert(s.users).values({ email: "ana@studex.test" }).returning();
  [studex] = await db
    .insert(s.tradeNames)
    .values({
      slug: "studex",
      name: "Studex",
      brand: "studex",
      invoicePrefix: "STX",
      creditNotePrefix: "STX-CN",
      quotePrefix: "STX-Q",
      senderEmail: "hola@studex.test",
    })
    .returning();
  [{ id: rosa }] = await db
    .insert(s.contacts)
    .values({ kind: "parent", firstName: "Rosa", email: "rosa@example.test" })
    .returning();
  [{ id: pau }] = await db
    .insert(s.contacts)
    .values({
      kind: "student",
      firstName: "Pau",
      lastName: "Serra",
      email: "pau@example.test",
      payerContactId: rosa,
      preferredLanguage: "ca",
    })
    .returning();
});
afterAll(() => ctx.sql.end());
beforeEach(() => mailbox.reset());
const lastLog = async () =>
  (await db.select().from(s.emailLog).orderBy(desc(s.emailLog.createdAt)).limit(1))[0];

describe("an email to a customer", () => {
  const mail = () => ({
    tradeName: studex,
    language: "es" as const,
    to: "pau@example.test",
    subject: "Hola",
    body: "Uno\n\nDos",
    templateKey: "welcome",
    entityType: "contact" as const,
    entityId: pau,
  });
  it("goes out exactly as the preview shows it", async () => {
    await sendCustomerEmail(mail());
    expect(mailbox.last().html).toBe(
      customerEmailHtml({
        brand: "studex",
        tradeName: "Studex",
        language: "es",
        subject: "Hola",
        body: "Uno\n\nDos",
      }),
    );
  });
  it("copies somebody in, and remembers it", async () => {
    await sendCustomerEmail({ ...mail(), cc: "rosa@example.test" });
    expect(mailbox.last()).toMatchObject({ to: "pau@example.test", cc: "rosa@example.test" });
    expect(await lastLog()).toMatchObject({ cc: "rosa@example.test", status: "sent" });
  });
  it("doesn't copy in the person it is for", async () => {
    await sendCustomerEmail({ ...mail(), cc: "PAU@example.test" });
    expect(mailbox.last().cc).toBeUndefined();
    expect(await lastLog()).toMatchObject({ cc: null });
  });
  it("says so when it can't be sent", async () => {
    mailbox.down = true;
    await expect(sendCustomerEmail(mail())).rejects.toThrow("invoices.errors.email");
    expect(await lastLog()).toMatchObject({ status: "failed" });
  });
});

const yearsAgo = (n: number) => `${new Date().getFullYear() - n}-01-01`;
const message = (o: object = {}) =>
  messageInput.parse({
    customer: `contact:${pau}`,
    tradeNameId: studex.id,
    language: "ca",
    template: "welcome",
    to: "pau@example.test",
    subject: "Benvingut",
    body: "Hola, Pau",
    copyPayer: false,
    ...o,
  });

describe("who an email is for", () => {
  it("knows how to address them, and who pays", async () => {
    expect(await sendTarget(`contact:${pau}`)).toMatchObject({
      ref: `contact:${pau}`,
      name: "Pau Serra",
      language: "ca",
      email: "pau@example.test",
      href: `/contacts/${pau}`,
      payer: { name: "Rosa", email: "rosa@example.test" },
      proposed: { email: "pau@example.test", greeting: "Pau", payer: false },
    });
  });
  it("proposes the parent for somebody under 16", async () => {
    const child = async (v: object) => {
      const [{ id }] = await db
        .insert(s.contacts)
        .values({ kind: "student", firstName: "Nil", email: "nil@example.test", ...v })
        .returning();
      return sendTarget(`contact:${id}`);
    };
    expect(await child({ dateOfBirth: yearsAgo(15), payerContactId: rosa })).toMatchObject({
      under16: true,
      proposed: { email: "rosa@example.test", greeting: "Rosa", payer: true },
    });
    // Nobody to propose: left open, so it isn't sent to the child without a thought.
    expect(await child({ dateOfBirth: yearsAgo(15) })).toMatchObject({
      under16: true,
      proposed: { email: null, greeting: "Nil", payer: false },
    });
    expect(await child({ dateOfBirth: yearsAgo(17), payerContactId: rosa })).toMatchObject({
      under16: false,
      proposed: { email: "nil@example.test", greeting: "Nil" },
    });
  });
  it("works for a company", async () => {
    const [{ id }] = await db
      .insert(s.organisations)
      .values({ name: "Faro Cliente", email: "info@cliente.test", preferredLanguage: "nl" })
      .returning();
    expect(await sendTarget(`organisation:${id}`)).toMatchObject({
      name: "Faro Cliente",
      language: "nl",
      href: `/contacts/organisations/${id}`,
      payer: null,
      proposed: { email: "info@cliente.test", greeting: "Faro Cliente" },
    });
  });
  it("is nobody once deleted or anonymised", async () => {
    for (const gone of [{ deletedAt: new Date() }, { anonymisedAt: new Date() }]) {
      const [{ id }] = await db
        .insert(s.contacts)
        .values({ firstName: "X", email: "x@example.test", ...gone })
        .returning();
      expect(await sendTarget(`contact:${id}`)).toBeNull();
      await expect(sendMessage(message({ customer: `contact:${id}` }), ana)).rejects.toThrow(
        "common.notFound",
      );
    }
    expect(await sendTarget("contact:nope")).toBeNull();
    expect(mailbox.sent).toEqual([]);
  });
});

describe("writing to a customer from a template", () => {
  it("fills in what the app knows and leaves the rest open", async () => {
    const target = (await sendTarget(`contact:${pau}`))!;
    const d = await messageDraft(target, "missing_documents", "es", studex);
    expect(d.body).toContain("Hola, Pau:");
    expect(d.body).toContain("Studex");
    expect(d.body).toContain("{documents}");
    expect(await messageDraft(target, "", "es", studex)).toMatchObject({ subject: "", body: "" });
  });
  it("isn't sent while something is still open", async () => {
    await expect(
      sendMessage(message({ subject: "{deadline}", body: "{documents}\n{documents}" }), ana),
    ).rejects.toMatchObject({
      message: "send.errors.gaps",
      field: "body",
      values: { gaps: "{deadline}, {documents}" },
    });
    expect(mailbox.sent).toEqual([]);
  });
  it("goes to them alone, and is on their timeline once, with its text", async () => {
    await sendMessage(message({ body: "Hola, {name}\n\nSalut, {tradeName}" }), ana);
    expect(mailbox.last()).toMatchObject({ to: "pau@example.test", subject: "Benvingut" });
    expect(mailbox.last().cc).toBeUndefined();
    expect(mailbox.last().text).toBe("Hola, Pau\n\nSalut, Studex");
    const items = (await timeline({ contactId: pau })).filter((i) => i.title === "Benvingut");
    expect(items).toMatchObject([
      { type: "email", body: "pau@example.test\n\nHola, Pau\n\nSalut, Studex", userId: ana },
    ]);
  });
  it("copies in the person who pays only when asked, at the address we have", async () => {
    await sendMessage(message({ copyPayer: true }), ana);
    expect(mailbox.last().cc).toBe("rosa@example.test");
  });
  it("leaves no trace of an email that didn't go out but the failed one", async () => {
    mailbox.down = true;
    await expect(sendMessage(message({ subject: "Perdut" }), ana)).rejects.toThrow(
      "invoices.errors.email",
    );
    const items = (await timeline({ contactId: pau })).filter((i) => i.title === "Perdut");
    expect(items).toMatchObject([{ type: "email", status: "failed" }]);
  });
});
