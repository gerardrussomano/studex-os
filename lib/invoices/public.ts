import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { invoices } from "@/db/schema";
import { db } from "@/lib/db";
import { readPayToken } from "@/lib/links";

/** The issued invoice behind a payment link. Drafts and made-up links give null. */
export async function publicInvoice(token: string) {
  const id = readPayToken(token);
  if (!id) return null;
  const [inv] = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.id, id), isNull(invoices.deletedAt)));
  return inv && inv.kind === "invoice" && inv.status !== "draft" ? inv : null;
}
