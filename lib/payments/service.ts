import "server-only";
import { and, eq, isNull, like, or, sql } from "drizzle-orm";
import { invoices, payments, webhookEvents } from "@/db/schema";
import { amsterdamParts } from "@/lib/dates";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { UserError } from "@/lib/errors";
import { formatMoney } from "@/lib/format";
import { creditedCents, recordPayment } from "@/lib/invoices/payments";
import { payUrl } from "@/lib/links";
import { notifyTeam } from "@/lib/notifications/team";
import { isUuid } from "@/lib/utils";
import { mollie } from "./mollie";
import type { PaymentProvider } from "./provider";

let override: PaymentProvider | null = null;
/** Tests plug in their own provider. */
export const useProvider = (p: PaymentProvider | null) => {
  override = p;
};
/** The online payment service, or null when none is set up. */
export function provider(): PaymentProvider | null {
  if (override) return override;
  const key = env().MOLLIE_API_KEY;
  return key ? mollie(key) : null;
}

/** What is still to be paid on an invoice, after its credit notes. */
export async function openAmount(invoiceId: string): Promise<number> {
  const [inv] = await db.select().from(invoices).where(eq(invoices.id, invoiceId));
  if (!inv || inv.kind !== "invoice" || inv.status === "draft") return 0;
  return Math.max(
    0,
    inv.totalInclCents + (await creditedCents(db, invoiceId)) - inv.amountPaidCents,
  );
}

/** Starts an online payment for what is open and gives the address to pay at. */
export async function startCheckout(invoiceId: string): Promise<string> {
  const p = provider();
  const [inv] = await db.select().from(invoices).where(eq(invoices.id, invoiceId));
  const amountCents = await openAmount(invoiceId);
  if (!p || !inv || amountCents <= 0) throw new UserError("payments.errors.amount");
  // A second click goes back to the same payment page: two open payments could both be paid.
  if (inv.paymentProvider === p.name && inv.paymentProviderRef && inv.paymentLinkUrl) {
    const last = await p.getPayment(inv.paymentProviderRef).catch(() => null);
    if (last?.status === "open") {
      if (last.amountCents === amountCents) return inv.paymentLinkUrl;
      await p
        .cancel(last.id)
        .catch((e) => console.error("cancel payment", e instanceof Error ? e.message : e));
    } else if (last?.status === "paid") {
      // Paid already, and the message about it hasn't arrived yet.
      await syncPayment(last.id);
      if ((await openAmount(invoiceId)) !== amountCents) return startCheckout(invoiceId);
    }
  }
  const base = env().APP_URL;
  const local = /\/\/(localhost|127\.|\[::1\])/.test(base);
  const checkout = await p.createCheckout({
    amountCents,
    invoiceId,
    description: inv.number!,
    language: inv.language,
    redirectUrl: `${payUrl(invoiceId)}?back=1`,
    webhookUrl: local ? undefined : `${base}/api/webhooks/${p.name}`,
  });
  await db
    .update(invoices)
    .set({ paymentProvider: p.name, paymentProviderRef: checkout.id, paymentLinkUrl: checkout.url })
    .where(eq(invoices.id, invoiceId));
  return checkout.url;
}

/**
 * Brings our record of one online payment in line with the provider. It books
 * the difference between what they say was received and what we have, so the
 * same message twice, or two at once, changes nothing.
 */
export async function syncPayment(id: string): Promise<"unknown" | "open" | "failed" | "paid"> {
  const p = provider();
  const remote = await p?.getPayment(id);
  if (!p || !remote?.invoiceId || !isUuid(remote.invoiceId)) return "unknown";
  const invoiceId = remote.invoiceId;
  if (remote.status !== "paid") return remote.status;
  const received = remote.amountCents - remote.returnedCents;
  const result = await db.transaction(async (tx) => {
    const [before] = await tx
      .select()
      .from(invoices)
      .where(eq(invoices.id, invoiceId))
      .for("update");
    if (!before || before.deletedAt || before.status === "draft") return null;
    const [{ n, rows }] = await tx
      .select({
        n: sql<number>`coalesce(sum(${payments.amountCents}), 0)::int`,
        rows: sql<number>`count(*)::int`,
      })
      .from(payments)
      .where(
        and(
          eq(payments.provider, p.name),
          or(
            eq(payments.providerPaymentId, id),
            like(payments.providerPaymentId, `${id.replaceAll("_", "\\_")}:%`),
          ),
          isNull(payments.deletedAt),
        ),
      );
    if (received === n) return null;
    await recordPayment(
      tx,
      {
        invoiceId,
        amountCents: received - n,
        date: amsterdamParts(rows || !remote.paidAt ? new Date() : remote.paidAt).date,
        method: remote.method,
        provider: p.name,
        providerPaymentId: rows ? `${id}:${rows}` : id,
      },
      null,
    );
    const [after] = await tx.select().from(invoices).where(eq(invoices.id, invoiceId));
    return { before, after, cents: received - n };
  });
  if (result && result.cents > 0)
    await notifyTeam({
      type: "invoice.paid",
      message: result.after.status === "paid" ? undefined : "invoice_part_paid",
      values: {
        number: result.after.number!,
        name: result.after.customerSnapshot?.name ?? "",
        amount: formatMoney(result.cents),
      },
      href: `/invoices/${invoiceId}`,
    });
  else if (result)
    await notifyTeam({
      type: "invoice.paid",
      message: "invoice_refunded",
      values: { number: result.after.number!, amount: formatMoney(-result.cents) },
      href: `/invoices/${invoiceId}`,
    });
  return "paid";
}

/** A message from the provider: it only carries an id, the rest is asked back. */
export async function handleWebhook(id: string) {
  const [event] = await db
    .insert(webhookEvents)
    // A payment sends several messages with the same id (paid, refunded…): keep each.
    .values({ provider: "mollie", eventId: `${id}:${Date.now()}:${crypto.randomUUID()}` })
    .returning();
  try {
    const status = await syncPayment(id);
    await db
      .update(webhookEvents)
      .set({ processedAt: new Date(), payload: { id, status } })
      .where(eq(webhookEvents.id, event.id));
  } catch (e) {
    await db
      .update(webhookEvents)
      .set({ payload: { id }, error: (e instanceof Error ? e.message : String(e)).slice(0, 500) })
      .where(eq(webhookEvents.id, event.id));
    throw e;
  }
}
