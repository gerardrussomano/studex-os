import "server-only";
import { eq } from "drizzle-orm";
import {
  contacts,
  type LocalizedText,
  organisations,
  type PartySnapshot,
  tradeNames,
} from "@/db/schema";
import { getCompany } from "@/lib/company";
import { fullName } from "@/lib/crm/name";
import { type db, type Tx } from "@/lib/db";
import { UserError } from "@/lib/errors";
import type { DocLanguage } from "@/lib/i18n/documents";
import { getSetting } from "@/lib/settings";
import { korOn } from "@/lib/vat/kor";
import type { CustomerFields } from "./check";
import { vatFor } from "./lines";

type Reader = Tx | typeof db;
export interface CustomerRef {
  customerContactId: string | null;
  customerOrganisationId: string | null;
}
export interface Party extends CustomerRef {
  fields: CustomerFields;
  snapshot: PartySnapshot;
  /** How the emails address them. */
  greeting: string;
  email: string | null;
  language: DocLanguage;
  tradeNameId: string | null;
}

/** The person or company on a document, as they are now. */
export async function readParty(tx: Reader, ref: CustomerRef): Promise<Party> {
  const address = (r: {
    addressLine1: string | null;
    addressLine2: string | null;
    postalCode: string | null;
    city: string | null;
  }) =>
    [r.addressLine1, r.addressLine2, [r.postalCode, r.city].filter(Boolean).join(" ")].filter(
      (x): x is string => Boolean(x?.trim()),
    );
  if (ref.customerContactId) {
    const [c] = await tx.select().from(contacts).where(eq(contacts.id, ref.customerContactId));
    if (!c) throw new UserError("common.notFound", "customer");
    const name = fullName(c);
    return {
      customerContactId: c.id,
      customerOrganisationId: null,
      fields: { ...c, name, vatNumber: null },
      snapshot: {
        name,
        addressLines: address(c),
        country: c.country ?? undefined,
        email: c.email ?? undefined,
      },
      greeting: c.firstName,
      email: c.email,
      language: c.preferredLanguage,
      tradeNameId: c.tradeNameId,
    };
  }
  const [o] = await tx
    .select()
    .from(organisations)
    .where(eq(organisations.id, ref.customerOrganisationId!));
  if (!o) throw new UserError("common.notFound", "customer");
  const name = o.legalName ?? o.name;
  return {
    customerContactId: null,
    customerOrganisationId: o.id,
    fields: { ...o, name },
    snapshot: {
      name,
      addressLines: address(o),
      country: o.country ?? undefined,
      kvkNumber: o.kvkNumber ?? undefined,
      vatNumber: o.vatNumber ?? undefined,
      email: o.email ?? undefined,
    },
    greeting: o.name,
    email: o.email,
    language: o.preferredLanguage,
    tradeNameId: o.tradeNameId,
  };
}

/** Who gets the invoice: the contact's payer (a parent, a company) when there is one. */
export async function billTo(tx: Reader, ref: CustomerRef): Promise<CustomerRef> {
  if (!ref.customerContactId) return ref;
  const [c] = await tx.select().from(contacts).where(eq(contacts.id, ref.customerContactId));
  if (c?.payerContactId)
    return { customerContactId: c.payerContactId, customerOrganisationId: null };
  if (c?.payerOrganisationId)
    return { customerContactId: null, customerOrganisationId: c.payerOrganisationId };
  return ref;
}

export async function readSeller(tx: Reader, tradeNameId: string) {
  const [tradeName] = await tx.select().from(tradeNames).where(eq(tradeNames.id, tradeNameId));
  const company = await getCompany(tx);
  if (!tradeName) throw new UserError("common.notFound", "tradeNameId");
  const snapshot: PartySnapshot = {
    name: tradeName.name,
    tradeName: tradeName.name,
    legalName: company?.legalName,
    addressLines: company
      ? [
          company.addressLine1,
          company.addressLine2,
          [company.postalCode, company.city].filter(Boolean).join(" "),
        ].filter((x): x is string => Boolean(x?.trim()))
      : [],
    country: company?.country,
    kvkNumber: company?.kvkNumber ?? undefined,
    vatNumber: company?.vatNumber ?? undefined,
    iban: company?.iban ?? undefined,
    bic: company?.bic ?? undefined,
    email: tradeName.replyToEmail ?? tradeName.senderEmail ?? company?.email ?? undefined,
  };
  return { tradeName, company, snapshot };
}

/** VAT rates, KOR and the legal texts that apply on a date, in one language. */
export async function vatContext(tx: Reader, date: string, lang: DocLanguage) {
  const rates = await getSetting("vat.rates", tx);
  const korSetting = await getSetting("vat.kor", tx);
  const reverse = await getSetting("vat.reverseChargeText", tx);
  const exempt = await getSetting("vat.exemptText", tx);
  const kor = korOn(korSetting, date);
  const text = (v: LocalizedText) => v[lang]?.trim() || undefined;
  return {
    rates,
    kor,
    rule: vatFor(rates, kor),
    texts: { kor: text(korSetting.exemptionText), reverse: text(reverse), exempt: text(exempt) },
  };
}
export type VatContext = Awaited<ReturnType<typeof vatContext>>;

/** The legal sentences a document prints, in a fixed order. */
export function legalNotesFor(lines: { vatCode: string }[], v: Pick<VatContext, "kor" | "texts">) {
  const has = (code: string) => lines.some((l) => l.vatCode === code);
  return [
    has("exempt") ? (v.kor ? v.texts.kor : v.texts.exempt) : undefined,
    has("reverse_charge_eu") ? v.texts.reverse : undefined,
  ].filter((x): x is string => Boolean(x));
}
