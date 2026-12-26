/** Applies db/migrations to DATABASE_URL_UNPOOLED (or DATABASE_URL). Used locally and in the Vercel build. */
import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { deployEnv } from "../lib/deploy-env";

const e = deployEnv(process.env);
const url = e.DATABASE_URL_UNPOOLED || e.DATABASE_URL;
if (!url) {
  console.error("migrate: DATABASE_URL is not set");
  process.exit(1);
}
const sql = postgres(url, { max: 1, onnotice: () => {} });
await migrate(drizzle(sql), { migrationsFolder: "db/migrations" });
await sql.end();
console.log("migrate: done");
