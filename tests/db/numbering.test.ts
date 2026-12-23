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

describe("setting the next number races safely with issuing", () => {
  it("a concurrent issue and a reset never leave a gap or a duplicate", async () => {
    for (let round = 0; round < 5; round++) {
      const year = 2040 + round;
      const issue = ctx.db.transaction(async (tx) => {
        const n = await takeNextNumber(tx, tradeNameId, "invoice", year);
        await tx.insert(schema.invoices).values({
          tradeNameId,
          customerContactId: contactId,
          status: "issued",
          seriesYear: year,
          sequenceNumber: n,
          number: formatDocumentNumber("STX", year, n),
          issueDate: `${year}-01-02`,
        });
        return n;
      });
      const reset = ctx.db.transaction((tx) =>
        setNextNumber(tx, tradeNameId, "invoice", year, 500),
      );
      const [n, r] = await Promise.all([issue, reset]);
      const next = await ctx.db.transaction((tx) =>
        takeNextNumber(tx, tradeNameId, "invoice", year),
      );
      // Either the reset won (issue got 500, next 501) or the issue won (reset refused, next n + 1).
      if (r.ok) expect([n, next]).toEqual([500, 501]);
      else expect(next).toBe(n + 1);
    }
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
    await expect(
      ctx.db
        .update(schema.invoices)
        .set({ instalmentLabel: "Plazo 2 de 3" })
        .where(eq(schema.invoices.id, inv.id)),
    ).rejects.toThrow();
    // lifecycle columns are still allowed
    await ctx.db
      .update(schema.invoices)
      .set({ status: "paid", amountPaidCents: 121000, paidAt: new Date() })
      .where(eq(schema.invoices.id, inv.id));
  });

  it("a line added while the invoice is being issued waits and is refused", async () => {
    const [inv] = await ctx.db
      .insert(schema.invoices)
      .values({ tradeNameId, customerContactId: contactId, status: "draft" })
      .returning();
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    let issued!: () => void;
    const issuedSignal = new Promise<void>((r) => (issued = r));
    const issuer = ctx.db.transaction(async (tx) => {
      await tx
        .update(schema.invoices)
        .set({
          status: "issued",
          number: "STX-2027-0200",
          seriesYear: 2027,
          sequenceNumber: 200,
          issueDate: "2027-01-16",
        })
        .where(eq(schema.invoices.id, inv.id));
      issued();
      await held; // keep the issue uncommitted while the line insert starts
    });
    await issuedSignal;
    const line = ctx.db.insert(schema.invoiceLines).values({
      invoiceId: inv.id,
      description: "Añadida a la vez",
      unitPriceCents: 100,
      vatCode: "standard_21",
      vatRateBp: 2100,
      lineExclCents: 100,
      lineVatCents: 21,
    });
    const outcome = line.then(
      () => "inserted",
      () => "refused",
    );
    await new Promise((r) => setTimeout(r, 150));
    release();
    await issuer;
    expect(await outcome).toBe("refused");
  });

  it("drafts can still be deleted", async () => {
    const [d] = await ctx.db
      .insert(schema.invoices)
      .values({ tradeNameId, customerContactId: contactId })
      .returning();
    await ctx.db.delete(schema.invoices).where(eq(schema.invoices.id, d.id));
  });

  it("tables with a retention trail can't be truncated", async () => {
    for (const table of ["invoices", "invoice_lines", "expenses", "expense_files", "audit_log"]) {
      await expect(ctx.sql.unsafe(`TRUNCATE ${table} CASCADE`)).rejects.toThrow(
        /cannot be truncated/,
      );
    }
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
