import "server-only";
import { and, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import {
  contacts,
  invoices,
  projects,
  quotes,
  quoteSigners,
  tradeNames,
  withdrawals,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { addDays, amsterdamToUtc, diffDays } from "@/lib/dates";
import { db, type Tx } from "@/lib/db";
import { sendCustomerEmail } from "@/lib/email/customer";
import { fillEmail } from "@/lib/email/templates";
import { UserError } from "@/lib/errors";
import { todayInAmsterdam } from "@/lib/format";
import { type DocLanguage, docTranslator, formatDocDate } from "@/lib/i18n/documents";
import { notifyTeam } from "@/lib/notifications/team";
import { signedMoment } from "./labels";
import { readLink } from "./links";
import type { QuoteRow } from "./model";
import { holdUntil } from "./period";

/** The money goes back within 14 days of the withdrawal (art. 6:230r BW). */
export const REFUND_DAYS = 14;
export type WithdrawalRow = typeof withdrawals.$inferSelect;

/** What somebody confirms, word for word. It is what the receipt repeats. */
export const withdrawalStatement = (
  lang: DocLanguage,
  v: { reference: string; name: string; email: string },
) => docTranslator(lang)("withdraw.statement", v);

/** Withdrawing is possible from the moment they have signed, before we do. */
export const canWithdraw = (q: QuoteRow, today: string) =>
  q.status === "partially_signed" ||
  (q.status === "accepted" && Boolean(q.withdrawUntil && today <= q.withdrawUntil));

interface Request {
  name: string;
  email: string;
  reference: string;
  language: DocLanguage;
  source: WithdrawalRow["source"];
  receivedAt: Date;
}
async function record(tx: Tx, quoteId: string | null, r: Request, userId: string | null) {
  const received = todayInAmsterdam(r.receivedAt);
  let q: QuoteRow | null = null;
  if (quoteId) {
    [q = null] = await tx.select().from(quotes).where(eq(quotes.id, quoteId)).for("update");
    const [already] = await tx.select().from(withdrawals).where(eq(withdrawals.quoteId, quoteId));
    if (already) return { row: already, quote: q, fresh: false };
  }
  const inTime = q ? canWithdraw(q, received) : null;
  const [row] = await tx
    .insert(withdrawals)
    .values({
      quoteId: q?.id,
      name: r.name,
      email: r.email,
      contractReference: r.reference,
      statement: withdrawalStatement(r.language, r),
      source: r.source,
      receivedAt: r.receivedAt,
      inTime,
      refundDueOn: addDays(received, REFUND_DAYS),
    })
    .returning();
  if (q && inTime) await close(tx, q, userId);
  return { row, quote: q, fresh: true };
}
async function close(tx: Tx, q: QuoteRow, userId: string | null) {
  const [after] = await tx
    .update(quotes)
    .set({ status: "withdrawn" })
    .where(eq(quotes.id, q.id))
    .returning();
  await recordAudit(
    { userId, action: "update", entityType: "quote", entityId: q.id, before: q, after },
    tx,
  );
}

/** Receipt with what was sent and when it came in, then a word to both founders. */
async function afterwards(
  row: WithdrawalRow,
  q: QuoteRow | null,
  language: DocLanguage,
): Promise<boolean> {
  const [tradeName] = await db
    .select()
    .from(tradeNames)
    .where(q ? eq(tradeNames.id, q.tradeNameId) : eq(tradeNames.contractSigning, true))
    .orderBy(tradeNames.sortOrder)
    .limit(1);
  const t = docTranslator(language);
  const sent = await fillEmail("withdrawal_receipt", language, tradeName.id, {
    name: row.name.split(" ")[0],
    number: row.contractReference,
    tradeName: tradeName.name,
    received: signedMoment(row.receivedAt, language),
  })
    .then((text) =>
      sendCustomerEmail({
        tradeName,
        language,
        to: row.email,
        subject: text.subject,
        // The proof itself doesn't depend on a text somebody can edit.
        body: `${text.body}\n\n—\n${t("withdraw.receiptTitle")}\n${row.statement}\n${t(
          "withdraw.receivedOn",
          { at: signedMoment(row.receivedAt, language) },
        )}`,
        templateKey: "withdrawal_receipt",
        entityType: "quote",
        entityId: q?.id ?? row.id,
      }),
    )
    .then(() => true)
    .catch((e) => {
      console.error("withdrawal receipt failed", e instanceof Error ? e.message : e);
      return false;
    });
  if (sent)
    await db
      .update(withdrawals)
      .set({ receiptSentAt: new Date() })
      .where(eq(withdrawals.id, row.id));
  await notifyTeam({
    type: "contract.withdrawn",
    message: !q ? "contract_withdrawn_unknown" : row.inTime ? undefined : "contract_withdrawn_late",
    values: {
      name: row.name,
      number: row.contractReference,
      date: formatDocDate(row.refundDueOn, "es"),
    },
    href: q ? `/invoices/quotes/${q.id}` : "/invoices/withdrawals",
  });
  return sent;
}

/** From the customer's own link: second step, already confirmed. */
export async function withdrawByLink(token: string, v: { name: string; email: string }) {
  const now = new Date();
  const done = await db.transaction(async (tx) => {
    const found = await readLink(token, tx, now);
    if (!found || found.state !== "ok" || !found.signer.signedAt) return null;
    const res = await record(
      tx,
      found.quote.id,
      {
        ...v,
        reference: found.quote.number!,
        language: found.quote.language,
        source: "link",
        receivedAt: now,
      },
      null,
    );
    return { ...res, language: found.quote.language };
  });
  if (!done) return null;
  const receipt = done.fresh
    ? await afterwards(done.row, done.quote, done.language)
    : Boolean(done.row.receiptSentAt);
  return { row: done.row, receipt, language: done.language };
}
/**
 * From the public page, without a link. It answers the same whether or not we know
 * the contract: what they sent is always recorded and confirmed.
 */
export async function withdrawPublicly(v: {
  name: string;
  email: string;
  reference: string;
  language: DocLanguage;
}) {
  const reference = v.reference.trim();
  const done = await db.transaction(async (tx) => {
    const [match] = await tx
      .select({ id: quotes.id })
      .from(quotes)
      .innerJoin(quoteSigners, eq(quoteSigners.quoteId, quotes.id))
      .where(
        and(
          eq(quotes.flow, "contract"),
          sql`upper(${quotes.number}) = ${reference.toUpperCase().replace(/\s/g, "")}`,
          sql`lower(${quoteSigners.email}) = ${v.email}`,
          ne(quoteSigners.role, "studex"),
          inArray(quotes.status, ["partially_signed", "accepted", "withdrawn"]),
        ),
      )
      .limit(1);
    return record(
      tx,
      match?.id ?? null,
      { ...v, reference, source: "public_page", receivedAt: new Date() },
      null,
    );
  });
  const receipt = done.fresh
    ? await afterwards(done.row, done.quote, v.language)
    : Boolean(done.row.receiptSentAt);
  return { row: done.row, receipt };
}
/** One that came by email, post or phone, entered by a founder. */
export async function recordWithdrawal(
  v: { quoteId: string; receivedOn: string },
  userId: string,
  now = new Date(),
) {
  const today = todayInAmsterdam(now);
  if (v.receivedOn > today) throw new UserError("agreements.errors.future", "receivedOn");
  const done = await db.transaction(async (tx) => {
    const [q] = await tx.select().from(quotes).where(eq(quotes.id, v.quoteId));
    if (!q || q.flow !== "contract" || !["partially_signed", "accepted"].includes(q.status))
      throw new UserError("quotes.errors.closed");
    if (q.concludedOn && v.receivedOn < q.issueDate!)
      throw new UserError("agreements.errors.paperDate", "receivedOn");
    const c = q.contractSnapshot!.student;
    return record(
      tx,
      q.id,
      {
        name: c.name,
        email: c.email,
        reference: q.number!,
        language: q.language,
        source: "founder",
        receivedAt: v.receivedOn === today ? now : amsterdamToUtc(v.receivedOn, "12:00"),
      },
      userId,
    );
  });
  if (done.fresh) await afterwards(done.row, done.quote, done.quote!.language);
}
/** Which contract a withdrawal from the public page is about. */
export async function matchWithdrawal(id: string, quoteId: string, userId: string) {
  await db.transaction(async (tx) => {
    const [w] = await tx.select().from(withdrawals).where(eq(withdrawals.id, id)).for("update");
    const [q] = await tx.select().from(quotes).where(eq(quotes.id, quoteId)).for("update");
    if (!w || w.quoteId || !q || q.flow !== "contract") throw new UserError("common.notFound");
    const [taken] = await tx.select().from(withdrawals).where(eq(withdrawals.quoteId, quoteId));
    if (taken) throw new UserError("agreements.errors.alreadyWithdrawn");
    const inTime = canWithdraw(q, todayInAmsterdam(w.receivedAt));
    await tx.update(withdrawals).set({ quoteId, inTime }).where(eq(withdrawals.id, id));
    if (inTime) await close(tx, q, userId);
  });
}

// --- Refund -----------------------------------------------------------------
/** The amount is a founder's decision. The app only writes it down and reminds. */
export async function decideRefund(v: { id: string; refundCents: number }, userId: string) {
  await update(v.id, userId, (w) => {
    if (w.refundedAt) throw new UserError("agreements.errors.refunded");
    return { refundCents: v.refundCents, refundDecidedBy: userId };
  });
}
export const markRefunded = (id: string, userId: string) =>
  update(id, userId, (w) => {
    if (w.refundCents === null) throw new UserError("agreements.errors.noAmount");
    return { refundedAt: new Date() };
  });
async function update(
  id: string,
  userId: string,
  change: (w: WithdrawalRow) => Partial<WithdrawalRow>,
) {
  await db.transaction(async (tx) => {
    const [before] = await tx
      .select()
      .from(withdrawals)
      .where(eq(withdrawals.id, id))
      .for("update");
    if (!before) throw new UserError("common.notFound");
    const [after] = await tx
      .update(withdrawals)
      .set(change(before))
      .where(eq(withdrawals.id, id))
      .returning();
    await recordAudit(
      { userId, action: "update", entityType: "withdrawal", entityId: id, before, after },
      tx,
    );
  });
}
const refundOpen = and(
  isNull(withdrawals.refundedAt),
  or(isNull(withdrawals.refundCents), ne(withdrawals.refundCents, 0)),
);
/** Daily: a week before, two days before, the day itself, and every day it is late. */
export async function remindRefunds(today = todayInAmsterdam()) {
  const rows = await db.select().from(withdrawals).where(refundOpen);
  for (const w of rows) {
    const left = diffDays(today, w.refundDueOn);
    if (![7, 2].includes(left) && left > 0) continue;
    await notifyTeam({
      type: "contract.refund",
      message: left < 0 ? "contract_refund_late" : undefined,
      values: {
        name: w.name,
        number: w.contractReference,
        date: formatDocDate(w.refundDueOn, "es"),
      },
      href: w.quoteId ? `/invoices/quotes/${w.quoteId}` : "/invoices/withdrawals",
    });
  }
}

// --- Reading ----------------------------------------------------------------
export async function withdrawalOf(quoteId: string) {
  const [row] = await db.select().from(withdrawals).where(eq(withdrawals.quoteId, quoteId));
  return row ?? null;
}
/** What they have paid so far on this contract's invoices. */
export async function paidOn(quoteId: string) {
  const [row] = await db
    .select({ paid: sql<number>`coalesce(sum(${invoices.amountPaidCents}), 0)::int` })
    .from(invoices)
    .where(and(eq(invoices.quoteId, quoteId), isNull(invoices.deletedAt)));
  return row.paid;
}
export const listWithdrawals = () =>
  db
    .select({ withdrawal: withdrawals, number: quotes.number })
    .from(withdrawals)
    .leftJoin(quotes, eq(quotes.id, withdrawals.quoteId))
    .orderBy(desc(withdrawals.receivedAt))
    .limit(200);
/** Contracts a loose withdrawal could be about. */
export const signedContracts = () =>
  db
    .select({
      id: quotes.id,
      number: quotes.number,
      name: contacts.firstName,
      last: contacts.lastName,
    })
    .from(quotes)
    .innerJoin(contacts, eq(contacts.id, quotes.customerContactId))
    .leftJoin(withdrawals, eq(withdrawals.quoteId, quotes.id))
    .where(
      and(
        eq(quotes.flow, "contract"),
        inArray(quotes.status, ["partially_signed", "accepted"]),
        isNull(withdrawals.id),
      ),
    )
    .orderBy(desc(quotes.acceptedAt));

/**
 * "Don't start before…": per project, the first day we may work. A contract without a
 * project counts for the projects of the same customer.
 */
export async function projectHolds(
  projectIds: string[],
  today = todayInAmsterdam(),
): Promise<Map<string, string>> {
  const ids = [...new Set(projectIds)];
  const out = new Map<string, string>();
  if (!ids.length) return out;
  const rows = await db
    .select({ projectId: projects.id, quote: quotes })
    .from(projects)
    .innerJoin(
      quotes,
      or(
        eq(quotes.projectId, projects.id),
        and(isNull(quotes.projectId), eq(quotes.customerContactId, projects.customerContactId)),
      ),
    )
    .where(
      and(
        inArray(projects.id, ids),
        eq(quotes.flow, "contract"),
        eq(quotes.status, "accepted"),
        isNull(quotes.deletedAt),
      ),
    );
  for (const r of rows) {
    const until = holdUntil(r.quote, today);
    if (until && until > (out.get(r.projectId) ?? "")) out.set(r.projectId, until);
  }
  return out;
}
