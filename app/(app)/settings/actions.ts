"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { company, tradeNames, users } from "@/db/schema";
import { requireUser, getTeam } from "@/lib/auth/session";
import { recordAudit } from "@/lib/audit";
import {
  type ActionResult,
  companySchema,
  profileSchema,
  tradeNameSchema,
  zodFieldErrors,
} from "@/lib/company/schemas";
import { peekNextNumber, setNextNumber } from "@/lib/invoices/numbering";
import { LOCALE_COOKIE } from "@/i18n/config";
import { z } from "zod";
import { numberingYear } from "@/lib/company";

export async function updateCompanyAction(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = companySchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error) };
  const v = parsed.data;
  if (v.soleProprietorUserId) {
    const team = await getTeam();
    if (!team.some((m) => m.id === v.soleProprietorUserId)) {
      return {
        ok: false,
        fieldErrors: { soleProprietorUserId: "validation.soleProprietorRequired" },
      };
    }
  }
  const { vatNumberPending, ...rest } = v;
  const values = {
    ...rest,
    soleProprietorUserId: v.legalForm === "vof" ? null : v.soleProprietorUserId,
  };
  const pending = vatNumberPending && !v.vatNumber;
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(company).where(eq(company.id, 1));
    // Who said we don't have a btw-id yet, and when. Saving again doesn't change that.
    const mark = !pending
      ? { vatNumberPendingBy: null, vatNumberPendingAt: null }
      : before?.vatNumberPendingBy
        ? {}
        : { vatNumberPendingBy: user.id, vatNumberPendingAt: new Date() };
    if (before) {
      const [after] = await tx
        .update(company)
        .set({ ...values, ...mark })
        .where(eq(company.id, 1))
        .returning();
      await recordAudit(
        { userId: user.id, action: "update", entityType: "company", entityId: 1, before, after },
        tx,
      );
    } else {
      const [after] = await tx
        .insert(company)
        .values({ id: 1, ...values, ...mark })
        .returning();
      await recordAudit(
        { userId: user.id, action: "create", entityType: "company", entityId: 1, after },
        tx,
      );
    }
  });
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function updateTradeNameAction(id: string, input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  if (!z.string().uuid().safeParse(id).success)
    return { ok: false, formError: "common.errorGeneric" };
  const parsed = tradeNameSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error) };
  const { nextInvoiceNumber, ...v } = parsed.data;
  const year = await numberingYear();

  const result = await db.transaction(async (tx) => {
    // Lock every trade name so two concurrent saves can't both claim a prefix.
    const all = await tx.select().from(tradeNames).for("update");
    const before = all.find((t) => t.id === id);
    if (!before) return { ok: false as const, formError: "common.errorGeneric" };
    // Prefixes are unique across all trade names and kinds.
    const taken = new Set(
      all
        .filter((t) => t.id !== id)
        .flatMap((t) => [t.invoicePrefix, t.creditNotePrefix, t.quotePrefix]),
    );
    const fieldErrors: Record<string, string> = {};
    for (const k of ["invoicePrefix", "creditNotePrefix", "quotePrefix"] as const) {
      if (taken.has(v[k])) fieldErrors[k] = "validation.prefixUnique";
    }
    if (Object.keys(fieldErrors).length) return { ok: false as const, fieldErrors };

    const currentNext = await peekNextNumber(tx, id, "invoice", year);
    if (nextInvoiceNumber !== currentNext) {
      const r = await setNextNumber(tx, id, "invoice", year, nextInvoiceNumber);
      if (!r.ok)
        return {
          ok: false as const,
          fieldErrors: { nextInvoiceNumber: "validation.nextNumberDown" },
        };
    }
    // Issued documents store their own prefix and number, so renaming a prefix never rewrites history.
    const [after] = await tx.update(tradeNames).set(v).where(eq(tradeNames.id, id)).returning();
    await recordAudit(
      {
        userId: user.id,
        action: "update",
        entityType: "trade_name",
        entityId: id,
        before: { ...before, nextInvoiceNumber: currentNext },
        after: { ...after, nextInvoiceNumber },
      },
      tx,
    );
    return { ok: true as const };
  });
  if (result.ok) {
    revalidatePath("/settings/trade-names");
    revalidatePath(`/settings/trade-names/${id}`);
  }
  return result;
}

export async function updateProfileAction(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error) };
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(users).where(eq(users.id, user.id));
    const [after] = await tx
      .update(users)
      .set(parsed.data)
      .where(eq(users.id, user.id))
      .returning();
    await recordAudit(
      {
        userId: user.id,
        action: "update",
        entityType: "user",
        entityId: user.id,
        before: {
          name: before?.name,
          initials: before?.initials,
          locale: before?.locale,
          keyboardShortcuts: before?.keyboardShortcuts,
        },
        after: {
          name: after?.name,
          initials: after?.initials,
          locale: after?.locale,
          keyboardShortcuts: after?.keyboardShortcuts,
        },
      },
      tx,
    );
  });
  (await cookies()).set(LOCALE_COOKIE, parsed.data.locale, {
    path: "/",
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365,
  });
  revalidatePath("/", "layout");
  return { ok: true };
}
