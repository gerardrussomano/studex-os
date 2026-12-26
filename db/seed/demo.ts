/**
 * Demo data for local development (fictional people only). Goes through the
 * real services, so it obeys the same rules as the app. Dates are relative to
 * today so lists, reminders and reports have something current to show.
 *
 *   pnpm db:seed && pnpm db:seed:demo
 *
 * Refuses to run in production, against a hosted database, or when there are
 * already contacts.
 */
import "dotenv/config";

import { deployEnv } from "../../lib/deploy-env";

const url = deployEnv(process.env).DATABASE_URL ?? "";
// A preview has a database of its own (deployEnv throws otherwise).
const preview = process.env.VERCEL_ENV === "preview";
if (process.env.VERCEL_ENV === "production") {
  console.log("demo seed: never in production");
  process.exit(0);
}
if (!preview && (process.env.VERCEL_ENV || !/@(localhost|127\.0\.0\.1)[:/]/.test(url))) {
  console.error("demo seed: only for a local or preview database");
  process.exit(1);
}
// Nothing here may reach a real inbox, payment provider or AI service.
for (const k of ["RESEND_API_KEY", "MOLLIE_API_KEY", "ANTHROPIC_API_KEY"]) delete process.env[k];

async function main() {
  const { db } = await import("@/lib/db");
  const s = await import("@/db/schema");
  const { asc } = await import("drizzle-orm");
  const [existing] = await db.select({ id: s.contacts.id }).from(s.contacts).limit(1);
  if (existing) {
    console.log("demo seed: skipped, there are contacts already");
    return;
  }
  const people = await db.select().from(s.users).orderBy(asc(s.users.createdAt)).limit(2);
  const tradeNames = await db.select().from(s.tradeNames);
  const ctx = {
    db,
    s,
    ana: people[0].id,
    marc: (people[1] ?? people[0]).id,
    studex: tradeNames.find((t) => t.slug === "studex")!.id,
    faro: tradeNames.find((t) => t.slug === "faro")!.id,
  };
  const { seedCrm } = await import("./demo-crm");
  const crm = await seedCrm(ctx);
  const { seedTime } = await import("./demo-time");
  await seedTime(ctx, crm);
  const { seedBook } = await import("./demo-book");
  await seedBook(ctx, crm);
  const { seedInvoices } = await import("./demo-invoices");
  await seedInvoices(ctx, crm);
  const { seedDocuments } = await import("./demo-documents");
  await seedDocuments(ctx, crm);
  console.log("demo seed: ok");
}
main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
