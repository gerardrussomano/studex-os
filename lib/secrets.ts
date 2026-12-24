import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { env } from "@/lib/env";

/**
 * Secrets of other services that founders paste into the app. They are stored
 * encrypted (AES-256-GCM) with a key derived from AUTH_SECRET, so a copy of the
 * database alone gives nothing away. `what` ties a secret to its own row.
 */
const key = () => Buffer.from(hkdfSync("sha256", env().AUTH_SECRET, "", "studex:secrets", 32));

export function seal(secret: string, what: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv).setAAD(Buffer.from(what));
  const sealed = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), sealed]).toString("base64url");
}

/** null when it can't be read, for example after AUTH_SECRET has changed. */
export function unseal(sealed: string, what: string): string | null {
  try {
    const raw = Buffer.from(sealed, "base64url");
    const open = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12), { authTagLength: 16 })
      .setAAD(Buffer.from(what))
      .setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([open.update(raw.subarray(28)), open.final()]).toString("utf8");
  } catch {
    return null;
  }
}
