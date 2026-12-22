import "server-only";
import { and, asc, count, desc, eq, gte, ilike, inArray, isNull, lte, or, sql } from "drizzle-orm";
import {
  bankAccounts,
  bankImportBatches,
  bankTransactions,
  expenses,
  invoices,
  manualIncome,
  payments,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { diffDays } from "@/lib/dates";
import { db, type Tx } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { saveFile } from "@/lib/files/service";
import { storageConfigured } from "@/lib/files/storage";
import { openBalances } from "@/lib/invoices/balances";
import { deletePaymentIn, recordPayment } from "@/lib/invoices/payments";
import type { BankFormat, GenericMapping } from "./constants";
import { detectFormat, parseBankFile } from "./formats";
import { clearMatch, setMatched } from "./link";
import { surePairs } from "./pairs";

export type BankTransaction = typeof bankTransactions.$inferSelect;

// --- Accounts ---------------------------------------------------------------
export const listAccounts = () =>
  db.select().from(bankAccounts).orderBy(desc(bankAccounts.active), asc(bankAccounts.name));

export async function saveAccount(
  v: {
    id: string | null;
    name: string;
    iban: string;
    bank: BankFormat;
    active: boolean;
    mapping: GenericMapping | null;
  },
  userId: string,
): Promise<string> {
  const { id, mapping, ...rest } = v;
  const values = { ...rest, genericMapping: mapping };
  return db.transaction(async (tx) => {
    const [taken] = await tx.select().from(bankAccounts).where(eq(bankAccounts.iban, v.iban));
    if (taken && taken.id !== id) throw new UserError("bank.errors.ibanTaken", "iban");
    const [before] = id
      ? await tx.select().from(bankAccounts).where(eq(bankAccounts.id, id)).for("update")
      : [];
    if (id && !before) throw new UserError("common.notFound");
    const [after] = before
      ? await tx.update(bankAccounts).set(values).where(eq(bankAccounts.id, before.id)).returning()
      : await tx.insert(bankAccounts).values(values).returning();
    await recordAudit(
      {
        userId,
        action: before ? "update" : "create",
        entityType: "bank_account",
        entityId: after.id,
        before,
        after,
      },
      tx,
    );
    return after.id;
  });
}

// --- Import -----------------------------------------------------------------
export interface ImportSummary {
  fresh: number;
  duplicates: number;
  from: string | null;
  to: string | null;
  errors: { line: number; message: string }[];
  /** The first rows as they were read, to spot a wrong column or sign. */
  sample: { date: string; name: string | null; amountCents: number }[];
}
export async function importStatement(
  v: { accountId: string; name: string; csv: string; dryRun: boolean },
  userId: string,
): Promise<ImportSummary> {
  const [account] = await db.select().from(bankAccounts).where(eq(bankAccounts.id, v.accountId));
  if (!account) throw new UserError("common.notFound");
  const detected = detectFormat(v.csv);
  if (account.bank !== "generic" && detected !== account.bank)
    throw new UserError(detected ? "bank.errors.otherBank" : "bank.errors.format");
  const parsed = parseBankFile(
    v.csv,
    account.bank,
    (account.genericMapping ?? {}) as GenericMapping,
  );
  // ABN AMRO files carry the account number instead of the IBAN.
  if (
    parsed.accounts.some((a) => a !== account.iban && !account.iban.endsWith(a.padStart(10, "0")))
  )
    throw new UserError("bank.errors.otherAccount");
  if (!parsed.rows.length && !parsed.errors.length) throw new UserError("bank.errors.empty");
  const known = new Set<string>();
  for (let i = 0; i < parsed.rows.length; i += 1000)
    for (const r of await db
      .select({ hash: bankTransactions.dedupeHash })
      .from(bankTransactions)
      .where(
        and(
          eq(bankTransactions.bankAccountId, account.id),
          inArray(
            bankTransactions.dedupeHash,
            parsed.rows.slice(i, i + 1000).map((x) => x.hash),
          ),
        ),
      ))
      known.add(r.hash);
  const fresh = parsed.rows.filter((r) => !known.has(r.hash));
  const dates = parsed.rows.map((r) => r.date).sort();
  const summary: ImportSummary = {
    fresh: fresh.length,
    duplicates: parsed.rows.length - fresh.length,
    from: dates[0] ?? null,
    to: dates.at(-1) ?? null,
    errors: parsed.errors,
    sample: parsed.rows
      .slice(0, 4)
      .map((r) => ({ date: r.date, name: r.name ?? r.description, amountCents: r.amountCents })),
  };
  if (v.dryRun || !fresh.length) return summary;
  // Keep the bank's file with the books, where there is storage.
  const file = storageConfigured()
    ? await saveFile({
        name: v.name,
        data: new TextEncoder().encode(v.csv),
        contentType: "text/csv",
        entityType: "bank_import",
        entityId: account.id,
        userId,
      })
    : null;
  await db.transaction(async (tx) => {
    const [batch] = await tx
      .insert(bankImportBatches)
      .values({
        bankAccountId: account.id,
        format: account.bank,
        fileId: file?.id,
        rowCount: fresh.length,
        duplicateCount: summary.duplicates,
        importedBy: userId,
      })
      .returning();
    for (let i = 0; i < fresh.length; i += 500)
      await tx
        .insert(bankTransactions)
        .values(
          fresh.slice(i, i + 500).map((r) => ({
            bankAccountId: account.id,
            batchId: batch.id,
            bookingDate: r.date,
            amountCents: r.amountCents,
            counterpartyName: r.name,
            counterpartyIban: r.iban,
            description: r.description,
            reference: r.reference,
            dedupeHash: r.hash,
          })),
        )
        .onConflictDoNothing();
    await recordAudit(
      {
        userId,
        action: "create",
        entityType: "bank_import",
        entityId: batch.id,
        after: {
          fresh: summary.fresh,
          duplicates: summary.duplicates,
          from: summary.from,
          to: summary.to,
          errors: summary.errors.length,
          account: account.name,
        },
      },
      tx,
    );
  });
  return summary;
}

/** The latest imports, and how many of their rows are already settled or set aside. */
export const listBatches = (accountId?: string, limit = 5) =>
  db
    .select({
      id: bankImportBatches.id,
      importedAt: bankImportBatches.importedAt,
      rowCount: bankImportBatches.rowCount,
      account: bankAccounts.name,
      from: sql<string>`(select min(${bankTransactions.bookingDate}) from ${bankTransactions} where ${bankTransactions.batchId} = ${bankImportBatches.id})`,
      to: sql<string>`(select max(${bankTransactions.bookingDate}) from ${bankTransactions} where ${bankTransactions.batchId} = ${bankImportBatches.id})`,
      linked: sql<number>`(select count(*)::int from ${bankTransactions} where ${bankTransactions.batchId} = ${bankImportBatches.id} and ${bankTransactions.matchStatus} = 'matched')`,
    })
    .from(bankImportBatches)
    .innerJoin(bankAccounts, eq(bankAccounts.id, bankImportBatches.bankAccountId))
    .where(accountId ? eq(bankImportBatches.bankAccountId, accountId) : undefined)
    .orderBy(desc(bankImportBatches.importedAt))
    .limit(limit);

/** Takes back an import made with the wrong file or columns, while nothing in it is linked. */
export async function undoImport(id: string, userId: string) {
  await db.transaction(async (tx) => {
    const [batch] = await tx
      .select()
      .from(bankImportBatches)
      .where(eq(bankImportBatches.id, id))
      .for("update");
    if (!batch) throw new UserError("common.notFound");
    const rows = await tx
      .select({ status: bankTransactions.matchStatus })
      .from(bankTransactions)
      .where(eq(bankTransactions.batchId, id))
      .for("update");
    if (rows.some((r) => r.status === "matched")) throw new UserError("bank.errors.importUsed");
    await tx.delete(bankTransactions).where(eq(bankTransactions.batchId, id));
    await tx.delete(bankImportBatches).where(eq(bankImportBatches.id, id));
    await recordAudit(
      { userId, action: "delete", entityType: "bank_import", entityId: id, before: batch },
      tx,
    );
  });
}

// --- Transactions -----------------------------------------------------------
export interface TransactionFilters {
  state: "open" | "matched" | "ignored" | "all";
  accountId?: string;
  from?: string;
  to?: string;
  q?: string;
}
const where = (f: TransactionFilters) => {
  const like = f.q ? `%${f.q.replace(/[\\%_]/g, "\\$&")}%` : null;
  return and(
    f.state === "all"
      ? undefined
      : f.state === "open"
        ? inArray(bankTransactions.matchStatus, ["unmatched", "suggested"])
        : eq(bankTransactions.matchStatus, f.state),
    f.accountId ? eq(bankTransactions.bankAccountId, f.accountId) : undefined,
    f.from ? gte(bankTransactions.bookingDate, f.from) : undefined,
    f.to ? lte(bankTransactions.bookingDate, f.to) : undefined,
    like
      ? or(
          ilike(bankTransactions.counterpartyName, like),
          ilike(bankTransactions.description, like),
          ilike(bankTransactions.reference, like),
        )
      : undefined,
  );
};
export async function listTransactions(
  f: TransactionFilters,
  page?: { page: number; size: number },
): Promise<BankTransaction[]> {
  const q = db
    .select()
    .from(bankTransactions)
    .where(where(f))
    .orderBy(desc(bankTransactions.bookingDate), asc(bankTransactions.id));
  return page ? q.limit(page.size).offset((page.page - 1) * page.size) : q;
}
export async function countTransactions(f: TransactionFilters): Promise<number> {
  const [r] = await db.select({ n: count() }).from(bankTransactions).where(where(f));
  return r.n;
}
export async function getTransaction(id: string) {
  const [t] = await db.select().from(bankTransactions).where(eq(bankTransactions.id, id));
  return t ?? null;
}

/** What a linked transaction is linked to. */
export async function linkedTo(ids: string[]) {
  const map = new Map<string, { label: string; href: string }>();
  if (!ids.length) return map;
  const [e, p, m] = await Promise.all([
    db
      .select({ id: expenses.id, name: expenses.supplier, t: expenses.bankTransactionId })
      .from(expenses)
      .where(inArray(expenses.bankTransactionId, ids)),
    db
      .select({ id: invoices.id, name: invoices.number, t: payments.bankTransactionId })
      .from(payments)
      .innerJoin(invoices, eq(invoices.id, payments.invoiceId))
      .where(and(inArray(payments.bankTransactionId, ids), isNull(payments.deletedAt))),
    db
      .select({ name: manualIncome.description, t: manualIncome.bankTransactionId })
      .from(manualIncome)
      .where(and(inArray(manualIncome.bankTransactionId, ids), isNull(manualIncome.deletedAt))),
  ]);
  for (const x of e) map.set(x.t!, { label: x.name, href: `/book/expenses/${x.id}` });
  for (const x of p) map.set(x.t!, { label: x.name ?? "", href: `/invoices/${x.id}` });
  for (const x of m) map.set(x.t!, { label: x.name, href: "/book/income" });
  return map;
}

// --- Matching ---------------------------------------------------------------
export type MatchKind = "invoice" | "expense" | "income";
export interface MatchOption {
  kind: MatchKind;
  id: string;
  label: string;
  date: string;
  amountCents: number;
  /** Amount and name (or number) agree. */
  sure: boolean;
  /** Days from the record to the transaction. */
  days: number;
  score: number;
}
/** Legal forms, countries and particles: sharing one says nothing about who it is. */
const COMMON = new Set(
  "the and van der den het een los las del della des les sant bv nv vof ltd limited llc inc gmbh ag sa sl slu srl sarl spa plc corp corporation company group groep holding international internacional europe europa european ireland ierland netherlands nederland spain espana espanya germany deutschland france luxembourg payments payment betaling betaalautomaat pago factura factuur invoice online services service shop store winkel cafe restaurant".split(
    " ",
  ),
);
const plain = (v: string | null) =>
  (v ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
/** The words that tell one name from another ("Google Ireland Limited" → google). */
function distinctive(v: string | null): string[] {
  const own = plain(v).filter((w) => !COMMON.has(w));
  const long = own.filter((w) => w.length > 2);
  return long.length ? long : own;
}
const squash = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Everything a transaction could still settle: open invoices and expenses without one. */
async function openRecords(): Promise<MatchOption[]> {
  const [inv, exp, inc] = await Promise.all([
    openBalances(),
    db
      .select()
      .from(expenses)
      .where(
        and(
          isNull(expenses.archivedAt),
          isNull(expenses.bankTransactionId),
          eq(expenses.paidBy, "company"),
        ),
      ),
    db
      .select()
      .from(manualIncome)
      .where(and(isNull(manualIncome.deletedAt), isNull(manualIncome.bankTransactionId))),
  ]);
  return [
    ...inv.map(({ invoice: i, openCents }) => ({
      kind: "invoice" as const,
      id: i.id,
      label: `${i.number} · ${i.customerSnapshot?.name ?? ""}`,
      date: i.issueDate!,
      amountCents: openCents,
    })),
    ...exp.map((e) => ({
      kind: "expense" as const,
      id: e.id,
      label: e.supplier,
      date: e.date,
      amountCents: -e.amountInclCents,
    })),
    ...inc.map((m) => ({
      kind: "income" as const,
      id: m.id,
      label: m.description,
      date: m.date,
      amountCents: m.amountExclCents + m.vatAmountCents,
    })),
  ].map((o) => ({ ...o, sure: false, days: 0, score: 0 }));
}

/** The best candidates for each transaction, first the most likely. */
export async function suggestionsFor(
  list: BankTransaction[],
  records?: MatchOption[],
): Promise<Map<string, MatchOption[]>> {
  const open = records ?? (list.length ? await openRecords() : []);
  return new Map(
    list.map((t) => {
      const text = `${t.counterpartyName ?? ""} ${t.description ?? ""} ${t.reference ?? ""}`;
      const [flat, tokens] = [squash(text), new Set(plain(text))];
      const found = open.flatMap((o) => {
        if (o.amountCents < 0 !== t.amountCents < 0) return [];
        const same = o.amountCents === t.amountCents;
        const [first, ...rest] = o.label.split(" · ");
        const numbered = o.kind === "invoice" && flat.includes(squash(first));
        const own = distinctive(o.kind === "invoice" ? rest.join(" ") : o.label);
        const hits = own.filter((w) => tokens.has(w)).length;
        // A supplier by its own first word; a person by name and surname.
        const known =
          o.kind === "expense"
            ? own.length > 0 && tokens.has(own[0])
            : o.kind === "invoice" && hits > 0 && hits >= Math.min(2, own.length);
        // Costs are paid from a week before to two months after; invoices any time after.
        const days = diffDays(o.date, t.bookingDate);
        if (!numbered && (!same || days < -7 || (o.kind !== "invoice" && days > 60))) return [];
        const score =
          (numbered ? 8 : 0) +
          (same ? 4 : 0) +
          (known ? 3 : hits ? 1 : 0) -
          Math.min(2, Math.abs(days) / 30);
        return [{ ...o, sure: same && (numbered || known), days, score }];
      });
      return [t.id, found.sort((a, b) => b.score - a.score).slice(0, 5)];
    }),
  );
}
/** Records on the same side (money in or out), for choosing by hand. */
export const matchOptions = async (t: BankTransaction) =>
  (await openRecords())
    .filter((o) => o.amountCents < 0 === t.amountCents < 0)
    .sort((a, b) => b.date.localeCompare(a.date));

export async function matchTransaction(
  v: { id: string; kind: MatchKind; targetId: string },
  userId: string,
) {
  await db.transaction(async (tx) => {
    const t = await setMatched(
      tx,
      v.id,
      v.kind === "expense"
        ? { expenseId: v.targetId }
        : v.kind === "income"
          ? { incomeId: v.targetId }
          : {},
    );
    if (v.kind === "invoice")
      await recordPayment(
        tx,
        {
          invoiceId: v.targetId,
          amountCents: t.amountCents,
          date: t.bookingDate,
          method: "bank_transfer",
          provider: "bank",
          bankTransactionId: t.id,
        },
        userId,
      );
    await audit(tx, userId, v.id, t.matchStatus, "matched", v.targetId);
  });
}
const audit = (
  tx: Tx,
  userId: string,
  id: string,
  from: string,
  to: string,
  target: string | null = null,
) =>
  recordAudit(
    {
      userId,
      action: "update",
      entityType: "bank_transaction",
      entityId: id,
      before: { matchStatus: from, target: null },
      after: { matchStatus: to, target },
    },
    tx,
  );

export async function undoMatch(id: string, userId: string) {
  await db.transaction(async (tx) => {
    const [t] = await tx
      .select()
      .from(bankTransactions)
      .where(eq(bankTransactions.id, id))
      .for("update");
    if (!t) throw new UserError("common.notFound");
    const paid = await tx
      .select({ id: payments.id })
      .from(payments)
      .where(and(eq(payments.bankTransactionId, id), isNull(payments.deletedAt)));
    for (const p of paid) await deletePaymentIn(tx, p.id, userId);
    await clearMatch(tx, id);
    await audit(tx, userId, id, t.matchStatus, "unmatched");
  });
}
/** Transfers between own accounts, tax payments, private money: neither income nor cost. */
export async function ignoreTransaction(id: string, userId: string) {
  await db.transaction(async (tx) => {
    const [t] = await tx
      .update(bankTransactions)
      .set({ matchStatus: "ignored" })
      .where(
        and(
          eq(bankTransactions.id, id),
          inArray(bankTransactions.matchStatus, ["unmatched", "suggested"]),
        ),
      )
      .returning();
    if (!t) throw new UserError("bank.errors.alreadyMatched");
    await audit(tx, userId, id, "unmatched", "ignored");
  });
}
/** Links every open transaction whose record is beyond doubt. */
export async function matchSure(userId: string): Promise<number> {
  const all = await suggestionsFor(await listTransactions({ state: "open" }));
  const pairs = surePairs(all);
  for (const [id, targetId] of pairs) {
    const { kind } = all.get(id)!.find((o) => o.id === targetId)!;
    await matchTransaction({ id, kind, targetId }, userId);
  }
  return pairs.length;
}
