import "server-only";
import { db, type Tx } from "@/lib/db";
import { auditLog } from "@/db/schema";

export type AuditAction =
  "create" | "update" | "delete" | "archive" | "restore" | "issue" | "anonymise" | "export";

/** Keys never written to the audit log. */
const REDACT = new Set([
  "access_token",
  "refresh_token",
  "id_token",
  "tokenHash",
  "acceptTokenHash",
]);

function clean(v: unknown): unknown {
  if (v === null || v === undefined) return null;
  return JSON.parse(
    JSON.stringify(v, (k, val) =>
      REDACT.has(k) ? "[redacted]" : val instanceof Date ? val.toISOString() : val,
    ),
  );
}

/** Only the keys that changed, so before/after stays readable. */
export function diffForAudit(
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
): { before: Record<string, unknown> | null; after: Record<string, unknown> | null } {
  if (!before || !after) return { before, after };
  const b: Record<string, unknown> = {};
  const a: Record<string, unknown> = {};
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (k === "updatedAt") continue;
    const bv = JSON.stringify(clean(before[k]));
    const av = JSON.stringify(clean(after[k]));
    if (bv !== av) {
      b[k] = before[k] ?? null;
      a[k] = after[k] ?? null;
    }
  }
  return { before: b, after: a };
}

/**
 * Records who did what, when, with before/after. Pass the transaction so
 * the audit row commits (or rolls back) with the change itself.
 */
export async function recordAudit(
  entry: {
    userId: string | null;
    action: AuditAction;
    entityType: string;
    entityId: string | number;
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
  },
  tx: Tx | typeof db = db,
) {
  const { before, after } =
    entry.action === "update"
      ? diffForAudit(entry.before ?? null, entry.after ?? null)
      : { before: entry.before ?? null, after: entry.after ?? null };
  await tx.insert(auditLog).values({
    userId: entry.userId,
    action: entry.action,
    entityType: entry.entityType,
    entityId: String(entry.entityId),
    before: clean(before) as Record<string, unknown> | null,
    after: clean(after) as Record<string, unknown> | null,
  });
}
