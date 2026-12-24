import "server-only";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { assistantActions, assistants, assistantTokens, oauthClients, users } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { isAllowedEmail } from "@/lib/auth/allow-list";
import { db, type Tx } from "@/lib/db";
import { env } from "@/lib/env";
import { UserError } from "@/lib/errors";
import { sha256 } from "@/lib/links";
import { isUuid } from "@/lib/utils";
import { type AssistantKind, redirectAllowed } from "./constants";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
export const LIFETIME = {
  code: 5 * MINUTE,
  access: 60 * MINUTE,
  refresh: 90 * DAY,
  key: 365 * DAY,
} as const;
type Kind = keyof typeof LIFETIME;
/** A refresh whose answer got lost may be repeated for this long; later, it counts as stolen. */
const RETRY = MINUTE;

export const mcpUrl = () => `${new URL(env().APP_URL).origin}/api/mcp`;
export const issuer = () => new URL(env().APP_URL).origin;

export interface Assistant {
  id: string;
  userId: string;
  name: string;
  kind: AssistantKind;
  canWrite: boolean;
  /** Who let this app in: "me" when it asks what is on its desk. */
  founderId: string;
}

// --- Members ------------------------------------------------------------------
export async function addAssistant(
  tx: Tx,
  v: { kind: AssistantKind; name: string; canWrite: boolean },
  founderId: string,
): Promise<string> {
  const [user] = await tx
    .insert(users)
    // ".invalid" never exists (RFC 2606): nothing can be sent there, and it can't sign in.
    .values({ email: `${randomUUID()}@assistant.invalid`, name: v.name, isPartner: false })
    .returning();
  const [row] = await tx
    .insert(assistants)
    .values({ ...v, userId: user.id, createdBy: founderId })
    .returning();
  await audit(tx, founderId, "create", null, row);
  return row.id;
}
const audit = (
  tx: Tx,
  userId: string,
  action: "create" | "update" | "delete",
  before: typeof assistants.$inferSelect | null,
  after: typeof assistants.$inferSelect | null,
) =>
  recordAudit(
    { userId, action, entityType: "assistant", entityId: (after ?? before)!.id, before, after },
    tx,
  );

async function lock(tx: Tx, id: string) {
  const [a] = await tx.select().from(assistants).where(eq(assistants.id, id)).for("update");
  if (!a || a.removedAt) throw new UserError("common.notFound");
  return a;
}
export async function setCanWrite(id: string, canWrite: boolean, founderId: string) {
  await db.transaction(async (tx) => {
    const before = await lock(tx, id);
    const [after] = await tx
      .update(assistants)
      .set({ canWrite })
      .where(eq(assistants.id, id))
      .returning();
    await audit(tx, founderId, "update", before, after);
  });
}
/** Ends its access at once. What it added stays, with its name. */
export async function removeAssistant(id: string, founderId: string) {
  await db.transaction(async (tx) => {
    const before = await lock(tx, id);
    const [after] = await tx
      .update(assistants)
      .set({ removedAt: new Date() })
      .where(eq(assistants.id, id))
      .returning();
    await tx.delete(assistantTokens).where(eq(assistantTokens.assistantId, id));
    await audit(tx, founderId, "delete", before, after);
  });
}

export async function listAssistants() {
  const rows = await db
    .select()
    .from(assistants)
    .where(isNull(assistants.removedAt))
    .orderBy(asc(assistants.createdAt));
  if (!rows.length) return [];
  const live = await db
    .select({
      assistantId: assistantTokens.assistantId,
      kind: assistantTokens.kind,
      expiresAt: assistantTokens.expiresAt,
    })
    .from(assistantTokens)
    .where(
      and(
        inArray(assistantTokens.kind, ["key", "refresh"]),
        isNull(assistantTokens.revokedAt),
        isNull(assistantTokens.usedAt),
        sql`${assistantTokens.expiresAt} > now()`,
      ),
    );
  return rows.map((a) => ({
    ...a,
    connected: live.some((t) => t.assistantId === a.id && t.kind === "refresh"),
    keyExpiresAt: live.find((t) => t.assistantId === a.id && t.kind === "key")?.expiresAt ?? null,
  }));
}
export const recentActions = (limit = 30) =>
  db
    .select({
      id: assistantActions.id,
      name: assistants.name,
      tool: assistantActions.tool,
      href: assistantActions.href,
      at: assistantActions.at,
    })
    .from(assistantActions)
    .innerJoin(assistants, eq(assistants.id, assistantActions.assistantId))
    .orderBy(desc(assistantActions.at))
    .limit(limit);

/** Keeps what it is doing from its own app, for its bubble in the office. */
export const noteWork = (id: string, tool: string) =>
  db
    .update(assistants)
    .set({ workingTool: tool, workingAt: new Date() })
    .where(eq(assistants.id, id));

// --- Tokens -------------------------------------------------------------------
async function issue(
  tx: Tx,
  kind: Kind,
  v: Pick<typeof assistantTokens.$inferInsert, "assistantId" | "grantId" | "approvedBy"> &
    Partial<typeof assistantTokens.$inferInsert>,
): Promise<string> {
  const token = `sxos_${kind}_${randomBytes(32).toString("base64url")}`;
  await tx.insert(assistantTokens).values({
    ...v,
    kind,
    tokenHash: sha256(token),
    expiresAt: new Date(Date.now() + LIFETIME[kind]),
  });
  return token;
}

/** A key for apps that ask for one instead of opening a sign-in screen. Replaces the earlier key. */
export async function createKey(assistantId: string, founderId: string): Promise<string> {
  return db.transaction(async (tx) => {
    const a = await lock(tx, assistantId);
    await tx
      .delete(assistantTokens)
      .where(and(eq(assistantTokens.assistantId, a.id), eq(assistantTokens.kind, "key")));
    const key = await issue(tx, "key", {
      assistantId,
      grantId: randomUUID(),
      approvedBy: founderId,
    });
    await recordAudit(
      {
        userId: founderId,
        action: "update",
        entityType: "assistant",
        entityId: a.id,
        before: {},
        after: { newKey: true },
      },
      tx,
    );
    return key;
  });
}

/** The assistant behind "Authorization: Bearer …", or null. */
export async function authenticate(header: string | null): Promise<Assistant | null> {
  const token = /^Bearer (sxos_(?:access|key)_[\w-]{43})$/i.exec(header ?? "")?.[1];
  if (!token) return null;
  const [row] = await db
    .select({ token: assistantTokens, assistant: assistants, founder: users.email })
    .from(assistantTokens)
    .innerJoin(assistants, eq(assistants.id, assistantTokens.assistantId))
    .innerJoin(users, eq(users.id, assistantTokens.approvedBy))
    .where(
      and(
        eq(assistantTokens.tokenHash, sha256(token)),
        inArray(assistantTokens.kind, ["access", "key"]),
        isNull(assistantTokens.revokedAt),
        isNull(assistants.removedAt),
      ),
    );
  if (!row || row.token.expiresAt <= new Date()) return null;
  if (!isAllowedEmail(row.founder, env().ALLOWED_EMAILS)) return null;
  const { id, userId, name, kind, canWrite } = row.assistant;
  await db
    .update(assistants)
    .set({ lastUsedAt: new Date() })
    .where(
      and(
        eq(assistants.id, id),
        or(isNull(assistants.lastUsedAt), lt(assistants.lastUsedAt, new Date(Date.now() - MINUTE))),
      ),
    );
  return { id, userId, name, kind, canWrite, founderId: row.token.approvedBy };
}

// --- OAuth 2.1 (authorization code + PKCE, public clients) --------------------
export async function registerClient(v: { name: string; redirectUris: string[] }) {
  // Registrations nobody approved are forgotten after a day.
  await db
    .delete(oauthClients)
    .where(
      and(isNull(oauthClients.approvedAt), lt(oauthClients.createdAt, new Date(Date.now() - DAY))),
    );
  const [row] = await db.insert(oauthClients).values(v).returning();
  return row;
}

export async function isClient(id: string) {
  if (!isUuid(id)) return false;
  const [row] = await db
    .select({ id: oauthClients.id })
    .from(oauthClients)
    .where(eq(oauthClients.id, id));
  return Boolean(row);
}

export interface AuthorizeRequest {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  state: string | null;
}
/** Checks what an app sent to /connect. Null = refuse, without sending anyone anywhere. */
export async function readAuthorizeRequest(p: Record<string, string | undefined>) {
  if (!isUuid(p.client_id ?? "") || !p.redirect_uri) return null;
  if (p.response_type !== "code" || p.code_challenge_method !== "S256") return null;
  if (!/^[\w-]{43}$/.test(p.code_challenge ?? "") || (p.state?.length ?? 0) > 2000) return null;
  if (p.resource && p.resource.replace(/\/$/, "") !== mcpUrl()) return null;
  const [client] = await db.select().from(oauthClients).where(eq(oauthClients.id, p.client_id!));
  if (!client || !redirectAllowed(client.redirectUris, p.redirect_uri)) return null;
  const request: AuthorizeRequest = {
    clientId: client.id,
    redirectUri: p.redirect_uri,
    codeChallenge: p.code_challenge!,
    state: p.state ?? null,
  };
  return { client, request };
}
/** Back to the app that asked, with the answer (and who gives it: RFC 9207). */
export function answerUrl(r: AuthorizeRequest, answer: Record<string, string>) {
  const url = new URL(r.redirectUri);
  for (const [k, v] of Object.entries({ ...answer, iss: issuer() })) url.searchParams.set(k, v);
  if (r.state !== null) url.searchParams.set("state", r.state);
  return url.href;
}
export async function approve(
  r: AuthorizeRequest,
  who: { assistantId: string } | { kind: AssistantKind; name: string; canWrite: boolean },
  founderId: string,
): Promise<string> {
  const code = await db.transaction(async (tx) => {
    const assistantId =
      "assistantId" in who
        ? (await lock(tx, who.assistantId)).id
        : await addAssistant(tx, who, founderId);
    await tx
      .update(oauthClients)
      .set({ approvedAt: new Date() })
      .where(eq(oauthClients.id, r.clientId));
    return issue(tx, "code", {
      assistantId,
      grantId: randomUUID(),
      approvedBy: founderId,
      clientId: r.clientId,
      redirectUri: r.redirectUri,
      codeChallenge: r.codeChallenge,
    });
  });
  return answerUrl(r, { code });
}

export interface TokenPair {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
}
type TokenRow = typeof assistantTokens.$inferSelect;
const pair = async (tx: Tx, t: TokenRow): Promise<TokenPair> => {
  const same = {
    assistantId: t.assistantId,
    grantId: t.grantId,
    approvedBy: t.approvedBy,
    clientId: t.clientId,
  };
  // Expired leftovers of this assistant go with each new pair.
  await tx
    .delete(assistantTokens)
    .where(
      and(
        eq(assistantTokens.assistantId, t.assistantId),
        lt(assistantTokens.expiresAt, new Date(Date.now() - DAY)),
      ),
    );
  return {
    access_token: await issue(tx, "access", same),
    token_type: "Bearer",
    expires_in: LIFETIME.access / 1000,
    refresh_token: await issue(tx, "refresh", same),
  };
};
/** The token behind a one-time secret, locked, if this client may use it. */
async function claim(tx: Tx, kind: "code" | "refresh", secret: string, clientId: string) {
  // The assistant first, then its token: the same order as removing it, so the two can't block each other.
  const [found] = await tx
    .select({ assistantId: assistantTokens.assistantId })
    .from(assistantTokens)
    .where(and(eq(assistantTokens.tokenHash, sha256(secret)), eq(assistantTokens.kind, kind)));
  if (!found) return null;
  await tx
    .select({ id: assistants.id })
    .from(assistants)
    .where(eq(assistants.id, found.assistantId))
    .for("update");
  const [row] = await tx
    .select({ token: assistantTokens, removedAt: assistants.removedAt, founder: users.email })
    .from(assistantTokens)
    .innerJoin(assistants, eq(assistants.id, assistantTokens.assistantId))
    .innerJoin(users, eq(users.id, assistantTokens.approvedBy))
    .where(and(eq(assistantTokens.tokenHash, sha256(secret)), eq(assistantTokens.kind, kind)))
    .for("update", { of: assistantTokens });
  if (!row || row.removedAt || row.token.clientId !== clientId || row.token.revokedAt) return null;
  if (!isAllowedEmail(row.founder, env().ALLOWED_EMAILS)) return null;
  // One that was used comes back as it is, also when expired: that is how a stolen one shows.
  return row.token.usedAt || row.token.expiresAt > new Date() ? row.token : null;
}
const revokeGrant = (tx: Tx, grantId: string) =>
  tx
    .update(assistantTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(assistantTokens.grantId, grantId), isNull(assistantTokens.revokedAt)));
const markUsed = (tx: Tx, id: string) =>
  tx.update(assistantTokens).set({ usedAt: new Date() }).where(eq(assistantTokens.id, id));

function verifies(verifier: string, challenge: string | null) {
  if (!challenge || !/^[\w.~-]{43,128}$/.test(verifier)) return false;
  const given = Buffer.from(createHash("sha256").update(verifier).digest("base64url"));
  const real = Buffer.from(challenge);
  return given.length === real.length && timingSafeEqual(given, real);
}

/** Null = invalid_grant. A code or refresh token that comes back a second time ends its grant. */
export async function exchangeCode(v: {
  code: string;
  clientId: string;
  redirectUri: string;
  verifier: string;
}): Promise<TokenPair | null> {
  return db.transaction(async (tx) => {
    const t = await claim(tx, "code", v.code, v.clientId);
    if (!t) return null;
    if (t.usedAt) {
      await revokeGrant(tx, t.grantId);
      return null;
    }
    await markUsed(tx, t.id);
    if (t.redirectUri !== v.redirectUri || !verifies(v.verifier, t.codeChallenge)) return null;
    return pair(tx, t);
  });
}
export async function refresh(v: { token: string; clientId: string }): Promise<TokenPair | null> {
  return db.transaction(async (tx) => {
    const t = await claim(tx, "refresh", v.token, v.clientId);
    if (!t) return null;
    if (t.usedAt && (Date.now() - t.usedAt.getTime() > RETRY || t.expiresAt <= new Date())) {
      await revokeGrant(tx, t.grantId);
      return null;
    }
    if (!t.usedAt) await markUsed(tx, t.id);
    return pair(tx, t);
  });
}
