import "server-only";
import { and, desc, eq, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import { emailLog, invoiceReminders, invoices, tradeNames } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { diffDays } from "@/lib/dates";
import { db } from "@/lib/db";
import { sendCustomerEmail } from "@/lib/email/customer";
import type { EmailLook } from "@/lib/email/customer-html";
import { assertNoGaps } from "@/lib/email/gaps";
import { fillEmail, type TemplateKey } from "@/lib/email/templates";
import { UserError } from "@/lib/errors";
import { formatMoney, todayInAmsterdam } from "@/lib/format";
import { docTranslator, fillTemplate, formatDocDate } from "@/lib/i18n/documents";
import { payUrl } from "@/lib/links";
import { getSetting } from "@/lib/settings";
import { type InvoiceRow, openBalances } from "./balances";
import { documentModel, invoicePdf, issueInvoice } from "./issue";
import { readParty } from "./party";
import { syncInvoice } from "./payments";

type TradeName = typeof tradeNames.$inferSelect;
const money = (cents: number) => formatMoney(cents, { decimals: "always" });

/** What an invoice only has once it is issued. */
const numbered = (inv: InvoiceRow) => ({
  number: inv.number ?? "{number}",
  dueDate: inv.dueDate ? formatDocDate(inv.dueDate, inv.language) : "",
});
const sentKey = (inv: InvoiceRow) => (inv.kind === "invoice" ? "invoice_sent" : "credit_note_sent");

async function read(id: string) {
  const [row] = await db
    .select({ inv: invoices, tradeName: tradeNames })
    .from(invoices)
    .innerJoin(tradeNames, eq(tradeNames.id, invoices.tradeNameId))
    .where(and(eq(invoices.id, id), isNull(invoices.deletedAt)));
  if (!row) throw new UserError("common.notFound");
  return row;
}
async function issued(id: string) {
  const row = await read(id);
  if (row.inv.status === "draft") throw new UserError("payments.errors.draft");
  return row;
}
async function fill(
  key: TemplateKey,
  inv: InvoiceRow,
  tradeName: string,
  openCents: number,
  values: Record<string, string> = {},
) {
  const party = await readParty(db, inv);
  const text = await fillEmail(key, inv.language, inv.tradeNameId, {
    name: party.greeting,
    ...numbered(inv),
    tradeName,
    total: money(Math.abs(inv.totalInclCents)),
    open: money(openCents),
    ...values,
  });
  return { ...text, to: party.email ?? inv.customerSnapshot?.email ?? "" };
}
const lookOf = (inv: InvoiceRow, tradeName: TradeName): EmailLook => ({
  brand: tradeName.brand,
  tradeName: tradeName.name,
  language: inv.language,
  cta:
    inv.kind === "invoice"
      ? { label: docTranslator(inv.language)("emails.cta.invoice"), url: payUrl(inv.id) }
      : undefined,
});
/** Text and address proposed in the "Enviar" dialog, and how the email looks. */
export async function invoiceEmail(id: string) {
  const { inv, tradeName } = await issued(id);
  const openCents = inv.totalInclCents - inv.amountPaidCents;
  return {
    ...(await fill(sentKey(inv), inv, tradeName.name, openCents)),
    look: lookOf(inv, tradeName),
  };
}
/**
 * The same for a draft. The number and the due date come with issuing, so in the
 * text they stay between braces.
 */
export async function draftInvoiceEmail(id: string) {
  const { inv, tradeName } = await read(id);
  if (inv.status !== "draft") throw new UserError("invoices.errors.issued");
  const { model } = await documentModel(id);
  const total = money(Math.abs(model.totalInclCents));
  return {
    ...(await fill(sentKey(inv), inv, tradeName.name, 0, {
      number: "{number}",
      dueDate: "{dueDate}",
      total,
      open: total,
    })),
    look: lookOf(inv, tradeName),
  };
}

async function deliver(
  inv: InvoiceRow,
  tradeName: TradeName,
  mail: { to: string; subject: string; body: string },
  templateKey: TemplateKey,
) {
  const pdf = await invoicePdf(inv.id);
  return sendCustomerEmail({
    ...mail,
    tradeName,
    language: inv.language,
    templateKey,
    entityType: "invoice",
    entityId: inv.id,
    attachments: [{ filename: pdf.name, content: Buffer.from(pdf.data) }],
    cta: lookOf(inv, tradeName).cta,
  });
}

/** Emails an issued document with its PDF, and marks it as sent once it really went out. */
export async function sendInvoice(
  v: { id: string; to: string; subject: string; body: string },
  userId: string | null,
) {
  const { inv, tradeName } = await issued(v.id);
  await deliver(inv, tradeName, v, sentKey(inv));
  await markSent(v.id, userId);
}
/**
 * One button: gives a draft its number and emails it. An email that fails doesn't
 * undo that, because a number can't be given back: `sent` tells which it was.
 */
export async function issueAndSend(
  v: { id: string; expectedTotalCents: number; to: string; subject: string; body: string },
  userId: string,
): Promise<{ sent: boolean }> {
  const known = { number: "1", dueDate: "1" };
  assertNoGaps(fillTemplate(v.subject, known), fillTemplate(v.body, known));
  await issueInvoice(v.id, userId, { expectedTotalCents: v.expectedTotalCents });
  try {
    const { inv } = await issued(v.id);
    const values = numbered(inv);
    await sendInvoice(
      {
        id: v.id,
        to: v.to,
        subject: fillTemplate(v.subject, values),
        body: fillTemplate(v.body, values),
      },
      userId,
    );
    return { sent: true };
  } catch (e) {
    console.error("[invoices] issued, not sent:", e instanceof Error ? e.message : e);
    return { sent: false };
  }
}
/** Also used by hand, for invoices delivered another way. */
export async function markSent(id: string, userId: string | null) {
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(invoices).where(eq(invoices.id, id)).for("update");
    if (!before || before.deletedAt) throw new UserError("common.notFound");
    if (before.status === "draft") throw new UserError("payments.errors.draft");
    if (before.sentAt) return;
    await tx.update(invoices).set({ sentAt: new Date() }).where(eq(invoices.id, id));
    await syncInvoice(tx, id);
    const [after] = await tx.select().from(invoices).where(eq(invoices.id, id));
    await recordAudit(
      { userId, action: "update", entityType: "invoice", entityId: id, before, after },
      tx,
    );
  });
}

/** Invoices whose due date has passed become overdue. */
export async function syncOverdue(today = todayInAmsterdam()) {
  const late = await db
    .select({ id: invoices.id })
    .from(invoices)
    .where(
      and(
        eq(invoices.kind, "invoice"),
        inArray(invoices.status, ["issued", "sent", "partially_paid"]),
        lt(invoices.dueDate, today),
      ),
    );
  for (const { id } of late) await db.transaction((tx) => syncInvoice(tx, id, today));
  return late.length;
}

/** The stage reached after `daysLate`, and which text it uses. Pure. */
export function reminderStage(stages: readonly number[], daysLate: number) {
  const sorted = [...new Set(stages)].sort((a, b) => a - b);
  const days = sorted.filter((d) => d <= daysLate).at(-1);
  if (days === undefined) return null;
  const i = sorted.indexOf(days);
  const key: TemplateKey =
    i === 0
      ? "overdue_first"
      : i === sorted.length - 1 && sorted.length > 2
        ? "overdue_final"
        : "overdue_second";
  return { days, key };
}

/**
 * Overdue reminders. Only the latest stage reached goes out, once per invoice;
 * an invoice first seen 20 days late gets one email, not two. Only for invoices
 * that were sent, have an address and aren't paused.
 */
export async function sendOverdueReminders(today = todayInAmsterdam()) {
  await syncOverdue(today);
  const stages = await getSetting("invoices.overdueReminderDays");
  const open = await openBalances();
  const rows = await db
    .select({ inv: invoices, tradeName: tradeNames })
    .from(invoices)
    .innerJoin(tradeNames, eq(tradeNames.id, invoices.tradeNameId))
    .where(
      and(
        eq(invoices.status, "overdue"),
        eq(invoices.remindersPaused, false),
        isNotNull(invoices.sentAt),
      ),
    );
  let sent = 0;
  const failed: string[] = [];
  for (const { inv, tradeName } of rows) {
    const stage = reminderStage(stages, diffDays(inv.dueDate!, today));
    const cents = open.find((b) => b.invoice.id === inv.id)?.openCents ?? 0;
    if (!stage || cents <= 0) continue;
    const mail = await fill(stage.key, inv, tradeName.name, cents);
    const [last] = await db
      .select({ to: emailLog.to })
      .from(emailLog)
      .where(
        and(
          eq(emailLog.entityId, inv.id),
          eq(emailLog.templateKey, "invoice_sent"),
          eq(emailLog.status, "sent"),
        ),
      )
      .orderBy(desc(emailLog.createdAt))
      .limit(1);
    const to = last?.to ?? mail.to;
    if (!to) continue;
    // The row is the claim: two runs at once can't both send this stage.
    const [claim] = await db
      .insert(invoiceReminders)
      .values({ invoiceId: inv.id, stageDays: stage.days })
      .onConflictDoNothing()
      .returning();
    if (!claim) continue;
    try {
      const emailLogId = await deliver(inv, tradeName, { ...mail, to }, stage.key);
      await db
        .update(invoiceReminders)
        .set({ emailLogId })
        .where(eq(invoiceReminders.id, claim.id));
      sent += 1;
    } catch (e) {
      await db.delete(invoiceReminders).where(eq(invoiceReminders.id, claim.id));
      failed.push(`${inv.number}: ${e instanceof Error ? e.message : e}`);
    }
  }
  // The step is recorded as failed, so the next run tries these again.
  if (failed.length) throw new Error(`overdue reminders: ${failed.join("; ")}`);
  return sent;
}
export const remindersOf = (invoiceId: string) =>
  db
    .select()
    .from(invoiceReminders)
    .where(eq(invoiceReminders.invoiceId, invoiceId))
    .orderBy(invoiceReminders.stageDays);
