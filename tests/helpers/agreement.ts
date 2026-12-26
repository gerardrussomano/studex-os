import { eq } from "drizzle-orm";
import * as s from "@/db/schema";
import { db } from "@/lib/db";
import { addDays } from "@/lib/dates";
import { todayInAmsterdam } from "@/lib/format";
import { quoteSchema } from "@/lib/invoices/schemas";
import { saveQuote } from "@/lib/quotes/service";
import { TERMS_STUDEX_ES, WITHDRAWAL_FORM_STUDEX_ES } from "@/db/seed/terms-studex-es";

/** Everybody here is made up. */
export async function fictionalStudex() {
  const [ana, marc] = await db
    .insert(s.users)
    .values([
      { email: "ana@studex.test", name: "Ana Prueba" },
      { email: "marc@studex.test", name: "Marc Prueba" },
    ])
    .returning();
  await db.insert(s.company).values({
    id: 1,
    legalName: "Studex Pruebas",
    legalForm: "eenmanszaak",
    soleProprietorUserId: ana.id,
    kvkNumber: "12345678",
    vatNumber: "NL000099998B57",
    addressLine1: "Calle Inventada 1",
    postalCode: "3511 AA",
    city: "Utrecht",
    country: "NL",
    email: "hola@studex.test",
    phone: "+31 6 00000000",
  });
  const [studex, faro] = await db
    .insert(s.tradeNames)
    .values([
      {
        slug: "studex",
        name: "Studex",
        brand: "studex" as const,
        invoicePrefix: "STX",
        creditNotePrefix: "STX-CN",
        quotePrefix: "STX-Q",
        senderName: "Studex",
        senderEmail: "hola@studex.test",
        contractSigning: true,
      },
      {
        slug: "faro",
        name: "Faro",
        brand: "faro" as const,
        invoicePrefix: "FARO",
        creditNotePrefix: "FARO-CN",
        quotePrefix: "FARO-Q",
        senderName: "Faro",
        senderEmail: "hola@faro.test",
      },
    ])
    .returning();
  const [terms] = await db
    .insert(s.termsVersions)
    .values({
      tradeNameId: studex.id,
      language: "es",
      version: 1,
      versionDate: "2026-12-01",
      status: "active",
      body: TERMS_STUDEX_ES,
      withdrawalForm: WITHDRAWAL_FORM_STUDEX_ES,
    })
    .returning();
  const [service] = await db
    .insert(s.services)
    .values({
      tradeNameId: studex.id,
      kind: "plan",
      code: "TEST-PLAN",
      name: { es: "Plan de prueba" },
      includes: { es: "Una sesión\nUna lista" },
      excludes: { es: "Traducciones juradas" },
      priceCents: 69000,
      priceIncludesVat: true,
      unit: "fixed",
      vatCode: "standard_21",
    })
    .returning();
  return { ana: ana.id, marc: marc.id, studex: studex.id, faro: faro.id, terms, service };
}
export type Fixture = Awaited<ReturnType<typeof fictionalStudex>>;

const home = {
  addressLine1: "Calle Falsa 2",
  postalCode: "08001",
  city: "Barcelona",
  country: "ES",
};
let n = 0;
export async function person(o: Partial<typeof s.contacts.$inferInsert> = {}) {
  n++;
  const [row] = await db
    .insert(s.contacts)
    .values({
      kind: "student",
      firstName: `Persona${n}`,
      lastName: "Ficticia",
      email: `persona${n}@example.test`,
      dateOfBirth: "2000-05-05",
      ...home,
      ...o,
    })
    .returning();
  return row;
}
export async function minor() {
  const parent = await person({ kind: "parent", dateOfBirth: null, firstName: "Madre" });
  const child = await person({
    dateOfBirth: addDays(todayInAmsterdam(), -16 * 365),
    payerContactId: parent.id,
  });
  return { parent, child };
}
/** A quote as the form sends it. */
export const contractFor = (fx: Fixture, contactId: string, o: Record<string, unknown> = {}) =>
  saveQuote(
    quoteSchema.parse({
      tradeNameId: fx.studex,
      customer: `contact:${contactId}`,
      language: "es",
      validUntil: addDays(todayInAmsterdam(), 30),
      introText: "",
      pricesIncludeVat: true,
      lines: [
        {
          id: "",
          serviceId: fx.service.id,
          description: "Plan de prueba",
          quantity: "1",
          unitPriceCents: "690",
          vatCode: "standard_21",
        },
      ],
      ...o,
    }),
    fx.ana,
  );
export const readQuote = async (id: string) =>
  (await db.select().from(s.quotes).where(eq(s.quotes.id, id)))[0];
