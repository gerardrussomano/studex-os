import "server-only";
import { and, asc, eq, isNull } from "drizzle-orm";
import { contacts, organisations } from "@/db/schema";
import { fullName } from "@/lib/crm/name";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { todayInAmsterdam } from "@/lib/format";
import type { DocLanguage } from "@/lib/i18n/doc-format";
import { isCustomerRef, splitCustomer } from "@/lib/time/schemas";

export interface SendTarget {
  ref: string;
  contactId: string | null;
  organisationId: string | null;
  name: string;
  language: DocLanguage;
  tradeNameId: string | null;
  email: string | null;
  /** Their page. */
  href: string;
  /** The parent or company that pays for them. */
  payer: { name: string; email: string | null } | null;
  under16: boolean;
  /** Where an email goes unless somebody types another address, and the name it starts with. */
  proposed: { email: string | null; greeting: string; payer: boolean };
}

/** Everybody we can write to, for the customer select. */
export async function sendOptions() {
  const [people, orgs] = await Promise.all([
    db
      .select({ id: contacts.id, firstName: contacts.firstName, lastName: contacts.lastName })
      .from(contacts)
      .where(and(isNull(contacts.deletedAt), isNull(contacts.anonymisedAt)))
      .orderBy(asc(contacts.firstName), asc(contacts.lastName)),
    db
      .select({ id: organisations.id, name: organisations.name })
      .from(organisations)
      .where(and(isNull(organisations.deletedAt), isNull(organisations.anonymisedAt)))
      .orderBy(asc(organisations.name)),
  ]);
  return [
    ...people.map((c) => ({ value: `contact:${c.id}`, label: fullName(c) })),
    ...orgs.map((o) => ({ value: `organisation:${o.id}`, label: o.name })),
  ];
}

const readOrganisation = async (id: string) =>
  (
    await db
      .select()
      .from(organisations)
      .where(
        and(
          eq(organisations.id, id),
          isNull(organisations.deletedAt),
          isNull(organisations.anonymisedAt),
        ),
      )
  )[0];
const readContact = async (id: string) =>
  (
    await db
      .select()
      .from(contacts)
      .where(and(eq(contacts.id, id), isNull(contacts.deletedAt), isNull(contacts.anonymisedAt)))
  )[0];

/**
 * The customer behind "contact:<id>" or "organisation:<id>", or null when they
 * are gone. For somebody under 16 the parent's address is proposed: our privacy
 * policy asks that a parent or guardian gets in touch for them.
 */
export async function sendTarget(ref: string): Promise<SendTarget | null> {
  if (!isCustomerRef(ref)) return null;
  const { contactId, organisationId } = splitCustomer(ref);
  if (organisationId) {
    const o = await readOrganisation(organisationId);
    return o
      ? {
          ref,
          contactId,
          organisationId,
          name: o.name,
          language: o.preferredLanguage,
          tradeNameId: o.tradeNameId,
          email: o.email,
          href: `/contacts/organisations/${o.id}`,
          payer: null,
          under16: false,
          proposed: { email: o.email, greeting: o.name, payer: false },
        }
      : null;
  }
  const c = await readContact(contactId!);
  if (!c) return null;
  const [parent, company] = await Promise.all([
    c.payerContactId ? readContact(c.payerContactId) : undefined,
    c.payerOrganisationId ? readOrganisation(c.payerOrganisationId) : undefined,
  ]);
  const payer = parent
    ? { name: fullName(parent), greeting: parent.firstName, email: parent.email }
    : company
      ? { name: company.name, greeting: company.name, email: company.email }
      : null;
  const today = todayInAmsterdam();
  const sixteenSince = `${Number(today.slice(0, 4)) - 16}${today.slice(4)}`;
  const under16 = Boolean(c.dateOfBirth && c.dateOfBirth > sixteenSince);
  const toPayer = under16 && Boolean(payer?.email);
  return {
    ref,
    contactId,
    organisationId,
    name: fullName(c),
    language: c.preferredLanguage,
    tradeNameId: c.tradeNameId,
    email: c.email,
    href: `/contacts/${c.id}`,
    payer: payer && { name: payer.name, email: payer.email },
    under16,
    proposed: toPayer
      ? { email: payer!.email, greeting: payer!.greeting, payer: true }
      : { email: under16 ? null : c.email, greeting: c.firstName, payer: false },
  };
}
export async function requireTarget(ref: string): Promise<SendTarget> {
  const target = await sendTarget(ref);
  if (!target) throw new UserError("common.notFound", "customer");
  return target;
}

/** Who can get a copy: whoever pays, unless the email already goes to them. */
export const copyTo = (t: SendTarget) =>
  t.payer?.email && !t.proposed.payer ? { name: t.payer.name, email: t.payer.email } : null;
