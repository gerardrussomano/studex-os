import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { strFromU8, unzipSync } from "fflate";
import * as s from "@/db/schema";
import {
  importStatement,
  matchTransaction,
  saveAccount,
  suggestionsFor,
  undoMatch,
} from "@/lib/bank/service";
import { accountantZip } from "@/lib/book/export";
import {
  archiveExpense,
  getExpense,
  listExpenses,
  owedPerPerson,
  saveExpense,
  setReimbursed,
} from "@/lib/book/expenses";
import { deleteIncome, saveIncome } from "@/lib/book/income";
import { saveMileage } from "@/lib/book/mileage";
import { profitAndLoss, vatReport } from "@/lib/book/reports";
import { expenseSchema, incomeSchema, mileageSchema } from "@/lib/book/schemas";
import { db } from "@/lib/db";
import { translatorFor } from "@/lib/i18n/translator";
import { recordPayment } from "@/lib/invoices/payments";
import { saveFile, removeFile } from "@/lib/files/service";
import { freshDb } from "./setup";

let ctx: Awaited<ReturnType<typeof freshDb>>;
let ana: string, studex: string, faro: string, software: string, travel: string, contact: string;
let account: string;
const expense = (o: Record<string, unknown> = {}) =>
  expenseSchema.parse({
    supplier: "TransIP",
    date: "2027-02-10",
    categoryId: software,
    tradeNameId: studex,
    amountInclCents: "121",
    vatCode: "standard_21",
    paidBy: "company",
    ...o,
  });
let n = 0;
/** An issued invoice with one 21 % line, as Phase 5 will store it. */
async function invoice(o: { excl: number; vat: number; date: string; tn?: string; code?: string }) {
  n += 1;
  const code = o.code ?? "standard_21";
  const [row] = await db
    .insert(s.invoices)
    .values({
      tradeNameId: o.tn ?? studex,
      customerContactId: contact,
      status: "sent",
      number: `STX-2027-${String(n).padStart(4, "0")}`,
      seriesPrefix: "STX",
      seriesYear: 2027,
      sequenceNumber: n,
      issueDate: o.date,
      dueDate: "2099-01-01",
      sentAt: new Date(),
      subtotalExclCents: o.excl,
      vatTotalCents: o.vat,
      totalInclCents: o.excl + o.vat,
      customerSnapshot: { name: "Kantoor GmbH", addressLines: [], vatNumber: "DE123456789" },
      vatBreakdown: [
        { vatCode: code, rateBp: o.vat ? 2100 : 0, baseCents: o.excl, vatCents: o.vat },
      ],
    })
    .returning();
  return row;
}
const receipt = () =>
  saveFile({
    name: "ticket.pdf",
    data: new TextEncoder().encode(`%PDF-1.4 ${Math.random()}`),
    contentType: "application/pdf",
    entityType: "expense",
    userId: ana,
  });

beforeAll(async () => {
  ctx = await freshDb();
  [ana] = (
    await db.insert(s.users).values({ email: "ana@studex.test", name: "Ana" }).returning()
  ).map((u) => u.id);
  const tn = (name: string, prefix: string) => ({
    name,
    slug: name.toLowerCase(),
    brand: name.toLowerCase() as "studex" | "faro",
    invoicePrefix: prefix,
    creditNotePrefix: `${prefix}-CN`,
    quotePrefix: `${prefix}-Q`,
  });
  [studex, faro] = (
    await db
      .insert(s.tradeNames)
      .values([tn("Studex", "STX"), tn("Faro", "FARO")])
      .returning()
  ).map((t) => t.id);
  [software, travel] = (
    await db
      .insert(s.expenseCategories)
      .values([
        { code: "software", name: { es: "Software" } },
        { code: "travel", name: { es: "Viajes" } },
      ])
      .returning()
  ).map((c) => c.id);
  contact = (
    await db.insert(s.contacts).values({ kind: "student", firstName: "Eva" }).returning()
  )[0].id;
  account = await saveAccount(
    { id: null, name: "ING", iban: "NL20INGB0001234567", bank: "ing", active: true, mapping: null },
    ana,
  );
});
afterAll(async () => ctx.sql.end());

describe("expenses", () => {
  it("works out the VAT, keeps a typed amount, and gives none to exempt costs", async () => {
    const auto = await saveExpense(expense({ supplier: "A" }), ana);
    const typed = await saveExpense(expense({ supplier: "B", vatAmountCents: "20,99" }), ana);
    const exempt = await saveExpense(
      expense({ supplier: "C", vatCode: "exempt", vatAmountCents: "5" }),
      ana,
    );
    expect((await getExpense(auto.id))?.vatAmountCents).toBe(2100);
    expect((await getExpense(typed.id))?.vatAmountCents).toBe(2099);
    expect((await getExpense(exempt.id))?.vatAmountCents).toBe(0);
    for (const e of [auto, typed, exempt]) await archiveExpense(e.id, true, ana);
  });
  it("links receipts once, keeps them for the retention period and never removes them", async () => {
    const f = await receipt();
    const { id } = await saveExpense(expense({ supplier: "Con recibo", fileIds: [f.id] }), ana);
    const [row] = await db.select().from(s.files).where(eq(s.files.id, f.id));
    expect(row.entityId).toBe(id);
    expect(row.retainUntil?.toISOString().slice(0, 10)).toBe("2035-01-01");
    await expect(removeFile(f.id)).rejects.toThrow("files.locked");
    await expect(saveExpense(expense({ supplier: "Otro", fileIds: [f.id] }), ana)).rejects.toThrow(
      "book.errors.receiptTaken",
    );
    await archiveExpense(id, true, ana);
    expect((await listExpenses({})).some((e) => e.id === id)).toBe(false);
    expect((await listExpenses({ archived: true })).some((e) => e.id === id)).toBe(true);
    await expect(db.delete(s.expenses).where(eq(s.expenses.id, id))).rejects.toThrow();
  });
  it("lets go of a receipt nobody registered", async () => {
    const f = await receipt();
    await removeFile(f.id);
  });
  it("warns about a likely duplicate", async () => {
    const a = await saveExpense(expense({ supplier: "Doble 100%" }), ana);
    const b = await saveExpense(expense({ supplier: "doble 100%" }), ana);
    expect([a.duplicate, b.duplicate]).toEqual([false, true]);
    await archiveExpense(a.id, true, ana);
    await archiveExpense(b.id, true, ana);
  });
  it("tracks what the company owes each of us", async () => {
    const { id } = await saveExpense(expense({ supplier: "NS", paidBy: ana }), ana);
    expect(await owedPerPerson()).toMatchObject([{ userId: ana, cents: 12100, ids: [id] }]);
    await setReimbursed([id], true, ana);
    expect(await owedPerPerson()).toEqual([]);
    await archiveExpense(id, true, ana);
  });
});

const ing = (rows: string[]) =>
  [
    '"Datum";"Naam / Omschrijving";"Rekening";"Tegenrekening";"Code";"Af Bij";"Bedrag (EUR)";"Mutatiesoort";"Mededelingen"',
    ...rows,
  ].join("\n");
const line = (date: string, name: string, dir: string, amount: string, text = "") =>
  `"${date}";"${name}";"NL20INGB0001234567";"";"OV";"${dir}";"${amount}";"Overschrijving";"${text}"`;
const txn = async (name: string) =>
  (
    await db.select().from(s.bankTransactions).where(eq(s.bankTransactions.counterpartyName, name))
  )[0];

describe("bank", () => {
  it("imports a statement once, and refuses one from another account", async () => {
    const csv = ing([
      line("20270115", "Eva", "Bij", "10,00"),
      line("20270116", "NS", "Af", "5,00"),
    ]);
    const file = { accountId: account, name: "ing.csv", csv };
    expect(await importStatement({ ...file, dryRun: true }, ana)).toMatchObject({ fresh: 2 });
    expect(await importStatement({ ...file, dryRun: false }, ana)).toMatchObject({ fresh: 2 });
    expect(await importStatement({ ...file, dryRun: false }, ana)).toMatchObject({
      fresh: 0,
      duplicates: 2,
    });
    await expect(
      importStatement(
        { ...file, csv: csv.replaceAll("NL20INGB0001234567", "NL91ABNA0417164300"), dryRun: true },
        ana,
      ),
    ).rejects.toThrow("bank.errors.otherAccount");
  });
  it("suggests and links an invoice by number, and undoes it", async () => {
    const inv = await invoice({ excl: 100_000, vat: 21_000, date: "2027-01-10" });
    const csv = ing([line("20270120", "Mamá de Eva", "Bij", "1.210,00", `Factura ${inv.number}`)]);
    await importStatement({ accountId: account, name: "x.csv", csv, dryRun: false }, ana);
    const t = await txn("Mamá de Eva");
    const [first] = await suggestionsFor([t]).then((m) => m.get(t.id)!);
    expect(first).toMatchObject({ kind: "invoice", id: inv.id, sure: true });
    await matchTransaction({ id: t.id, kind: "invoice", targetId: inv.id }, ana);
    const read = async () =>
      (await db.select().from(s.invoices).where(eq(s.invoices.id, inv.id)))[0];
    expect(await read()).toMatchObject({ status: "paid", amountPaidCents: 121_000 });
    await expect(
      matchTransaction({ id: t.id, kind: "invoice", targetId: inv.id }, ana),
    ).rejects.toThrow("bank.errors.alreadyMatched");
    await undoMatch(t.id, ana);
    expect(await read()).toMatchObject({ status: "sent", amountPaidCents: 0 });
    await matchTransaction({ id: t.id, kind: "invoice", targetId: inv.id }, ana);
  });
  it("links an expense of the same amount, which can't be archived while linked", async () => {
    const { id } = await saveExpense(expense({ supplier: "Adobe", amountInclCents: "60,49" }), ana);
    const csv = ing([line("20270212", "ADOBE SYSTEMS", "Af", "60,49")]);
    await importStatement({ accountId: account, name: "x.csv", csv, dryRun: false }, ana);
    const t = await txn("ADOBE SYSTEMS");
    const list = (await suggestionsFor([t])).get(t.id)!;
    expect(list[0]).toMatchObject({ kind: "expense", id, sure: true });
    await matchTransaction({ id: t.id, kind: "expense", targetId: id }, ana);
    await expect(archiveExpense(id, true, ana)).rejects.toThrow("book.errors.matched");
    await undoMatch(t.id, ana);
    await archiveExpense(id, true, ana);
  });
  it("creates an expense or other income straight from a transaction", async () => {
    const eva = await txn("Eva");
    const id = await saveIncome(
      incomeSchema.parse({
        date: "2027-01-15",
        description: "Devolución",
        amountExclCents: "10",
        vatCode: "exempt",
        bankTransactionId: eva.id,
      }),
      ana,
    );
    expect((await txn("Eva")).matchStatus).toBe("matched");
    await deleteIncome(id, ana);
    expect((await txn("Eva")).matchStatus).toBe("unmatched");
  });
});

describe("mileage", () => {
  const trip = (o = {}) =>
    mileageSchema.parse({
      userId: ana,
      date: "2027-02-01",
      fromLocation: "Leiden",
      toLocation: "Delft",
      km: "22,5",
      roundTrip: true,
      purpose: "Visita",
      ...o,
    });
  it("needs a rate, and keeps the rate of the trip", async () => {
    await db.insert(s.settings).values({ key: "mileage.rate", value: { centsPerKm: null } });
    await expect(saveMileage(trip(), ana)).rejects.toThrow("book.errors.noMileageRate");
    await db
      .update(s.settings)
      .set({ value: { centsPerKm: 30 } })
      .where(eq(s.settings.key, "mileage.rate"));
    await saveMileage(trip(), ana);
    const [m] = await db.select().from(s.mileageEntries);
    expect(m).toMatchObject({ km: "45.0", rateCentsPerKm: 30, amountCents: 1350 });
  });
});

describe("reports", () => {
  it("counts income when paid, costs without deductible VAT, and mileage", async () => {
    const inv = await invoice({ excl: 200_000, vat: 42_000, date: "2027-03-30", tn: faro });
    await db.transaction((tx) =>
      recordPayment(
        tx,
        { invoiceId: inv.id, amountCents: 121_000, date: "2027-03-31", method: "bank_transfer" },
        ana,
      ),
    );
    await saveExpense(expense({ supplier: "Vuelo", categoryId: travel, tradeNameId: null }), ana);
    const p = await profitAndLoss({ from: "2027-01-01", to: "2027-03-31" });
    // Studex invoice fully paid, half of the Faro one.
    expect(p.columns).toMatchObject([
      { id: studex, invoiced: 100_000, result: 100_000 },
      { id: faro, invoiced: 100_000 },
      { id: null, costs: 10_000 + 1_350, result: -11_350 },
    ]);
    expect(p.total).toMatchObject({ income: 200_000, costs: 11_350, result: 188_650 });
    expect(p.months.map((m) => m.key)).toEqual(["2027-01", "2027-02", "2027-03"]);
    expect(p.months.reduce((a, m) => a + m.result, 0)).toBe(188_650);
  });
  it("puts the whole invoice in the VAT return of its date, paid or not", async () => {
    await invoice({ excl: 50_000, vat: 0, date: "2027-03-31", code: "reverse_charge_eu" });
    await invoice({ excl: 999, vat: 210, date: "2027-04-01" });
    const v = await vatReport({ from: "2027-01-01", to: "2027-03-31" });
    expect(v.report.boxes["1a"]).toEqual({ base: 300_000, vat: 63_000 });
    expect(v.report.boxes["3b"].base).toBe(50_000);
    expect(v.euCustomers).toMatchObject([{ vatNumber: "DE123456789", baseCents: 50_000 }]);
    expect(v.report).toMatchObject({ due: 63_000, input: 2_100, balance: 60_900 });
  });
  it("deducts no VAT under the KOR: the full amount is the cost", async () => {
    const kor = { enabled: true, thresholdCents: null, warnAtPercent: 80, exemptionText: {} };
    await db.insert(s.settings).values({ key: "vat.kor", value: kor });
    const p = await profitAndLoss({ from: "2027-01-01", to: "2027-03-31" });
    expect(p.total.costs).toBe(12_100 + 1_350);
    await db.delete(s.settings).where(eq(s.settings.key, "vat.kor"));
  });
});

describe("accountant export", () => {
  it("puts the lists and every receipt of the period in one ZIP", async () => {
    const f = await receipt();
    await saveExpense(expense({ supplier: "Con/barra", fileIds: [f.id] }), ana);
    const stream = await accountantZip(
      translatorFor("es"),
      {
        from: "2027-01-01",
        to: "2027-03-31",
      },
      "es",
    );
    const zip = unzipSync(new Uint8Array(await new Response(stream).arrayBuffer()));
    const names = Object.keys(zip);
    const csv = names.find((x) => x.includes("gastos"))!;
    expect(strFromU8(zip[csv])).toContain("Con/barra");
    const pdf = names.filter((x) => x.endsWith(".pdf"));
    expect(pdf).toHaveLength(1);
    expect(strFromU8(zip[csv])).toContain(pdf[0].split("/").pop()!);
    expect(strFromU8(zip[pdf[0]])).toMatch(/^%PDF/);
  });
});
