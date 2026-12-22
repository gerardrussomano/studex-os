import "server-only";
import { and, asc, desc, eq, isNull, lte } from "drizzle-orm";
import {
  contacts,
  invoices,
  organisations,
  projects,
  recurringInvoices,
  tradeNames,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import type { BrandFilter } from "@/lib/brand-filter";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { todayInAmsterdam } from "@/lib/format";
import { notifyTeam } from "@/lib/notifications/team";
import type { VatCode } from "@/lib/vat";
import { issueInvoice } from "./issue";
import { nextRun, runPeriod } from "./recurrence";
import type { RecurringValues } from "./schemas";
import { invoiceEmail, sendInvoice } from "./send";
import { createDraft, customerColumns, customerName, customerRef } from "./service";

export async function saveRecurring(v: RecurringValues, userId: string): Promise<string> {
  const { id, customer, lines, ...values } = v;
  return db.transaction(async (tx) => {
    const [before] = id
      ? await tx.select().from(recurringInvoices).where(eq(recurringInvoices.id, id)).for("update")
      : [];
    if (id && !before) throw new UserError("common.notFound");
    const moved = !before || before.nextRunDate !== v.nextRunDate;
    // A date in the past would create every missed invoice at once.
    if (moved && v.nextRunDate < todayInAmsterdam())
      throw new UserError("invoices.errors.pastRun", "nextRunDate");
    const row = {
      ...values,
      ...customerRef(customer),
      anchorDay: moved ? Number(v.nextRunDate.slice(8)) : before.anchorDay,
      lines: lines.map((l) => ({
        serviceId: l.serviceId ?? undefined,
        description: l.description,
        quantity: String(l.quantity),
        unitPriceCents: l.unitPriceCents,
        vatCode: l.vatCode,
      })),
    };
    const [after] = before
      ? await tx
          .update(recurringInvoices)
          .set({ ...row, ...(before.active === "ended" ? { active: "active" as const } : {}) })
          .where(eq(recurringInvoices.id, before.id))
          .returning()
      : await tx.insert(recurringInvoices).values(row).returning();
    await recordAudit(
      {
        userId,
        action: before ? "update" : "create",
        entityType: "recurring_invoice",
        entityId: after.id,
        before,
        after,
      },
      tx,
    );
    return after.id;
  });
}

export async function setRecurringState(
  id: string,
  active: "active" | "paused" | "ended",
  userId: string,
) {
  const today = todayInAmsterdam();
  await db.transaction(async (tx) => {
    const [before] = await tx
      .select()
      .from(recurringInvoices)
      .where(eq(recurringInvoices.id, id))
      .for("update");
    if (!before) throw new UserError("common.notFound");
    let next = before.nextRunDate;
    // The time it was paused isn't invoiced afterwards.
    if (active === "active")
      while (next < today) next = nextRun(next, before.interval, before.anchorDay);
    if (active === "active" && before.endDate && next > before.endDate)
      throw new UserError("invoices.errors.recurringOver");
    const [after] = await tx
      .update(recurringInvoices)
      .set({ active, nextRunDate: next })
      .where(eq(recurringInvoices.id, id))
      .returning();
    await recordAudit(
      { userId, action: "update", entityType: "recurring_invoice", entityId: id, before, after },
      tx,
    );
  });
}

/** Makes the next invoice of one agreement if it is due. Null when there is nothing to do. */
async function runOne(id: string, today: string) {
  return db.transaction(async (tx) => {
    const [r] = await tx
      .select()
      .from(recurringInvoices)
      .where(eq(recurringInvoices.id, id))
      .for("update");
    if (!r || r.active !== "active" || r.nextRunDate > today) return null;
    if (r.endDate && r.nextRunDate > r.endDate) {
      await tx
        .update(recurringInvoices)
        .set({ active: "ended" })
        .where(eq(recurringInvoices.id, id));
      return null;
    }
    const period = runPeriod(r.nextRunDate, r.interval, r.anchorDay);
    const { invoice } = await createDraft(
      tx,
      {
        tradeNameId: r.tradeNameId,
        customerContactId: r.customerContactId,
        customerOrganisationId: r.customerOrganisationId,
        projectId: r.projectId,
        language: r.language,
        recurringInvoiceId: r.id,
        serviceDateFrom: period.from,
        serviceDateTo: period.to,
        lines: r.lines.map((l) => ({
          ...l,
          quantity: Number(l.quantity),
          vatCode: l.vatCode as VatCode,
        })),
      },
      null,
      today,
    );
    const next = nextRun(r.nextRunDate, r.interval, r.anchorDay);
    await tx
      .update(recurringInvoices)
      .set({
        nextRunDate: next,
        lastRunAt: new Date(),
        active: r.endDate && next > r.endDate ? "ended" : "active",
      })
      .where(eq(recurringInvoices.id, id));
    return { r, invoice };
  });
}

/**
 * The scheduled run. The draft and the next date are saved together, so a run
 * that is repeated never makes the same period twice. Issuing and sending come
 * after: if one fails, the invoice stays as it is and both of us are told.
 */
export async function runRecurring(today = todayInAmsterdam()): Promise<string[]> {
  const due = await db
    .select({ id: recurringInvoices.id })
    .from(recurringInvoices)
    .where(and(eq(recurringInvoices.active, "active"), lte(recurringInvoices.nextRunDate, today)));
  const made: string[] = [];
  for (const { id } of due)
    for (let i = 0; i < 24; i++) {
      const run = await runOne(id, today);
      if (!run) break;
      made.push(run.invoice.id);
      let message = "invoice_recurring_draft";
      try {
        if (run.r.autoSend !== "draft") {
          await issueInvoice(run.invoice.id, null, { today });
          message = "invoice_recurring_issued";
        }
        if (run.r.autoSend === "issue_and_send") {
          const mail = await invoiceEmail(run.invoice.id);
          if (!mail.to) throw new UserError("invoices.errors.email");
          await sendInvoice({ id: run.invoice.id, ...mail }, null);
          message = "invoice_recurring_sent";
        }
      } catch (e) {
        console.error("recurring invoice", e instanceof Error ? e.message : e);
        message =
          message === "invoice_recurring_issued"
            ? "invoice_recurring_unsent"
            : "invoice_recurring_incomplete";
      }
      await notifyTeam({
        type: "invoice.recurring",
        message,
        values: { name: run.r.name },
        href: `/invoices/${run.invoice.id}`,
      });
    }
  return made;
}

const select = () =>
  db
    .select({
      recurring: recurringInvoices,
      tradeName: tradeNames.name,
      projectName: projects.name,
      ...customerColumns,
    })
    .from(recurringInvoices)
    .innerJoin(tradeNames, eq(tradeNames.id, recurringInvoices.tradeNameId))
    .leftJoin(contacts, eq(contacts.id, recurringInvoices.customerContactId))
    .leftJoin(organisations, eq(organisations.id, recurringInvoices.customerOrganisationId))
    .leftJoin(projects, eq(projects.id, recurringInvoices.projectId))
    .$dynamic();
type Row = Awaited<ReturnType<typeof select>>[number];
const flat = ({ recurring, tradeName, projectName, ...c }: Row) => ({
  ...recurring,
  tradeName,
  projectName,
  customer: customerName(c),
});
export const listRecurring = async (brand: BrandFilter) =>
  (
    await select()
      .where(brand === "all" ? undefined : eq(tradeNames.brand, brand))
      .orderBy(asc(recurringInvoices.active), asc(recurringInvoices.nextRunDate))
  ).map(flat);
export async function getRecurring(id: string) {
  const [row] = await select().where(eq(recurringInvoices.id, id));
  if (!row) return null;
  const made = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.recurringInvoiceId, id), isNull(invoices.deletedAt)))
    .orderBy(desc(invoices.createdAt))
    .limit(24);
  return { ...flat(row), invoices: made };
}
