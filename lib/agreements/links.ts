import "server-only";
import { randomBytes } from "node:crypto";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { quoteLinks, quotes, quoteSigners } from "@/db/schema";
import { addDays, amsterdamToUtc } from "@/lib/dates";
import { db, type Tx } from "@/lib/db";
import { env } from "@/lib/env";
import { sha256 } from "@/lib/links";

/** Links stay open this long after the last day to withdraw, to download the copy. */
export const COPY_DAYS = 30;
export const addCopyDays = (d: string) => addDays(d, COPY_DAYS);
export const endOfDay = (d: string) => amsterdamToUtc(addDays(d, 1));
export const agreementUrl = (token: string) => `${env().APP_URL}/firma/${token}`;

/**
 * A new private link for one person: 256 random bits. Only its hash is stored, so
 * nobody can read a link back, not even us: sending it again makes a new one.
 */
export async function newLink(
  tx: Tx,
  signerId: string,
  purpose: "sign" | "contract",
  lastDay: string,
): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await tx
    .update(quoteLinks)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(quoteLinks.signerId, signerId),
        eq(quoteLinks.purpose, purpose),
        isNull(quoteLinks.revokedAt),
      ),
    );
  await tx
    .insert(quoteLinks)
    .values({ signerId, purpose, tokenHash: sha256(token), expiresAt: endOfDay(lastDay) });
  return token;
}
const signersIn = (tx: Tx, quoteId: string) =>
  tx.select({ id: quoteSigners.id }).from(quoteSigners).where(eq(quoteSigners.quoteId, quoteId));
/** Every link of a quote stops working at once. */
export const revokeLinks = (tx: Tx, quoteId: string) =>
  tx
    .update(quoteLinks)
    .set({ revokedAt: new Date() })
    .where(and(inArray(quoteLinks.signerId, signersIn(tx, quoteId)), isNull(quoteLinks.revokedAt)))
    .returning({ id: quoteLinks.id });
/** The link somebody signed with keeps working for the whole withdrawal period. */
export const extendLinks = (tx: Tx, quoteId: string, lastDay: string) =>
  tx
    .update(quoteLinks)
    .set({ expiresAt: endOfDay(lastDay) })
    .where(and(inArray(quoteLinks.signerId, signersIn(tx, quoteId)), isNull(quoteLinks.revokedAt)));

export type LinkState = "ok" | "expired" | "revoked";
/** Who a link is for. Unknown links give null. */
export async function readLink(token: string, tx: Tx | typeof db = db, now = new Date()) {
  if (!/^[\w-]{43}$/.test(token)) return null;
  const [row] = await tx
    .select({ link: quoteLinks, signer: quoteSigners, quote: quotes })
    .from(quoteLinks)
    .innerJoin(quoteSigners, eq(quoteSigners.id, quoteLinks.signerId))
    .innerJoin(quotes, eq(quotes.id, quoteSigners.quoteId))
    .where(and(eq(quoteLinks.tokenHash, sha256(token)), isNull(quotes.deletedAt)));
  if (!row) return null;
  const state: LinkState = row.link.revokedAt
    ? "revoked"
    : row.link.expiresAt <= now
      ? "expired"
      : "ok";
  return { ...row, state };
}
