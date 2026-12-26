import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { isUuid } from "@/lib/utils";

/**
 * Public links for customers. The secret part is derived from AUTH_SECRET, so
 * the link of a document can be shown again without storing it. Changing
 * AUTH_SECRET makes every earlier link stop working.
 */
const sign = (what: string) =>
  createHmac("sha256", env().AUTH_SECRET).update(what).digest("base64url");
export const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");
export const sha256Bytes = (v: Uint8Array) => createHash("sha256").update(v).digest("hex");

export const quoteToken = (id: string) => sign(`quote:${id}`);
export const quoteUrl = (id: string) => `${env().APP_URL}/q/${quoteToken(id)}`;

const paySignature = (id: string) => sign(`pay:${id}`).slice(0, 32);
export const payToken = (invoiceId: string) => `${invoiceId}-${paySignature(invoiceId)}`;
export const payUrl = (invoiceId: string) => `${env().APP_URL}/pay/${payToken(invoiceId)}`;
/** The invoice a payment link is for, or null when the link was made up. */
export function readPayToken(token: string): string | null {
  const id = token.slice(0, 36);
  if (!isUuid(id)) return null;
  const given = Buffer.from(token);
  const real = Buffer.from(payToken(id));
  return given.length === real.length && timingSafeEqual(given, real) ? id : null;
}
