import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { env } from "@/lib/env";

/**
 * Secrets of other services that we have to use again, so a hash won't do.
 * AES-256-GCM with a key derived from AUTH_SECRET: a copy of the database alone
 * doesn't open them, and changing AUTH_SECRET makes them unreadable.
 */
const key = () =>
  Buffer.from(hkdfSync("sha256", env().AUTH_SECRET, "", "studex-os stored secrets", 32));

export function seal(text: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url");
}
/** The text again, or null when it was changed or sealed with another key. */
export function unseal(sealed: string): string | null {
  try {
    const b = Buffer.from(sealed, "base64url");
    const d = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12), { authTagLength: 16 });
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
