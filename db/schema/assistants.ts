import { boolean, index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { createdAt, id } from "./_shared";
import { users } from "./auth";

const at = (name: string) => timestamp(name, { withTimezone: true });

/**
 * AI assistants that may use the app (Claude, Muse…). Each has its own row in
 * `users`, so what it adds carries its name. That address is never on the
 * allow-list: it can't sign in and never counts as a co-founder.
 */
export const assistants = pgTable("assistants", {
  id: id(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id),
  kind: text("kind", { enum: ["claude", "muse", "other"] }).notNull(),
  name: text("name").notNull(),
  /** false = it may only look things up. */
  canWrite: boolean("can_write").notNull().default(true),
  createdBy: uuid("created_by")
    .notNull()
    .references(() => users.id),
  createdAt: createdAt(),
  lastUsedAt: at("last_used_at"),
  removedAt: at("removed_at"),
});

/** Apps that registered themselves to ask for access (RFC 7591). Harmless until a founder approves one. */
export const oauthClients = pgTable("oauth_clients", {
  id: id(),
  name: text("name").notNull(),
  redirectUris: jsonb("redirect_uris").$type<string[]>().notNull(),
  /** Once a founder has approved it, it is kept: the app may come back with the same id. */
  approvedAt: at("approved_at"),
  createdAt: createdAt(),
});

/** Everything that opens the door for an assistant. Only SHA-256 hashes are stored. */
export const assistantTokens = pgTable(
  "assistant_tokens",
  {
    id: id(),
    assistantId: uuid("assistant_id")
      .notNull()
      .references(() => assistants.id, { onDelete: "cascade" }),
    /** code = one-time, after approval; key = pasted by hand in apps without a sign-in screen. */
    kind: text("kind", { enum: ["code", "access", "refresh", "key"] }).notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    /** Everything that came from one approval; revoked together. */
    grantId: uuid("grant_id").notNull(),
    clientId: uuid("client_id").references(() => oauthClients.id, { onDelete: "cascade" }),
    redirectUri: text("redirect_uri"),
    codeChallenge: text("code_challenge"),
    /** The founder who approved it. If they lose access, so does this. */
    approvedBy: uuid("approved_by")
      .notNull()
      .references(() => users.id),
    expiresAt: at("expires_at").notNull(),
    usedAt: at("used_at"),
    revokedAt: at("revoked_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("assistant_tokens_grant_idx").on(t.grantId),
    index("assistant_tokens_assistant_idx").on(t.assistantId),
  ],
);

/** What an assistant added or changed: which tool and which record, never the contents. */
export const assistantActions = pgTable(
  "assistant_actions",
  {
    id: id(),
    assistantId: uuid("assistant_id")
      .notNull()
      .references(() => assistants.id, { onDelete: "cascade" }),
    tool: text("tool").notNull(),
    href: text("href"),
    at: at("at").notNull().defaultNow(),
  },
  (t) => [index("assistant_actions_idx").on(t.assistantId, t.at)],
);
