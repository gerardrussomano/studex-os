import "server-only";
import { and, eq, inArray, isNull, lt, lte, or } from "drizzle-orm";
import { quoteLines, quotePayments, quotes } from "@/db/schema";
import { db, type Tx } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { todayInAmsterdam } from "@/lib/format";
import { docTranslator } from "@/lib/i18n/documents";
import { billTo } from "@/lib/invoices/party";
import { createDraft } from "@/lib/invoices/service";
import { notifyTeam } from "@/lib/notifications/team";
import type { VatCode } from "@/lib/vat";
import { type PaymentRow, paymentsOf, type QuoteRow, signersOf } from "./model";
import { splitPayment } from "./schedule";

/** The draft invoice of one payment. It is never issued or sent from here. */
async function draftFor(
  tx: Tx,
  q: QuoteRow,
  payment: PaymentRow,
  all: PaymentRow[],
  userId: string | null,
  today: string,
): Promise<string> {
  const lines = await tx
    .select()
    .from(quoteLines)
    .where(eq(quoteLines.quoteId, q.id))
    .orderBy(quoteLines.sortOrder);
  const groups = new Map<
    VatCode,
    { inclCents: number; names: string[]; serviceId: string | null }
  >();
  for (const l of lines) {
    const g = groups.get(l.vatCode) ?? { inclCents: 0, names: [], serviceId: l.serviceId };
    g.inclCents += l.lineExclCents + l.lineVatCents;
    g.names.push(l.description);
    if (g.serviceId !== l.serviceId) g.serviceId = null;
    groups.set(l.vatCode, g);
  }
  const parts = splitPayment(
    [...groups].map(([vatCode, g]) => ({ vatCode, inclCents: g.inclCents })),
    all.map((p) => p.amountCents),
    all.findIndex((p) => p.id === payment.id),
  );
  const t = docTranslator(q.language);
  // Whoever signed for a minor takes care of the payments.
  const guardian = (await signersOf(tx, q.id)).find((s) => s.role === "guardian");
  const payer = guardian?.contactId
    ? { customerContactId: guardian.contactId, customerOrganisationId: null }
    : await billTo(tx, { customerContactId: q.customerContactId, customerOrganisationId: null });
  const { invoice } = await createDraft(
    tx,
    {
      ...payer,
      tradeNameId: q.tradeNameId,
      projectId: q.projectId,
      quoteId: q.id,
      language: q.language,
      instalmentLabel: payment.label,
      serviceDateFrom: today,
      lines: parts.map((p) => {
        const g = groups.get(p.vatCode)!;
        return {
          serviceId: g.serviceId,
          description: t("contract.invoiceLine", {
            service: g.names.join(", "),
            number: q.number!,
          }),
          quantity: 1,
          unitPriceCents: p.inclCents,
          unitPriceInclCents: p.inclCents,
          vatCode: p.vatCode,
        };
      }),
    },
    userId,
    today,
  );
  await tx
    .update(quotePayments)
    .set({ invoiceId: invoice.id, reachedAt: payment.reachedAt ?? new Date() })
    .where(eq(quotePayments.id, payment.id));
  return invoice.id;
}
/** "When we start": straight away if they asked for it, else once the 14 days are over. */
const isDue = (q: QuoteRow, p: PaymentRow, today: string) =>
  !p.reachedAt &&
  (p.trigger === "start"
    ? Boolean(q.earlyStart) || q.withdrawUntil! < today
    : p.trigger === "date" && p.dueDate! <= today);

/** Drafts for the payments whose moment has come. */
export async function draftForPayments(
  tx: Tx,
  q: QuoteRow,
  userId: string | null,
  today: string,
): Promise<string[]> {
  if (q.status !== "accepted") return [];
  const all = await paymentsOf(tx, q.id);
  const made: string[] = [];
  for (const p of all)
    if (isDue(q, p, today)) made.push(await draftFor(tx, q, p, all, userId, today));
  return made;
}
/** A founder says the moment has come (the application went out), or makes a deleted draft again. */
export const draftForPayment = (paymentId: string, userId: string, today = todayInAmsterdam()) =>
  db.transaction(async (tx) => {
    const [found] = await tx.select().from(quotePayments).where(eq(quotePayments.id, paymentId));
    if (!found) throw new UserError("common.notFound");
    const [q] = await tx.select().from(quotes).where(eq(quotes.id, found.quoteId)).for("update");
    if (q.status !== "accepted") throw new UserError("quotes.errors.notAccepted");
    const all = await paymentsOf(tx, q.id);
    const payment = all.find((p) => p.id === paymentId)!;
    if (payment.invoiceId) throw new UserError("invoices.errors.instalmentInvoiced");
    return draftFor(tx, q, payment, all, userId, today);
  });

/** Daily: the drafts of today's payments, and a word to both founders. */
export async function prepareDuePayments(today = todayInAmsterdam()) {
  const due = await db
    .selectDistinct({ id: quotes.id })
    .from(quotePayments)
    .innerJoin(quotes, eq(quotes.id, quotePayments.quoteId))
    .where(
      and(
        eq(quotes.status, "accepted"),
        eq(quotes.flow, "contract"),
        isNull(quotes.deletedAt),
        isNull(quotePayments.reachedAt),
        inArray(quotePayments.trigger, ["start", "date"]),
        or(
          and(eq(quotePayments.trigger, "start"), lt(quotes.withdrawUntil, today)),
          and(eq(quotePayments.trigger, "start"), eq(quotes.earlyStart, true)),
          lte(quotePayments.dueDate, today),
        ),
      ),
    );
  for (const { id } of due) {
    const { made, q } = await db.transaction(async (tx) => {
      const [row] = await tx.select().from(quotes).where(eq(quotes.id, id)).for("update");
      return { made: await draftForPayments(tx, row, null, today), q: row };
    });
    for (const invoiceId of made)
      await notifyTeam({
        type: "contract.invoice",
        values: { name: q.customerSnapshot!.name, number: q.number! },
        href: `/invoices/${invoiceId}`,
      });
  }
  return due.length;
}
