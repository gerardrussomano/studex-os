import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/db/schema";
import { formatDocumentNumber, setNextNumber, takeNextNumber } from "@/lib/invoices/numbering";
import { freshDb } from "./setup";

let ctx: Awaited<ReturnType<typeof freshDb>>;
let tradeNameId: string;
let contactId: string;

beforeAll(async () => {
  ctx = await freshDb();
  const [tn] = await ctx.db
    .insert(schema.tradeNames)
    .values({
      slug: "studex",
      name: "Studex",
      brand: "studex",
      invoicePrefix: "STX",
      creditNotePrefix: "STX-CN",
      quotePrefix: "STX-Q",
    })
    .returning();
  tradeNameId = tn.id;
  const [c] = await ctx.db.insert(schema.contacts).values({ firstName: "Lucía" }).returning();
  contactId = c.id;
});
afterAll(async () => ctx.sql.end());

describe("gapless invoice numbering", () => {
  it("hands out 1..N exactly once under concurrency", async () => {
    const N = 25;
    const taken = await Promise.all(
      Array.from({ length: N }, () =>
        ctx.db.transaction((tx) => takeNextNumber(tx, tradeNameId, "invoice", 2027)),
      ),
    );
    expect([...taken].sort((a, b) => a - b)).toEqual(Array.from({ length: N }, (_, i) => i + 1));
  });

  it("a rolled-back issue does not burn a number", async () => {
    await expect(
      ctx.db.transaction(async (tx) => {
        await takeNextNumber(tx, tradeNameId, "invoice", 2028);
        throw new Error("issue failed");
      }),
    ).rejects.toThrow("issue failed");
    const n = await ctx.db.transaction((tx) => takeNextNumber(tx, tradeNameId, "invoice", 2028));
    expect(n).toBe(1);
  });

  it("series are independent per kind and year", async () => {
    const cn = await ctx.db.transaction((tx) =>
      takeNextNumber(tx, tradeNameId, "credit_note", 2027),
    );
    expect(cn).toBe(1);
  });

  it("the starting number can be set only before anything is issued", async () => {
    const ok = await ctx.db.transaction((tx) =>
      setNextNumber(tx, tradeNameId, "invoice", 2030, 42),
    );
    expect(ok.ok).toBe(true);
    const n = await ctx.db.transaction((tx) => takeNextNumber(tx, tradeNameId, "invoice", 2030));
    expect(formatDocumentNumber("STX", 2030, n)).toBe("STX-2030-0042");
    await ctx.db.insert(schema.invoices).values({
      tradeNameId,
      customerContactId: contactId,
      status: "issued",
      seriesYear: 2030,
      sequenceNumber: n,
      number: "STX-2030-0042",
      issueDate: "2030-01-02",
    });
    const locked = await ctx.db.transaction((tx) =>
      setNextNumber(tx, tradeNameId, "invoice", 2030, 100),
    );
    expect(locked.ok).toBe(false);
  });
});

describe("issued invoices are locked by the database", () => {
  it("refuses edits, deletes and line changes once issued; allows lifecycle updates", async () => {
    const [inv] = await ctx.db
      .insert(schema.invoices)
      .values({ tradeNameId, customerContactId: contactId, status: "draft" })
      .returning();
    await ctx.db.insert(schema.invoiceLines).values({
      invoiceId: inv.id,
      description: "Plan completo",
      unitPriceCents: 100000,
      vatCode: "standard_21",
      vatRateBp: 2100,
      lineExclCents: 100000,
      lineVatCents: 21000,
    });
    await ctx.db
      .update(schema.invoices)
      .set({
        status: "issued",
        number: "STX-2027-0100",
        seriesYear: 2027,
        sequenceNumber: 100,
        issueDate: "2027-01-15",
        totalInclCents: 121000,
      })
      .where(eq(schema.invoices.id, inv.id));

    await expect(
      ctx.db
        .update(schema.invoices)
        .set({ totalInclCents: 1 })
        .where(eq(schema.invoices.id, inv.id)),
    ).rejects.toThrow();
    await expect(
      ctx.db.delete(schema.invoices).where(eq(schema.invoices.id, inv.id)),
    ).rejects.toThrow();
    await expect(
      ctx.db
        .update(schema.invoiceLines)
        .set({ description: "x" })
        .where(eq(schema.invoiceLines.invoiceId, inv.id)),
    ).rejects.toThrow();
    await expect(
      ctx.db.update(schema.invoices).set({ status: "draft" }).where(eq(schema.invoices.id, inv.id)),
    ).rejects.toThrow();
    // lifecycle columns are still allowed
    await ctx.db
      .update(schema.invoices)
      .set({ status: "paid", amountPaidCents: 121000, paidAt: new Date() })
      .where(eq(schema.invoices.id, inv.id));
  });

  it("drafts can still be deleted", async () => {
    const [d] = await ctx.db
      .insert(schema.invoices)
      .values({ tradeNameId, customerContactId: contactId })
      .returning();
    await ctx.db.delete(schema.invoices).where(eq(schema.invoices.id, d.id));
  });

  it("expenses and the audit log can't be deleted", async () => {
    const [cat] = await ctx.db
      .insert(schema.expenseCategories)
      .values({ code: "other", name: { es: "Otros" } })
      .returning();
    const [e] = await ctx.db
      .insert(schema.expenses)
      .values({
        supplier: "KPN",
        date: "2027-01-20",
        categoryId: cat.id,
        amountInclCents: 2500,
        vatCode: "standard_21",
        vatAmountCents: 434,
      })
      .returning();
    await expect(
      ctx.db.delete(schema.expenses).where(eq(schema.expenses.id, e.id)),
    ).rejects.toThrow();
    await ctx.db
      .insert(schema.auditLog)
      .values({ action: "create", entityType: "x", entityId: "1" });
    await expect(ctx.db.delete(schema.auditLog)).rejects.toThrow();
  });
});
