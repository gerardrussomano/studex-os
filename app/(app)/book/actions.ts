"use server";

import { z } from "zod";
import { action } from "@/lib/action";
import { BANK_FORMATS, MAPPING_FIELDS } from "@/lib/bank/constants";
import { normalizeIban } from "@/lib/bank/formats";
import {
  ignoreTransaction,
  importStatement,
  type MatchKind,
  matchSure,
  matchTransaction,
  saveAccount,
  undoImport,
  undoMatch,
} from "@/lib/bank/service";
import {
  archiveExpense,
  listCategories,
  saveCategory,
  saveExpense,
  setReimbursed,
} from "@/lib/book/expenses";
import { deleteIncome, saveIncome } from "@/lib/book/income";
import { deleteMileage, saveMileage } from "@/lib/book/mileage";
import { categorySchema, expenseSchema, incomeSchema, mileageSchema } from "@/lib/book/schemas";
import { UserError } from "@/lib/errors";
import { readFileContent } from "@/lib/files/service";
import { moneyInput } from "@/lib/money";
import { receiptReader } from "@/lib/ocr/receipt";
import { rateLimit } from "@/lib/rate-limit";
import { bool, idInput, optText, optUuid, reqText } from "@/lib/validation/fields";
import { isValidIban } from "@/lib/validation/nl";

export const saveExpenseAction = action(expenseSchema, async (v, user) => {
  const { id, duplicate } = await saveExpense(v, user.id);
  return {
    redirectTo: v.bankTransactionId ? "/book/bank" : v.id ? undefined : "/book",
    message: duplicate ? "book.savedDuplicate" : "book.saved",
    data: { id },
  };
});
export const archiveExpenseAction = action(
  z.object({ id: z.string().uuid(), archived: z.boolean() }),
  async (v, user) => {
    await archiveExpense(v.id, v.archived, user.id);
    return { message: v.archived ? "book.archived" : "book.restored", redirectTo: "/book" };
  },
);
export const reimburseAction = action(
  z.object({ ids: z.array(z.string().uuid()).min(1).max(1000), done: z.boolean() }),
  async (v, user) => {
    await setReimbursed(v.ids, v.done, user.id);
  },
);

/** Reads uploaded receipts. Returns form values to check; saves nothing. */
export const readReceiptAction = action(
  z.object({ fileIds: z.array(z.string().uuid()).min(1).max(5) }),
  async (v, user) => {
    const read = receiptReader();
    if (!read) throw new UserError("ocr.off");
    if (!(await rateLimit(`ocr:${user.id}`, 40, 3600))) throw new UserError("ocr.busy");
    const found = await Promise.all(v.fileIds.map((id) => readFileContent(id)));
    const files = found.flatMap((f) =>
      f?.file.entityType === "expense" ? [{ data: f.data, contentType: f.contentType }] : [],
    );
    if (!files.length) throw new UserError("common.notFound");
    const categories = (await listCategories()).filter((c) => c.active);
    const s = await read(
      files,
      categories.map((c) => c.code),
    );
    const values = {
      supplier: s.supplier,
      date: s.date,
      amountInclCents: s.amountInclCents === null ? null : moneyInput(s.amountInclCents),
      vatAmountCents: s.vatAmountCents === null ? null : moneyInput(s.vatAmountCents),
      vatCode: s.vatCode,
      categoryId: categories.find((c) => c.code === s.categoryCode)?.id ?? null,
      description: s.description,
    };
    return {
      message: "ocr.done",
      data: {
        suggestion: s,
        values: Object.fromEntries(Object.entries(values).filter(([, x]) => x !== null)),
      },
    };
  },
);

export const saveIncomeAction = action(incomeSchema, async (v, user) => {
  await saveIncome(v, user.id);
  return {
    message: "book.incomeSaved",
    redirectTo: v.bankTransactionId ? "/book/bank" : undefined,
  };
});
export const deleteIncomeAction = action(idInput, async ({ id }, user) => {
  await deleteIncome(id, user.id);
  return { message: "common.deleted" };
});

export const saveMileageAction = action(mileageSchema, async (v, user) => {
  await saveMileage(v, user.id);
  return { message: "book.tripSaved" };
});
export const deleteMileageAction = action(idInput, async ({ id }, user) => {
  await deleteMileage(id, user.id);
  return { message: "common.deleted" };
});

// --- Bank -------------------------------------------------------------------
const mapping = Object.fromEntries(MAPPING_FIELDS.map((f) => [`map_${f}`, optText(100)]));
export const saveAccountAction = action(
  z
    .object({
      id: optUuid,
      name: reqText(80),
      iban: reqText(42)
        .transform((v) => normalizeIban(v)!)
        .refine(isValidIban, "validation.iban"),
      bank: z.enum(BANK_FORMATS),
      active: bool,
      ...mapping,
    })
    .superRefine((v, ctx) => {
      const m = v as Record<string, unknown>;
      if (v.bank !== "generic") return;
      const need = (name: string) =>
        ctx.addIssue({ code: "custom", path: [name], message: "common.required" });
      if (!m.map_date) need("map_date");
      if (!m.map_amount && (m.map_direction || !(m.map_debit && m.map_credit))) need("map_amount");
    }),
  async (v, user) => {
    const m = v as Record<string, unknown>;
    await saveAccount(
      {
        id: v.id,
        name: v.name,
        iban: v.iban,
        bank: v.bank,
        active: v.active,
        mapping:
          v.bank === "generic"
            ? Object.fromEntries(
                MAPPING_FIELDS.flatMap((f) => (m[`map_${f}`] ? [[f, m[`map_${f}`]]] : [])),
              )
            : null,
      },
      user.id,
    );
  },
);
export const importStatementAction = action(
  z.object({
    accountId: z.string().uuid(),
    name: z.string().min(1).max(200),
    csv: z.string().min(1, "bank.errors.empty").max(4_000_000, "files.tooBig"),
    dryRun: z.boolean(),
  }),
  async (v, user) => ({ data: await importStatement(v, user.id) }),
);
export const undoImportAction = action(idInput, async ({ id }, user) => {
  await undoImport(id, user.id);
  return { message: "bank.importUndone" };
});
export const matchAction = action(
  z.object({
    id: z.string().uuid(),
    /** "invoice:<id>", "expense:<id>" or "income:<id>". */
    target: z
      .string({ error: "common.required" })
      .regex(/^(invoice|expense|income):[0-9a-f-]{36}$/, "common.required"),
  }),
  async (v, user) => {
    const [kind, targetId] = v.target.split(":") as [MatchKind, string];
    await matchTransaction({ id: v.id, kind, targetId }, user.id);
    return { message: "bank.linked", redirectTo: "/book/bank" };
  },
);
export const matchSureAction = action(z.object({}), async (_v, user) => {
  const n = await matchSure(user.id);
  if (!n) throw new UserError("bank.noneSure");
  return { message: "bank.linkedSure" };
});
export const undoMatchAction = action(idInput, async ({ id }, user) => {
  await undoMatch(id, user.id);
});
export const ignoreAction = action(idInput, async ({ id }, user) => {
  await ignoreTransaction(id, user.id);
  return { redirectTo: "/book/bank" };
});

export const saveCategoryAction = action(categorySchema, async (v, user) => {
  await saveCategory(v, user.id);
});
