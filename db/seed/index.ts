/**
 * Seed: idempotent (safe to run twice). Phase 1 seeds the foundation:
 * both trade names and their 2027 series, default settings, tax-calendar
 * rules, expense categories and the free first-call service.
 *
 * Locally it also creates the two co-founders (from ALLOWED_EMAILS) with
 * fictional names and a fictional but well-formed company, for development.
 * On a deployment (VERCEL_ENV set) it seeds the foundation rows only: the
 * real accounts are created at first sign-in and the real company data is
 * entered in Ajustes, so nothing fictional can reach an invoice. Later phases extend this file
 * (students, applications, tasks, hours, expenses, invoices in every status).
 *
 *   pnpm db:seed
 */
import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { and, eq } from "drizzle-orm";
import * as schema from "../schema";
import { settingsDefaults } from "../../lib/settings/schema";
import { DEFAULT_TAX_RULES } from "../../lib/tax-calendar/default-rules";
import { STUDEX_PLANS } from "./plans-studex";
import { TERMS_STUDEX_ES, WITHDRAWAL_FORM_STUDEX_ES } from "./terms-studex-es";
import { deployEnv } from "../../lib/deploy-env";
import { parseAllowList } from "../../lib/auth/allow-list";

const e = deployEnv(process.env);
const url = e.DATABASE_URL_UNPOOLED || e.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const foundationOnly = process.env.VERCEL_ENV === "production";
const sql = postgres(url, { max: 1, onnotice: () => {} });
const db = drizzle(sql, { schema, casing: "snake_case" });

const FAKE_NAMES = ["Ana Martín", "Marc Puig"];

async function main() {
  // 1. Users (the two co-founders) — local development only
  const emails = foundationOnly ? [] : parseAllowList(process.env.ALLOWED_EMAILS);
  if (!foundationOnly && emails.length === 0) throw new Error("ALLOWED_EMAILS is empty");
  const userIds: string[] = [];
  for (const [i, email] of emails.entries()) {
    const [existing] = await db.select().from(schema.users).where(eq(schema.users.email, email));
    if (existing) {
      userIds.push(existing.id);
      continue;
    }
    const name = FAKE_NAMES[i] ?? email.split("@")[0];
    const [u] = await db
      .insert(schema.users)
      .values({
        email,
        name,
        initials: name
          .split(" ")
          .map((p) => p[0])
          .join("")
          .slice(0, 2)
          .toUpperCase(),
      })
      .returning();
    userIds.push(u.id);
  }

  // 2. Company (fake but well-formed data) — local development only
  if (!foundationOnly)
    await db
      .insert(schema.company)
      .values({
        id: 1,
        legalName: "Studex Academic Consulting",
        legalForm: "eenmanszaak",
        soleProprietorUserId: userIds[0],
        kvkNumber: "12345678",
        vatNumber: "NL000099998B57",
        addressLine1: "Oudegracht 1",
        postalCode: "3511 AA",
        city: "Utrecht",
        country: "NL",
        iban: "NL91ABNA0417164300",
        bic: "ABNANL2A",
        email: "hola@studexconsulting.eu",
        website: "https://studexconsulting.eu",
        startDate: "2027-01-11",
      })
      .onConflictDoNothing();

  // 3. Trade names
  const tradeNameRows = [
    {
      slug: "studex",
      name: "Studex Academic Consulting",
      brand: "studex" as const,
      invoicePrefix: "STX",
      creditNotePrefix: "STX-CN",
      quotePrefix: "STX-Q",
      senderName: "Studex Academic Consulting",
      senderEmail: "facturas@studexconsulting.eu",
      defaultLanguage: "es" as const,
      website: "https://studexconsulting.eu",
      footer: {
        es: "Gracias por confiar en Studex. By students, for students.",
        ca: "Gràcies per confiar en Studex. By students, for students.",
        en: "Thank you for trusting Studex. By students, for students.",
        nl: "Bedankt voor je vertrouwen in Studex.",
      },
      contractSigning: true,
      sortOrder: 0,
    },
    {
      slug: "faro",
      name: "Faro",
      brand: "faro" as const,
      invoicePrefix: "FARO",
      creditNotePrefix: "FARO-CN",
      quotePrefix: "FARO-Q",
      senderName: "Faro",
      senderEmail: "facturen@faro.studio",
      defaultLanguage: "nl" as const,
      footer: {
        es: "Cada negocio tiene su propia luz.",
        ca: "Cada negoci té la seva pròpia llum.",
        en: "Every business has its own light.",
        nl: "Elk bedrijf heeft zijn eigen licht.",
      },
      sortOrder: 1,
    },
  ];
  for (const t of tradeNameRows) {
    await db
      .insert(schema.tradeNames)
      .values(t)
      .onConflictDoNothing({ target: schema.tradeNames.slug });
  }
  const tns = await db.select().from(schema.tradeNames);
  for (const tn of tns) {
    for (const kind of ["invoice", "credit_note", "quote"] as const) {
      await db
        .insert(schema.numberSequences)
        .values({ tradeNameId: tn.id, kind, year: 2027, nextNumber: 1 })
        .onConflictDoNothing();
    }
  }

  // 4. Settings defaults
  for (const [key, value] of Object.entries(settingsDefaults)) {
    await db.insert(schema.settings).values({ key, value }).onConflictDoNothing();
  }

  // 5. Tax-calendar rules
  for (const r of DEFAULT_TAX_RULES) {
    await db.insert(schema.taxRules).values(r).onConflictDoNothing();
  }

  // 6. Expense categories (5.6), configurable later
  const cats: [string, string, string, string][] = [
    ["software", "Software", "Programari", "Software"],
    ["marketing", "Marketing y anuncios", "Màrqueting i anuncis", "Marketing and ads"],
    ["travel", "Viajes", "Viatges", "Travel"],
    ["office", "Oficina", "Oficina", "Office"],
    ["phone_internet", "Teléfono e internet", "Telèfon i internet", "Phone and internet"],
    ["hosting", "Hosting y dominios", "Allotjament i dominis", "Hosting and domains"],
    ["education", "Formación", "Formació", "Education"],
    ["representation", "Representación", "Representació", "Representation"],
    ["bank", "Gastos bancarios", "Despeses bancàries", "Bank costs"],
    ["other", "Otros", "Altres", "Other"],
  ];
  for (const [i, [code, es, ca, en]] of cats.entries()) {
    await db
      .insert(schema.expenseCategories)
      .values({ code, name: { es, ca, en }, sortOrder: i })
      .onConflictDoNothing();
  }

  // 7. The free first call: a 0 € service so it appears in the pipeline (5.9)
  const studex = tns.find((t) => t.slug === "studex")!;
  await db
    .insert(schema.services)
    .values({
      tradeNameId: studex.id,
      kind: "service",
      code: "STX-FREE-CALL",
      name: {
        es: "Primera llamada gratuita",
        ca: "Primera trucada gratuïta",
        en: "Free first call",
        nl: "Gratis kennismakingsgesprek",
      },
      description: { es: "Consulta inicial sin compromiso." },
      priceCents: 0,
      vatCode: "standard_21",
      unit: "fixed",
      isFreeCall: true,
    })
    .onConflictDoNothing();

  // 8. The plans on studexconsulting.eu, unless somebody already added them by hand
  const own = await db
    .select()
    .from(schema.services)
    .where(eq(schema.services.tradeNameId, studex.id));
  for (const [i, p] of STUDEX_PLANS.entries())
    if (!own.some((s) => s.code === p.code || s.name.es?.trim() === p.name.es))
      await db
        .insert(schema.services)
        .values({ ...p, tradeNameId: studex.id, unit: "fixed", sortOrder: 10 + i })
        .onConflictDoNothing();

  // 9. Studex's own general conditions in Spanish, as a draft: a founder puts them into force
  const [terms] = await db
    .select()
    .from(schema.termsVersions)
    .where(
      and(eq(schema.termsVersions.tradeNameId, studex.id), eq(schema.termsVersions.language, "es")),
    );
  if (!terms)
    await db.insert(schema.termsVersions).values({
      tradeNameId: studex.id,
      language: "es",
      version: 1,
      versionDate: new Date().toISOString().slice(0, 10),
      body: TERMS_STUDEX_ES,
      withdrawalForm: WITHDRAWAL_FORM_STUDEX_ES,
    });

  console.log(
    `seed: ok${foundationOnly ? " (foundation only)" : ""} (${userIds.length} users, ${tns.length} trade names)`,
  );
}

main()
  .then(() => sql.end())
  .catch(async (e) => {
    console.error(e);
    await sql.end();
    process.exit(1);
  });
