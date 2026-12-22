import postgres from "postgres";

/**
 * Gives each Vitest worker its own database (studex_test_1, _2…), created on
 * first use. Runs before any file is imported, so lib/db connects to it.
 */
const base = new URL(process.env.DATABASE_URL!);
const name = `${base.pathname.slice(1)}_${process.env.VITEST_POOL_ID ?? "1"}`;
const admin = postgres(base.href, { max: 1, onnotice: () => {} });
const [exists] = await admin`select 1 from pg_database where datname = ${name}`;
if (!exists) await admin.unsafe(`create database "${name}"`);
await admin.end();
base.pathname = `/${name}`;
process.env.DATABASE_URL = base.href;
process.env.DATABASE_URL_UNPOOLED = base.href;
process.env.FILES_DIR = `.data/test-files-${process.env.VITEST_POOL_ID ?? "1"}`;
