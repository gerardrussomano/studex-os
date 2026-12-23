import { existsSync } from "node:fs";
import postgres from "postgres";

/**
 * Each run signs in and asks for magic links several times. Start from a clean
 * rate-limit table so repeated local runs don't trip the (real) limits.
 */
export default async function globalSetup() {
  if (!process.env.DATABASE_URL && existsSync(".env")) process.loadEnvFile(".env");
  const url = process.env.DATABASE_URL;
  if (!url) return;
  if (/neon\.tech|vercel/.test(url))
    throw new Error("Refusing to run e2e setup against a hosted database");
  const sql = postgres(url, { max: 1 });
  try {
    await sql`DELETE FROM rate_limits`;
  } finally {
    await sql.end();
  }
}
