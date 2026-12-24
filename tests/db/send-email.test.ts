import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { desc } from "drizzle-orm";

vi.hoisted(() => (process.env.RESEND_API_KEY = "re_test"));
vi.mock("resend", async () => (await import("../helpers/mailbox")).resendModule);

import * as s from "@/db/schema";
import { db } from "@/lib/db";
import { sendCustomerEmail } from "@/lib/email/customer";
import { customerEmailHtml } from "@/lib/email/customer-html";
import { mailbox } from "../helpers/mailbox";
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
