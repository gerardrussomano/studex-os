import "server-only";
import { and, asc, eq, inArray, isNull, ne } from "drizzle-orm";
import { invoices, projectInstalments, projects, services, timeEntries } from "@/db/schema";
import { db, type Tx } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { todayInAmsterdam } from "@/lib/format";
import { docTranslator } from "@/lib/i18n/documents";
import { localText } from "@/lib/i18n/local-text";
import { allocate } from "@/lib/vat";
import { billTo, readParty } from "./party";
import { createDraft, customerKey, customerRef, type DraftLine } from "./service";

/**
 * A draft from unbilled hours: one line per project and rate. All of one
 * customer; each entry is linked to its line, so it can't be invoiced twice.
 */
export async function draftFromHours(
  input: { customer: string; entryIds: string[]; tradeNameId?: string | null },
  userId: string,
): Promise<string> {
  return db.transaction(async (tx) => {
    const locked = await tx
      .select()
      .from(timeEntries)
      .where(inArray(timeEntries.id, input.entryIds))
      .orderBy(asc(timeEntries.date))
      .for("update");
    if (!locked.length || locked.length !== new Set(input.entryIds).size)
      throw new UserError("invoices.errors.hoursTaken");
    const projectIds = [...new Set(locked.flatMap((e) => e.projectId ?? []))];
    const projectRows = projectIds.length
      ? await tx
          .select({ p: projects, vatCode: services.vatCode })
          .from(projects)
          .leftJoin(services, eq(services.id, projects.serviceId))
          .where(inArray(projects.id, projectIds))
      : [];
    const projectOf = (id: string | null) => projectRows.find((r) => r.p.id === id);
    for (const e of locked) {
      if (e.deletedAt || !e.billable || e.invoiceLineId)
        throw new UserError("invoices.errors.hoursTaken");
      const p = projectOf(e.projectId)?.p;
      const owner = p
        ? customerKey(p)
        : customerKey({ customerContactId: e.contactId, customerOrganisationId: e.organisationId });
      if (owner !== input.customer) throw new UserError("invoices.errors.hoursCustomer");
    }
    const brands = [...new Set(projectRows.map((r) => r.p.tradeNameId))];
    if (brands.length > 1) throw new UserError("invoices.errors.mixedBrands");
    const tradeNameId = brands[0] ?? input.tradeNameId;
    if (!tradeNameId) throw new UserError("common.required", "tradeNameId");

    const payer = await readParty(tx, await billTo(tx, customerRef(input.customer)));
    const t = docTranslator(payer.language);
    const groups = new Map<string, { line: DraftLine; minutes: number; ids: string[] }>();
    for (const e of locked) {
      const row = projectOf(e.projectId);
      const key = `${e.projectId}|${e.rateCents}`;
      const g = groups.get(key) ?? {
        minutes: 0,
        ids: [],
        line: {
          description: row ? t("lines.projectHours", { name: row.p.name }) : t("lines.hours"),
          quantity: 0,
          unitPriceCents: e.rateCents ?? 0,
          serviceId: row?.p.serviceId,
          vatCode: row?.vatCode ?? "standard_21",
        },
      };
      g.minutes += e.durationMinutes;
      g.ids.push(e.id);
      groups.set(key, g);
    }
    const list = [...groups.values()];
    const { invoice, lineIds } = await createDraft(
      tx,
      {
        ...ref(payer),
        tradeNameId,
        language: payer.language,
        projectId: projectIds.length === 1 ? projectIds[0] : null,
        serviceDateFrom: locked[0].date,
        serviceDateTo: locked.at(-1)!.date,
        lines: list.map((g) => ({
          ...g.line,
          quantity: Math.round((g.minutes / 60) * 1000) / 1000,
        })),
      },
      userId,
    );
    for (const [i, g] of list.entries())
      await tx
        .update(timeEntries)
        .set({ invoiceLineId: lineIds[i] })
        .where(inArray(timeEntries.id, g.ids));
    return invoice.id;
  });
}
const ref = (p: { customerContactId: string | null; customerOrganisationId: string | null }) => ({
  customerContactId: p.customerContactId,
  customerOrganisationId: p.customerOrganisationId,
});

/** Price of each part of a plan. Percentages work on running totals: 3 × 33,33 % never lose a cent. */
export function instalmentAmounts(
  plan: { id: string; percentBp: number | null; amountCents: number | null }[],
  priceCents: number | null,
): Map<string, number | null> {
  const out = new Map<string, number | null>();
  let before = 0;
  for (const i of plan) {
    if (i.amountCents !== null) {
      out.set(i.id, i.amountCents);
      continue;
    }
    const after = before + (i.percentBp ?? 0);
    out.set(i.id, priceCents === null ? null : allocate(before, after, 10_000, priceCents));
    before = after;
  }
  return out;
}

/** A draft for one part of the project's payment plan. */
export async function draftFromInstalment(
  instalmentId: string,
  userId: string | null,
  today = todayInAmsterdam(),
): Promise<string> {
  return db.transaction(async (tx) => {
    const [head] = await tx
      .select({ projectId: projectInstalments.projectId })
      .from(projectInstalments)
      .where(eq(projectInstalments.id, instalmentId));
    if (!head) throw new UserError("common.notFound");
    const plan = await tx
      .select()
      .from(projectInstalments)
      .where(eq(projectInstalments.projectId, head.projectId))
      .orderBy(asc(projectInstalments.sortOrder))
      .for("update");
    const part = plan.find((p) => p.id === instalmentId);
    if (!part) throw new UserError("common.notFound");
    if (part.invoiceId) throw new UserError("invoices.errors.instalmentInvoiced");
    const [row] = await tx
      .select({ p: projects, service: services })
      .from(projects)
      .leftJoin(services, eq(services.id, projects.serviceId))
      .where(and(eq(projects.id, head.projectId), isNull(projects.deletedAt)));
    if (!row) throw new UserError("common.notFound");
    const amount = instalmentAmounts(plan, row.p.fixedPriceCents).get(part.id) ?? null;
    if (!amount) throw new UserError("invoices.errors.noPrice");
    const payer = await readParty(tx, await billTo(tx, row.p));
    const { invoice } = await createDraft(
      tx,
      {
        ...ref(payer),
        tradeNameId: row.p.tradeNameId,
        language: payer.language,
        projectId: row.p.id,
        instalmentLabel: part.label,
        serviceDateFrom: today,
        lines: [
          {
            serviceId: row.service?.id,
            description: row.service
              ? localText(row.service.name, payer.language) || row.p.name
              : row.p.name,
            quantity: 1,
            unitPriceCents: amount,
            vatCode: row.service?.vatCode ?? "standard_21",
          },
        ],
      },
      userId,
      today,
    );
    await tx
      .update(projectInstalments)
      .set({ invoiceId: invoice.id })
      .where(eq(projectInstalments.id, part.id));
    return invoice.id;
  });
}

/** The live invoice made from a quote, if there is one. */
export async function invoiceOfQuote(tx: Tx | typeof db, quoteId: string) {
  const [row] = await tx
    .select()
    .from(invoices)
    .where(
      and(
        eq(invoices.quoteId, quoteId),
        eq(invoices.kind, "invoice"),
        ne(invoices.status, "credited"),
        isNull(invoices.deletedAt),
      ),
    )
    .limit(1);
  return row ?? null;
}
