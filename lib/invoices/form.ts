import "server-only";
import { and, asc, eq, isNull } from "drizzle-orm";
import { contacts, organisations, projects, services, tradeNames } from "@/db/schema";
import { fullName } from "@/lib/crm/name";
import { db } from "@/lib/db";
import { todayInAmsterdam } from "@/lib/format";
import type { DocLanguage } from "@/lib/i18n/documents";
import { VAT_CODES, type VatCode } from "@/lib/vat";
import { vatContext } from "./party";

/** Everything the document form needs to fill itself in while somebody types. */
export async function documentFormData() {
  const [people, orgs, names, catalogue, projectRows, vat] = await Promise.all([
    db
      .select()
      .from(contacts)
      .where(and(isNull(contacts.deletedAt), isNull(contacts.anonymisedAt)))
      .orderBy(asc(contacts.firstName), asc(contacts.lastName)),
    db
      .select()
      .from(organisations)
      .where(isNull(organisations.deletedAt))
      .orderBy(asc(organisations.name)),
    db.select().from(tradeNames).orderBy(asc(tradeNames.sortOrder)),
    db
      .select()
      .from(services)
      .where(and(eq(services.active, true), isNull(services.deletedAt)))
      .orderBy(asc(services.sortOrder)),
    db.select().from(projects).where(isNull(projects.deletedAt)).orderBy(asc(projects.name)),
    vatContext(db, todayInAmsterdam(), "es"),
  ]);
  return {
    customers: [
      ...people.map((c) => ({
        value: `contact:${c.id}`,
        label: fullName(c),
        language: c.preferredLanguage as DocLanguage,
        /** Contracts are only for them. */
        private: c.kind !== "business",
        payer: c.payerContactId
          ? `contact:${c.payerContactId}`
          : c.payerOrganisationId
            ? `organisation:${c.payerOrganisationId}`
            : null,
      })),
      ...orgs.map((o) => ({
        value: `organisation:${o.id}`,
        label: o.name,
        language: o.preferredLanguage as DocLanguage,
        private: false,
        payer: null,
      })),
    ],
    tradeNames: names.map((n) => ({
      value: n.id,
      label: n.name,
      terms: n.paymentTermsDays,
      contracts: n.contractSigning,
    })),
    services: catalogue.map((s) => ({
      value: s.id,
      name: s.name,
      tradeNameId: s.tradeNameId,
      priceCents: s.priceCents,
      priceIncludesVat: s.priceIncludesVat,
      includes: s.includes,
      excludes: s.excludes,
      vatCode: s.vatCode,
    })),
    projects: projectRows.map((p) => ({ value: p.id, label: p.name })),
    /** What each code is charged at today, after the KOR. */
    rates: Object.fromEntries(VAT_CODES.map((c) => [c, vat.rule(c).vatRateBp])) as Record<
      VatCode,
      number
    >,
    kor: vat.kor,
  };
}
export type DocumentFormData = Awaited<ReturnType<typeof documentFormData>>;
