import "server-only";
import { and, asc, eq, gte, inArray, isNull, lt, lte } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  calls,
  contacts,
  invoices,
  organisations,
  projectInstalments,
  projects,
  recurringInvoices,
  taxEvents,
  tradeNames,
  users,
} from "@/db/schema";
import type { BrandFilter } from "@/lib/brand-filter";
import { listCalls } from "@/lib/calls/service";
import { addDays, amsterdamParts, amsterdamToUtc } from "@/lib/dates";
import { formatMoney } from "@/lib/format";
import type { AnyTranslator } from "@/lib/i18n/translator";
import {
  deadlineTitle,
  documentTitle,
  expiringDocuments,
  listReminders,
  openDeadlines,
  selectionDates,
} from "@/lib/reminders/service";
import { listTasks } from "@/lib/tasks/service";
import { taxEventTitle } from "@/lib/tax-calendar/titles";
import { LAYERS, type Layer } from "./layers";

export interface CalendarItem {
  id: string;
  layer: Layer;
  date: string;
  time: string | null;
  /** How long a call lasts. */
  minutes?: number;
  title: string;
  detail?: string;
  href: string | null;
  done: boolean;
  /** Tax events only. */
  official?: boolean;
  effectiveDate?: string;
  taxEventId?: string;
  reminderId?: string;
  /** Written by hand, so it can be edited or deleted. */
  editable?: boolean;
  notes?: string | null;
  userId?: string | null;
}

const amsterdamDay = (at: Date) => {
  const { date, time } = amsterdamParts(at);
  return { date, time };
};

/** Everything with a date, from every layer, sorted. */
export async function calendarItems(
  t: AnyTranslator,
  f: {
    from: string;
    to: string;
    layers?: readonly Layer[];
    /** Only this person's items plus shared ones. Undefined = both. */
    userId?: string;
    /** The other person's view: items of anyone but this user. */
    notUserId?: string;
    brand?: BrandFilter;
    /** Documents by their type, not the label a founder typed (which can hold an ID number). */
    plainDocuments?: boolean;
  },
): Promise<CalendarItem[]> {
  const layers = new Set(f.layers ?? LAYERS);
  const brand = f.brand ?? "all";
  const tns = await db.select().from(tradeNames);
  const inBrand = (tradeNameId: string | null | undefined) =>
    brand === "all" || !tradeNameId || tns.find((x) => x.id === tradeNameId)?.brand === brand;
  const mine = (id: string | null | undefined) =>
    !id || ((!f.userId || id === f.userId) && (!f.notUserId || id !== f.notUserId));
  const out: CalendarItem[] = [];

  if (layers.has("tasks")) {
    const rows = await listTasks({
      scope: "all",
      userId: f.userId ?? f.notUserId ?? "",
      from: f.from,
      to: f.to,
      brand,
      state: "all",
      limit: 1000,
    });
    for (const r of rows)
      if (mine(r.assigneeId))
        out.push({
          id: `task-${r.id}`,
          layer: "tasks",
          date: r.dueDate!,
          time: r.dueTime,
          title: r.title,
          detail: r.projectName ?? r.customer ?? undefined,
          href: `/tasks/${r.id}`,
          done: r.status === "done",
          userId: r.assigneeId,
        });
  }
  if (layers.has("calls")) {
    const rows = await listCalls(
      and(
        eq(calls.status, "booked"),
        gte(calls.startsAt, amsterdamToUtc(f.from)),
        lt(calls.startsAt, amsterdamToUtc(addDays(f.to, 1))),
      ),
    );
    for (const c of rows)
      if (mine(c.userId) && inBrand(c.tradeNameId))
        out.push({
          id: `call-${c.id}`,
          layer: "calls",
          ...amsterdamDay(c.startsAt),
          minutes: c.minutes,
          title: t("calls.with", { name: c.customer }),
          detail: c.person,
          href: `/send/calls/${c.id}`,
          done: false,
          userId: c.userId,
        });
  }
  if (layers.has("reminders")) {
    const rows = await listReminders(t, {
      from: amsterdamToUtc(f.from),
      to: new Date(amsterdamToUtc(addDays(f.to, 1)).getTime() - 1),
      layer: "reminders",
    });
    for (const r of rows)
      if (mine(r.userId)) {
        const p = amsterdamParts(r.dueAt);
        out.push({
          id: `reminder-${r.id}`,
          layer: "reminders",
          date: p.date,
          time: p.time,
          title: r.title,
          detail: r.notes ?? undefined,
          href: r.href,
          done: r.status === "done",
          reminderId: r.id,
          editable: r.sourceKey === null,
          notes: r.notes,
          userId: r.userId,
        });
      }
  }
  if (layers.has("student")) {
    const [deadlines, documents, selections] = await Promise.all([
      openDeadlines(f.from, f.to),
      expiringDocuments(f.from, f.to),
      selectionDates(f.from, f.to),
    ]);
    for (const d of deadlines)
      if (mine(d.ownerUserId) && inBrand(d.tradeNameId))
        out.push({
          id: `deadline-${d.id}`,
          layer: "student",
          date: d.dueDate,
          time: d.dueTime,
          title: deadlineTitle(t, d),
          href: `/projects/${d.projectId}?tab=applications`,
          done: Boolean(d.doneAt),
          userId: d.ownerUserId,
        });
    for (const d of documents)
      if (mine(d.ownerUserId) && inBrand(d.tradeNameId))
        out.push({
          id: `document-${d.id}`,
          layer: "student",
          date: d.expiresOn!,
          time: null,
          title: documentTitle(t, f.plainDocuments ? { ...d, label: null } : d),
          href: d.projectId ? `/projects/${d.projectId}?tab=documents` : `/contacts/${d.contactId}`,
          done: false,
          userId: d.ownerUserId,
        });
    for (const s of selections)
      if (mine(s.ownerUserId) && inBrand(s.tradeNameId))
        out.push({
          id: `selection-${s.id}`,
          layer: "student",
          date: s.dueDate,
          time: null,
          title: deadlineTitle(t, s),
          href: `/projects/${s.projectId}?tab=applications`,
          done: false,
          userId: s.ownerUserId,
        });
  }
  if (layers.has("finance")) {
    const [due, recurring, expected] = await Promise.all([
      db
        .select({
          i: invoices,
          first: contacts.firstName,
          last: contacts.lastName,
          org: organisations.name,
        })
        .from(invoices)
        .leftJoin(contacts, eq(contacts.id, invoices.customerContactId))
        .leftJoin(organisations, eq(organisations.id, invoices.customerOrganisationId))
        .where(
          and(
            eq(invoices.kind, "invoice"),
            inArray(invoices.status, ["issued", "sent", "partially_paid", "overdue"]),
            gte(invoices.dueDate, f.from),
            lte(invoices.dueDate, f.to),
          ),
        ),
      db
        .select()
        .from(recurringInvoices)
        .where(
          and(
            eq(recurringInvoices.active, "active"),
            gte(recurringInvoices.nextRunDate, f.from),
            lte(recurringInvoices.nextRunDate, f.to),
          ),
        ),
      db
        .select({
          i: projectInstalments,
          name: projects.name,
          price: projects.fixedPriceCents,
          tradeNameId: projects.tradeNameId,
        })
        .from(projectInstalments)
        .innerJoin(projects, eq(projects.id, projectInstalments.projectId))
        .where(
          and(
            isNull(projects.deletedAt),
            isNull(projectInstalments.invoiceId),
            gte(projectInstalments.dueDate, f.from),
            lte(projectInstalments.dueDate, f.to),
          ),
        ),
    ]);
    for (const { i, first, last, org } of due)
      if (inBrand(i.tradeNameId))
        out.push({
          id: `invoice-${i.id}`,
          layer: "finance",
          date: i.dueDate!,
          time: null,
          title: t("calendar.invoiceDue", { number: i.number ?? "" }),
          detail: `${org ?? [first, last].filter(Boolean).join(" ")} · ${formatMoney(i.totalInclCents - i.amountPaidCents)}`,
          href: `/invoices/${i.id}`,
          done: false,
        });
    for (const r of recurring)
      if (inBrand(r.tradeNameId))
        out.push({
          id: `recurring-${r.id}`,
          layer: "finance",
          date: r.nextRunDate,
          time: null,
          title: t("calendar.recurringInvoice", { name: r.name }),
          href: `/invoices/recurring/${r.id}`,
          done: false,
        });
    for (const e of expected)
      if (inBrand(e.tradeNameId)) {
        const cents =
          e.i.amountCents ?? Math.round(((e.price ?? 0) * (e.i.percentBp ?? 0)) / 10_000);
        out.push({
          id: `instalment-${e.i.id}`,
          layer: "finance",
          date: e.i.dueDate!,
          time: null,
          title: t("calendar.expectedPayment", { name: `${e.name} · ${e.i.label}` }),
          detail: cents ? formatMoney(cents) : undefined,
          href: `/projects/${e.i.projectId}?tab=invoices`,
          done: false,
        });
      }
  }
  if (layers.has("tax")) {
    const rows = await db
      .select({ e: taxEvents, person: users.name })
      .from(taxEvents)
      .leftJoin(users, eq(users.id, taxEvents.userId))
      .where(and(gte(taxEvents.dueDate, f.from), lte(taxEvents.dueDate, f.to)))
      .orderBy(asc(taxEvents.dueDate));
    for (const { e, person } of rows)
      if (mine(e.userId))
        out.push({
          id: `tax-${e.id}`,
          layer: "tax",
          date: e.dueDate,
          time: null,
          title: taxEventTitle(t, e, person),
          href: e.href,
          done: Boolean(e.doneAt),
          official: e.isOfficial === "official",
          effectiveDate: e.effectiveDate,
          taxEventId: e.id,
          userId: e.userId,
        });
  }
  return out.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.time ?? "").localeCompare(b.time ?? "") ||
      a.title.localeCompare(b.title),
  );
}

/** Open official and student deadlines whose date has passed: they stay in sight until ticked. */
export async function overdueDeadlines(
  t: AnyTranslator,
  today: string,
  f: { brand?: BrandFilter; userId?: string; notUserId?: string; layers?: readonly Layer[] } = {},
) {
  const items = await calendarItems(t, {
    layers: ["tax", "student"],
    ...f,
    from: addDays(today, -365),
    to: addDays(today, -1),
  });
  return items.filter(
    (i) =>
      !i.done &&
      (i.layer === "finance" ? i.id.startsWith("invoice-") : i.official || isDeadline(i)),
  );
}
const isDeadline = (i: CalendarItem) =>
  i.id.startsWith("deadline-") || i.id.startsWith("document-");

/** The most pressing open tax or student deadline: an overdue one first (dashboard card, weekly email). */
export async function nextDeadline(
  t: AnyTranslator,
  today: string,
  brand: BrandFilter = "all",
  onlyTax = false,
) {
  const layers: Layer[] = onlyTax ? ["tax"] : ["tax", "student"];
  const [overdue] = await overdueDeadlines(t, today, { brand, layers });
  if (overdue) return overdue;
  const items = await calendarItems(t, { from: today, to: addDays(today, 730), layers, brand });
  return items.find((i) => !i.done && (i.layer === "student" || i.official)) ?? null;
}
