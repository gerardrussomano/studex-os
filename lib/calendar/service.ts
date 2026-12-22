import "server-only";
import { and, asc, eq, gte, inArray, isNotNull, isNull, lte } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  applications,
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
import { addDays, amsterdamParts, amsterdamToUtc } from "@/lib/dates";
import { formatMoney } from "@/lib/format";
import type { AnyTranslator } from "@/lib/i18n/translator";
import {
  deadlineTitle,
  documentTitle,
  expiringDocuments,
  listReminders,
  openDeadlines,
} from "@/lib/reminders/service";
import { listTasks } from "@/lib/tasks/service";
import { taxEventTitle } from "@/lib/tax-calendar/titles";
import { LAYERS, type Layer } from "./layers";

export interface CalendarItem {
  id: string;
  layer: Layer;
  date: string;
  time: string | null;
  title: string;
  detail?: string;
  href: string | null;
  done: boolean;
  /** Tax events only. */
  official?: boolean;
  effectiveDate?: string;
  taxEventId?: string;
  reminderId?: string;
  userId?: string | null;
}

/** Everything with a date, from the five layers, sorted. */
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
          userId: r.userId,
        });
      }
  }
  if (layers.has("student")) {
    const [deadlines, documents, selections] = await Promise.all([
      openDeadlines(f.from, f.to),
      expiringDocuments(f.from, f.to),
      db
        .select({
          id: applications.id,
          date: applications.selectionDate,
          university: applications.university,
          projectId: applications.projectId,
          first: contacts.firstName,
          last: contacts.lastName,
          owner: projects.ownerUserId,
          tradeNameId: projects.tradeNameId,
        })
        .from(applications)
        .innerJoin(projects, eq(projects.id, applications.projectId))
        .innerJoin(contacts, eq(contacts.id, applications.studentContactId))
        .where(
          and(
            isNull(applications.deletedAt),
            isNull(projects.deletedAt),
            isNotNull(applications.selectionDate),
            gte(applications.selectionDate, f.from),
            lte(applications.selectionDate, f.to),
          ),
        ),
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
          title: documentTitle(t, d),
          href: d.projectId ? `/projects/${d.projectId}?tab=documents` : `/contacts/${d.contactId}`,
          done: false,
          userId: d.ownerUserId,
        });
    for (const s of selections)
      if (mine(s.owner) && inBrand(s.tradeNameId))
        out.push({
          id: `selection-${s.id}`,
          layer: "student",
          date: s.date!,
          time: null,
          title: deadlineTitle(t, {
            student: [s.first, s.last].filter(Boolean).join(" "),
            university: s.university,
            kind: "selection",
            label: "",
          }),
          href: `/projects/${s.projectId}?tab=applications`,
          done: false,
          userId: s.owner,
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

/** The closest open tax or student deadline (dashboard card, weekly email). */
export async function nextDeadline(
  t: AnyTranslator,
  today: string,
  brand: BrandFilter = "all",
  onlyTax = false,
) {
  const items = await calendarItems(t, {
    from: today,
    to: addDays(today, 730),
    layers: onlyTax ? ["tax"] : ["tax", "student"],
    brand,
  });
  return items.find((i) => !i.done && (i.layer === "student" || i.official)) ?? null;
}
