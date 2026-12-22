import "server-only";
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";
import {
  expenseCategories,
  expenseFiles,
  expenses,
  files,
  projects,
  tradeNames,
  users,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { setMatched } from "@/lib/bank/link";
import type { BrandFilter } from "@/lib/brand-filter";
import { db, type Tx } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { getSetting } from "@/lib/settings";
import { rateOf, vatFromInclusive } from "@/lib/vat";
import type { ExpenseValues } from "./schemas";

/** Receipts are kept until the end of the year plus the retention period. */
const retainUntil = (date: string, years: number) =>
  new Date(Date.UTC(Number(date.slice(0, 4)) + years + 1, 0, 1));

async function linkFiles(tx: Tx, expenseId: string, date: string, fileIds: string[]) {
  if (!fileIds.length) return;
  const rows = await tx.select().from(files).where(inArray(files.id, fileIds)).for("update");
  // Only receipts nobody has registered yet.
  if (
    rows.length !== new Set(fileIds).size ||
    rows.some(
      (f) => f.entityType !== "expense" || f.deletedAt || (f.entityId && f.entityId !== expenseId),
    )
  )
    throw new UserError("book.errors.receiptTaken");
  await tx
    .insert(expenseFiles)
    .values(fileIds.map((fileId) => ({ expenseId, fileId })))
    .onConflictDoNothing();
  await tx
    .update(files)
    .set({
      entityId: expenseId,
      retainUntil: retainUntil(date, await getSetting("retention.years")),
    })
    .where(inArray(files.id, fileIds));
}

export async function saveExpense(
  v: ExpenseValues,
  userId: string,
): Promise<{ id: string; duplicate: boolean }> {
  const rates = await getSetting("vat.rates");
  const rate = rateOf(v.vatCode, rates);
  const most = rate ? vatFromInclusive(v.amountInclCents, rate) : 0;
  // A few cents of room: a receipt rounds each of its lines.
  if (rate && v.vatAmountCents !== null && Math.abs(v.vatAmountCents) > Math.abs(most) + 5)
    throw new UserError("book.errors.vatTooHigh", "vatAmountCents");
  const paidByBank = (linked: string | null) => {
    if (linked && v.paidBy !== "company") throw new UserError("book.errors.paidByBank", "paidBy");
  };
  return db.transaction(async (tx) => {
    const values = {
      supplier: v.supplier,
      date: v.date,
      categoryId: v.categoryId,
      tradeNameId: v.tradeNameId,
      description: v.description,
      amountInclCents: v.amountInclCents,
      vatCode: v.vatCode,
      vatAmountCents: rate ? (v.vatAmountCents ?? most) : 0,
      paidBy: v.paidBy === "company" ? ("company" as const) : ("user" as const),
      paidByUserId: v.paidBy === "company" ? null : v.paidBy,
      paymentMethod: v.paymentMethod,
      projectId: v.projectId,
      notes: v.notes,
    };
    let id = v.id;
    if (id) {
      const [before] = await tx.select().from(expenses).where(eq(expenses.id, id)).for("update");
      if (!before) throw new UserError("common.notFound");
      paidByBank(before.bankTransactionId);
      const [after] = await tx
        .update(expenses)
        .set({
          ...values,
          // Another payer has not been paid back yet.
          reimbursedAt: before.paidByUserId === values.paidByUserId ? before.reimbursedAt : null,
        })
        .where(eq(expenses.id, id))
        .returning();
      await recordAudit(
        { userId, action: "update", entityType: "expense", entityId: id, before, after },
        tx,
      );
      if (before.date !== v.date) {
        const linked = await tx.select().from(expenseFiles).where(eq(expenseFiles.expenseId, id));
        if (linked.length)
          await tx
            .update(files)
            .set({ retainUntil: retainUntil(v.date, await getSetting("retention.years")) })
            .where(
              inArray(
                files.id,
                linked.map((l) => l.fileId),
              ),
            );
      }
    } else {
      paidByBank(v.bankTransactionId);
      const [row] = await tx
        .insert(expenses)
        .values({ ...values, ocrSuggestion: v.ocr ?? null, createdBy: userId })
        .returning();
      id = row.id;
      await recordAudit(
        { userId, action: "create", entityType: "expense", entityId: id, after: row },
        tx,
      );
      if (v.bankTransactionId) await setMatched(tx, v.bankTransactionId, { expenseId: id });
    }
    await linkFiles(tx, id, v.date, v.fileIds);
    const [{ n }] = await tx
      .select({ n: count() })
      .from(expenses)
      .where(
        and(
          ne(expenses.id, id),
          isNull(expenses.archivedAt),
          eq(expenses.date, v.date),
          eq(expenses.amountInclCents, v.amountInclCents),
          ilike(expenses.supplier, v.supplier.replace(/[\\%_]/g, "\\$&")),
        ),
      );
    return { id, duplicate: n > 0 };
  });
}

/** Receipts are never deleted. An archived expense leaves the reports and keeps its files. */
export async function archiveExpense(id: string, archived: boolean, userId: string) {
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(expenses).where(eq(expenses.id, id)).for("update");
    if (!before) throw new UserError("common.notFound");
    if (archived && before.bankTransactionId) throw new UserError("book.errors.matched");
    const [after] = await tx
      .update(expenses)
      .set({ archivedAt: archived ? new Date() : null })
      .where(eq(expenses.id, id))
      .returning();
    await recordAudit(
      {
        userId,
        action: archived ? "archive" : "restore",
        entityType: "expense",
        entityId: id,
        before,
        after,
      },
      tx,
    );
  });
}

export async function setReimbursed(ids: string[], done: boolean, userId: string) {
  await db.transaction(async (tx) => {
    const rows = await tx.select().from(expenses).where(inArray(expenses.id, ids)).for("update");
    for (const before of rows) {
      if (before.paidBy !== "user" || Boolean(before.reimbursedAt) === done) continue;
      const [after] = await tx
        .update(expenses)
        .set({ reimbursedAt: done ? new Date() : null })
        .where(eq(expenses.id, before.id))
        .returning();
      await recordAudit(
        { userId, action: "update", entityType: "expense", entityId: before.id, before, after },
        tx,
      );
    }
  });
}

export interface ExpenseFilters {
  from?: string;
  to?: string;
  categoryId?: string;
  brand?: BrandFilter;
  projectId?: string;
  q?: string;
  /** Paid by one of us and not paid back yet. */
  owed?: boolean;
  noReceipt?: boolean;
  archived?: boolean;
}
export const expenseWhere = (f: ExpenseFilters) =>
  and(
    f.archived ? isNotNull(expenses.archivedAt) : isNull(expenses.archivedAt),
    f.from ? sql`${expenses.date} >= ${f.from}` : undefined,
    f.to ? sql`${expenses.date} <= ${f.to}` : undefined,
    f.categoryId ? eq(expenses.categoryId, f.categoryId) : undefined,
    f.projectId ? eq(expenses.projectId, f.projectId) : undefined,
    f.owed ? and(eq(expenses.paidBy, "user"), isNull(expenses.reimbursedAt)) : undefined,
    f.noReceipt
      ? sql`not exists (select 1 from ${expenseFiles} where ${expenseFiles.expenseId} = ${expenses.id})`
      : undefined,
    // Shared costs belong to both trade names.
    f.brand && f.brand !== "all"
      ? or(isNull(expenses.tradeNameId), eq(tradeNames.brand, f.brand))
      : undefined,
    f.q
      ? or(
          ...[expenses.supplier, expenses.description, expenses.notes].map((c) =>
            ilike(c, `%${f.q!.replace(/[\\%_]/g, "\\$&")}%`),
          ),
        )
      : undefined,
  );

export async function listExpenses(f: ExpenseFilters, page?: { page: number; size: number }) {
  const q = db
    .select({
      expense: expenses,
      category: expenseCategories.name,
      tradeName: tradeNames.name,
      projectName: projects.name,
      payer: users.name,
      payerEmail: users.email,
      receipts: sql<number>`(select count(*)::int from ${expenseFiles} where ${expenseFiles.expenseId} = ${expenses.id})`,
    })
    .from(expenses)
    .innerJoin(expenseCategories, eq(expenseCategories.id, expenses.categoryId))
    .leftJoin(tradeNames, eq(tradeNames.id, expenses.tradeNameId))
    .leftJoin(projects, eq(projects.id, expenses.projectId))
    .leftJoin(users, eq(users.id, expenses.paidByUserId))
    .where(expenseWhere(f))
    .orderBy(desc(expenses.date), desc(expenses.createdAt), asc(expenses.id));
  const rows = await (page ? q.limit(page.size).offset((page.page - 1) * page.size) : q);
  return rows.map(({ expense, ...r }) => ({ ...expense, ...r }));
}
export type ExpenseRow = Awaited<ReturnType<typeof listExpenses>>[number];

export async function expenseTotals(f: ExpenseFilters) {
  const [row] = await db
    .select({
      count: count(),
      incl: sql<number>`coalesce(sum(${expenses.amountInclCents}), 0)::int`,
      vat: sql<number>`coalesce(sum(${expenses.vatAmountCents}), 0)::int`,
    })
    .from(expenses)
    .leftJoin(tradeNames, eq(tradeNames.id, expenses.tradeNameId))
    .where(expenseWhere(f));
  return row;
}

export async function getExpense(id: string) {
  const [e] = await db.select().from(expenses).where(eq(expenses.id, id));
  if (!e) return null;
  const receipts = await db
    .select({ file: files })
    .from(expenseFiles)
    .innerJoin(files, eq(files.id, expenseFiles.fileId))
    .where(eq(expenseFiles.expenseId, id));
  return { ...e, files: receipts.map((r) => r.file) };
}

/** What the company owes each of us. */
export const owedPerPerson = () =>
  db
    .select({
      userId: expenses.paidByUserId,
      cents: sql<number>`sum(${expenses.amountInclCents})::int`,
      ids: sql<string[]>`array_agg(${expenses.id})`,
    })
    .from(expenses)
    .where(
      and(isNull(expenses.archivedAt), eq(expenses.paidBy, "user"), isNull(expenses.reimbursedAt)),
    )
    .groupBy(expenses.paidByUserId);

/** Uploaded receipts that no expense uses yet. */
export const inbox = () =>
  db
    .select()
    .from(files)
    .where(and(eq(files.entityType, "expense"), isNull(files.entityId), isNull(files.deletedAt)))
    .orderBy(asc(files.createdAt));

// --- Categories -------------------------------------------------------------
export const listCategories = () =>
  db.select().from(expenseCategories).orderBy(asc(expenseCategories.sortOrder));

export async function saveCategory(
  v: { id: string | null; es: string; ca: string | null; en: string | null; active: boolean },
  userId: string,
) {
  const name = { es: v.es, ...(v.ca && { ca: v.ca }), ...(v.en && { en: v.en }) };
  await db.transaction(async (tx) => {
    if (v.id) {
      const [before] = await tx
        .select()
        .from(expenseCategories)
        .where(eq(expenseCategories.id, v.id))
        .for("update");
      if (!before) throw new UserError("common.notFound");
      const [after] = await tx
        .update(expenseCategories)
        .set({ name, active: v.active })
        .where(eq(expenseCategories.id, v.id))
        .returning();
      await recordAudit(
        { userId, action: "update", entityType: "expense_category", entityId: v.id, before, after },
        tx,
      );
      return;
    }
    const [row] = await tx
      .insert(expenseCategories)
      .values({
        code: `custom_${crypto.randomUUID().slice(0, 8)}`,
        name,
        active: v.active,
        sortOrder: sql`(select coalesce(max(${expenseCategories.sortOrder}), 0) + 1 from ${expenseCategories})`,
      })
      .returning();
    await recordAudit(
      { userId, action: "create", entityType: "expense_category", entityId: row.id, after: row },
      tx,
    );
  });
}
