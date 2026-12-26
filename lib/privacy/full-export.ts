import "server-only";
import { asc, eq, getTableColumns, is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import * as schema from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { type Entry, zipStream } from "@/lib/book/export";
import { type CsvValue, toCsv } from "@/lib/csv";
import { db } from "@/lib/db";
import { readFileContent } from "@/lib/files/service";

/** Sign-in data and counters: of no use elsewhere, and a risk in a downloaded file. */
const SKIPPED = new Set([
  "accounts",
  "sessions",
  "verification_tokens",
  "rate_limits",
  "assistant_tokens",
  "office_tasks",
  "oauth_clients",
  "google_calendar",
  "quote_links",
]);
const SECRET = new Set(["tokenHash", "acceptTokenHash", "blobPathname"]);

export const exportedTables = () =>
  (Object.values(schema) as unknown[])
    .filter((v): v is PgTable => is(v, PgTable))
    .map((table) => ({ table, name: getTableConfig(table).name }))
    .filter((x) => !SKIPPED.has(x.name))
    .sort((a, b) => a.name.localeCompare(b.name));

const cell = (v: unknown): CsvValue =>
  v === null || v === undefined
    ? ""
    : v instanceof Date
      ? v.toISOString()
      : typeof v === "object"
        ? JSON.stringify(v)
        : (v as CsvValue);

/**
 * The whole administration in one ZIP: each table as JSON (exact) and CSV
 * (opens in a spreadsheet), and every version of every file. Read table by
 * table while it downloads.
 */
export async function fullExport(userId: string): Promise<ReadableStream<Uint8Array>> {
  const bytes = (s: string) => new TextEncoder().encode(s);
  const tables = exportedTables().flatMap(({ table, name }): Entry[] => {
    const columns = Object.keys(getTableColumns(table)).filter((k) => !SECRET.has(k));
    // The CSV follows its JSON, so each table is read once.
    let rows: Record<string, unknown>[] = [];
    return [
      {
        path: `json/${name}.json`,
        data: async () => {
          const all = (await db.select().from(table)) as Record<string, unknown>[];
          rows = all.map((r) => Object.fromEntries(columns.map((k) => [k, r[k]])));
          return bytes(JSON.stringify(rows, null, 1));
        },
      },
      {
        path: `csv/${name}.csv`,
        data: async () => {
          const csv = toCsv([columns, ...rows.map((r) => columns.map((k) => cell(r[k])))]);
          rows = [];
          return bytes(csv);
        },
      },
    ];
  });
  const versions = await db
    .select({
      id: schema.files.id,
      name: schema.files.originalName,
      deletedAt: schema.files.deletedAt,
      current: schema.files.currentVersion,
      version: schema.fileVersions.version,
    })
    .from(schema.fileVersions)
    .innerJoin(schema.files, eq(schema.files.id, schema.fileVersions.fileId))
    .orderBy(asc(schema.files.createdAt), asc(schema.fileVersions.version));
  const stored = versions
    .filter((v) => !v.deletedAt)
    .map((v): Entry => ({
      path: `archivos/${v.id}${v.version === v.current ? "" : `-v${v.version}`}-${v.name}`,
      data: async () => (await readFileContent(v.id, v.version))?.data ?? null,
    }));
  await recordAudit({ userId, action: "export", entityType: "all", entityId: "all" });
  return zipStream([...tables, ...stored], "no-leidos.txt");
}
