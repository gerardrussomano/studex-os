import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "@/db/schema";
import { env } from "@/lib/env";

/**
 * One postgres.js client per server instance. On Vercel + Neon, DATABASE_URL
 * is the pooled connection string (PgBouncer), so prepared statements are off.
 */
const globalForDb = globalThis as unknown as { __studexSql?: postgres.Sql };

const client =
  globalForDb.__studexSql ??
  postgres(env().DATABASE_URL, {
    max: Number(process.env.DB_POOL_MAX) || (process.env.VERCEL ? 1 : 10),
    prepare: false,
    idle_timeout: 20,
  });
if (process.env.NODE_ENV !== "production") globalForDb.__studexSql = client;

export const db = drizzle(client, { schema, casing: "snake_case" });
export type Db = typeof db;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export { schema };
