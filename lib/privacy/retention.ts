import "server-only";
import { eq, inArray, isNull, sql } from "drizzle-orm";
import { contacts, users } from "@/db/schema";
import { addDays, addMonths, amsterdamParts } from "@/lib/dates";
import { db, type Tx } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { formatDateLong } from "@/lib/format";
import { isAllowedEmail } from "@/lib/auth/allow-list";
import { env } from "@/lib/env";
import { notify } from "@/lib/notifications/service";
import { anonymiseContact } from "./anonymise";

/** What the privacy policy promises for enquiries that don't lead to a contract. */
export const ENQUIRY_MONTHS = 12;
export const NOTICE_DAYS = 14;

const customerDocs = (org: boolean) => {
  const mine = (alias: string) =>
    org
      ? sql.raw(`${alias}.customer_organisation_id in (c.organisation_id, c.payer_organisation_id)`)
      : sql.raw(`${alias}.customer_contact_id = c.id`);
  return sql`(
    exists (select 1 from projects p where ${mine("p")})
    or exists (select 1 from invoices i where ${mine("i")} and i.status <> 'draft')
    or exists (select 1 from quotes q where ${mine("q")} and q.status in ('accepted', 'converted'))
      or exists (select 1 from quotes q where ${mine("q")} and q.concluded_on is not null)
  )`;
};

interface Row extends Record<string, unknown> {
  id: string;
  payer: string | null;
  asked: boolean;
  customer: boolean;
  held: boolean;
  last: string;
}

/**
 * People who asked something and never became a customer, with the day their 12
 * months are up. Families count together: contact with the parent who pays keeps
 * the student's enquiry alive, and the other way round.
 */
async function enquiries(reader: Tx | typeof db = db) {
  const rows = await reader.execute<Row>(sql`
    select c.id, c.payer_contact_id as payer,
      (c.lead_stage is not null or c.kind in ('student', 'parent') or c.deleted_at is not null)
        as asked,
      coalesce(c.lead_stage = 'won', false)
        or c.customer_since is not null
        or ${customerDocs(false)}
        or ${customerDocs(true)}
        or exists (select 1 from applications a where a.student_contact_id = c.id)
        or exists (select 1 from quote_signers g join quotes q on q.id = g.quote_id
          where g.contact_id = c.id and q.concluded_on is not null)
        as customer,
      exists (select 1 from quotes q where q.customer_contact_id = c.id
          and q.status in ('draft', 'sent', 'viewed', 'partially_signed') and q.deleted_at is null)
        or exists (select 1 from quote_signers g join quotes q on q.id = g.quote_id
          where g.contact_id = c.id and q.deleted_at is null
          and q.status in ('draft', 'sent', 'viewed', 'partially_signed'))
        or exists (select 1 from invoices i where i.customer_contact_id = c.id
          and i.status = 'draft' and i.deleted_at is null)
        or exists (select 1 from recurring_invoices r where r.customer_contact_id = c.id
          and r.active <> 'ended')
        as held,
      to_char(greatest(
        c.created_at,
        c.lead_stage_changed_at,
        (select max(a.occurred_at) from activities a where a.contact_id = c.id
          and a.deleted_at is null and a.type in ('note', 'email', 'call', 'meeting')),
        (select max(q.sent_at) from quotes q where q.customer_contact_id = c.id),
        (select max(greatest(k.created_at, k.cancelled_at,
          case when k.status = 'booked' then k.starts_at end)) from calls k
          where k.contact_id = c.id and k.status in ('booked', 'cancelled'))
      ) at time zone 'Europe/Amsterdam', 'YYYY-MM-DD') as last
    from contacts c
    where c.anonymised_at is null`);
  const all = new Map([...rows].map((r) => [r.id, r]));
  const paysFor = new Map<string, Row[]>();
  for (const r of all.values())
    if (r.payer) paysFor.set(r.payer, [...(paysFor.get(r.payer) ?? []), r]);
  const found = new Map<string, { dueOn: string; held: boolean; paysFor: number }>();
  for (const r of all.values()) {
    const children = paysFor.get(r.id) ?? [];
    const payer = r.payer ? all.get(r.payer) : undefined;
    const family = [r, ...children, ...(payer ? [payer] : [])];
    // The project and the invoices may be in the parent's name only.
    if (!r.asked || family.some((x) => x.customer) || children.some((x) => !x.asked)) continue;
    const last = family
      .map((x) => x.last)
      .sort()
      .at(-1)!;
    found.set(r.id, {
      dueOn: addMonths(last, ENQUIRY_MONTHS),
      held: family.some((x) => x.held),
      paysFor: children.length,
    });
  }
  return found;
}

/**
 * Tells the founders 14 days ahead which enquiries reach their limit, and erases
 * the ones whose day has come. Nobody goes without that notice, however late the
 * job is; new contact, or becoming a customer, takes the date away again.
 */
export async function applyRetention(today = amsterdamParts(new Date()).date) {
  const found = await enquiries();
  const people = await db
    .select({ id: contacts.id, eraseOn: contacts.eraseOn })
    .from(contacts)
    .where(isNull(contacts.anonymisedAt));
  const announced: string[] = [];
  const ready: string[] = [];
  for (const { id, eraseOn } of people) {
    const e = found.get(id);
    let next: string | null = null;
    if (e && today >= addDays(e.dueOn, -NOTICE_DAYS)) {
      const earliest = eraseOn ?? addDays(today, NOTICE_DAYS);
      next = e.dueOn > earliest ? e.dueOn : earliest;
      if (!eraseOn) announced.push(next);
      else if (next <= today && !e.held) ready.push(id);
    }
    if (next !== eraseOn)
      await db
        .update(contacts)
        // Not an edit of the person: their "last changed" stays.
        .set({ eraseOn: next, updatedAt: sql`${contacts.updatedAt}` })
        .where(eq(contacts.id, id));
  }
  if (announced.length) await notifyRetention(announced.length, announced.sort()[0]);

  // Children first: a parent can only go when nobody is left to pay for.
  ready.sort((a, b) => found.get(a)!.paysFor - found.get(b)!.paysFor);
  const failures: unknown[] = [];
  let erased = 0;
  for (const id of ready)
    try {
      await anonymiseContact(id, null, async (tx) => {
        const now = (await enquiries(tx)).get(id);
        if (!now || now.held || now.dueOn > today) throw new UserError("common.notFound");
      });
      erased++;
    } catch (e) {
      failures.push(e);
    }
  if (failures.length)
    throw new AggregateError(failures, `${failures.length} enquiries not erased`);
  return { announced: announced.length, erased };
}

/** One message for all of them and without names: it also goes by email. */
async function notifyRetention(count: number, first: string) {
  const team = (await db.select().from(users)).filter((u) =>
    isAllowedEmail(u.email, env().ALLOWED_EMAILS),
  );
  for (const u of team)
    await notify({
      userId: u.id,
      type: "reminder.due",
      message: "retention_due",
      values: { count, date: formatDateLong(first, u.locale) },
      href: "/settings/data",
    });
}

/** The list in Settings: who has been announced, soonest first. */
export async function erasuresDue() {
  const found = await enquiries();
  if (!found.size) return [];
  const rows = await db
    .select({
      id: contacts.id,
      firstName: contacts.firstName,
      lastName: contacts.lastName,
      deletedAt: contacts.deletedAt,
      eraseOn: contacts.eraseOn,
    })
    .from(contacts)
    .where(inArray(contacts.id, [...found.keys()]))
    .orderBy(contacts.eraseOn);
  const today = amsterdamParts(new Date()).date;
  return rows.flatMap((r) => {
    const e = found.get(r.id)!;
    // Contact logged since the notice: the next run takes the date away.
    if (!r.eraseOn || today < addDays(e.dueOn, -NOTICE_DAYS)) return [];
    return [{ ...r, eraseOn: r.eraseOn, held: e.held }];
  });
}
