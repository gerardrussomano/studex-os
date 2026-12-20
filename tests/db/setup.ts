import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import * as schema from "@/db/schema";

export const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://studex:studex@localhost:5432/studex_test";

export async function freshDb() {
  const sql = postgres(TEST_DB_URL, { max: 10, onnotice: () => {} });
  await sql.unsafe(
    "DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; CREATE SCHEMA public;",
  );
  const db = drizzle(sql, { schema, casing: "snake_case" });
  await migrate(db, { migrationsFolder: "db/migrations" });
  return { sql, db };
}
