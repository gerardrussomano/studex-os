"use server";

import { clientIp } from "@/lib/http-client-ip";
import { publicInvoice } from "@/lib/invoices/public";
import { startCheckout } from "@/lib/payments/service";
import { rateLimit } from "@/lib/rate-limit";

/** Public: gives the address of the payment page, or null when it can't be opened. */
export async function payAction(token: unknown): Promise<string | null> {
  if (typeof token !== "string") return null;
  if (!(await rateLimit(`pay:${await clientIp()}`, 10, 600))) return null;
  const invoice = await publicInvoice(token);
  if (!invoice) return null;
  try {
    return await startCheckout(invoice.id);
  } catch (e) {
    console.error("checkout", e instanceof Error ? e.message : e);
    return null;
  }
}
