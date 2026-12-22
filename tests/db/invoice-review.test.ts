import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import * as s from "@/db/schema";
import { addDays } from "@/lib/dates";
import { db } from "@/lib/db";
import { todayInAmsterdam } from "@/lib/format";
import { createCreditNote, issueInvoice } from "@/lib/invoices/issue";
import { recordPayment } from "@/lib/invoices/payments";
import { runRecurring, saveRecurring, setRecurringState } from "@/lib/invoices/recurring";
import { invoiceSchema, quoteSchema, recurringSchema } from "@/lib/invoices/schemas";
import { getInvoice, issuedPeriods, saveInvoice } from "@/lib/invoices/service";
import { draftFromHours, draftFromInstalment } from "@/lib/invoices/sources";
import type { PaymentProvider, ProviderPayment } from "@/lib/payments/provider";
import { startCheckout, useProvider } from "@/lib/payments/service";
import {
  acceptQuote,
  deleteQuote,
  duplicateQuote,
  getQuote,
  invoiceFromQuote,
  markQuoteSent,
  quoteModel,
  rejectQuote,
  saveQuote,
  sendQuote,
} from "@/lib/quotes/service";
import { freshDb } from "./setup";

/** Cases found in the review of quotes and invoices. */
let ctx: Awaited<ReturnType<typeof freshDb>>;
let ana: string, studex: string, payer: string, project: string;
const today = todayInAmsterdam();
const line = (o: Record<string, unknown> = {}) => ({
  id: "",
  serviceId: "",
  description: "Plan",
  quantity: "1",
  unitPriceCents: "1000",
  vatCode: "standard_21",
  ...o,
});
const read = async (id: string) =>
  (await db.select().from(s.invoices).where(eq(s.invoices.id, id)))[0];
async function issued(o: Record<string, unknown> = {}) {
  const id = await saveInvoice(
    invoiceSchema.parse({
      tradeNameId: studex,
      customer: `contact:${payer}`,
      language: "es",
      serviceDateFrom: today,
      paymentTermsDays: "14",
      lines: [line()],
      ...o,
    }),
    ana,
  );
  await issueInvoice(id, ana);
  return read(id);
}
const quote = (o: Record<string, unknown> = {}) =>
  saveQuote(
    quoteSchema.parse({
      id: "",
      tradeNameId: studex,
      customer: `contact:${payer}`,
      projectId: "",
      language: "es",
      notes: "",
      introText: "",
      validUntil: addDays(today, 30),
      lines: [line()],
      ...o,
    }),
    ana,
  );
const recurring = (o: Record<string, unknown> = {}) =>
  recurringSchema.parse({
    id: "",
    name: "Mantenimiento",
    tradeNameId: studex,
    customer: `contact:${payer}`,
    projectId: "",
    language: "es",
    interval: "monthly",
    nextRunDate: today,
    endDate: "",
    autoSend: "issue_and_send",
    lines: [line()],
    ...o,
  });
const customer = { name: "Rosa Puig", ip: "1", userId: null };

beforeAll(async () => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  ctx = await freshDb();
  [{ id: ana }] = await db.insert(s.users).values({ email: "ana@studex.test" }).returning();
  [{ id: studex }] = await db
    .insert(s.tradeNames)
    .values({
      slug: "studex",
      name: "Studex",
      brand: "studex",
      invoicePrefix: "STX",
      creditNotePrefix: "STX-CN",
      quotePrefix: "STX-Q",
    })
    .returning();
  await db.insert(s.company).values({
    id: 1,
    legalName: "Studex vof",
    legalForm: "vof",
    kvkNumber: "12345678",
    vatNumber: "NL123456789B01",
    addressLine1: "Damrak 1",
    postalCode: "1012 LG",
    city: "Ámsterdam",
    iban: "NL20INGB0001234567",
  });
  [{ id: payer }] = await db
    .insert(s.contacts)
    .values({
      kind: "parent",
      firstName: "Rosa",
      email: "rosa@example.test",
      addressLine1: "Carrer Major 1",
      postalCode: "17001",
      city: "Girona",
    })
    .returning();
  [{ id: project }] = await db
    .insert(s.projects)
    .values({
      name: "Plan completo",
      tradeNameId: studex,
      ownerUserId: ana,
      customerContactId: payer,
      fixedPriceCents: 100_000,
    })
    .returning();
});
afterAll(() => ctx.sql.end());
afterEach(() => {
  useProvider(null);
  vi.unstubAllEnvs();
});

describe("recurring invoices", () => {
  it("one that ended isn't started again, nor billed for the gap, by saving a change", async () => {
    const id = await saveRecurring(recurring(), ana);
    await setRecurringState(id, "ended", ana);
    const past = addDays(today, -200);
    await db
      .update(s.recurringInvoices)
      .set({ nextRunDate: past })
      .where(eq(s.recurringInvoices.id, id));
    await saveRecurring(recurring({ id, nextRunDate: past, name: "Otro nombre" }), ana);
    expect(await runRecurring(today)).toEqual([]);
  });
  it("finishes an invoice that an interrupted run left as a draft, once", async () => {
    const id = await saveRecurring(recurring(), ana);
    const [made] = await runRecurring(today);
    expect(await read(made)).toMatchObject({ status: "sent", autoDueAt: null });
    // As if the run had stopped right after making the draft.
    const [{ id: cut }] = await db
      .insert(s.invoices)
      .values({
        tradeNameId: studex,
        customerContactId: payer,
        recurringInvoiceId: id,
        serviceDateFrom: today,
        autoDueAt: new Date(Date.now() - 1000),
      })
      .returning();
    await db.insert(s.invoiceLines).values({
      invoiceId: cut,
      description: "Mantenimiento",
      unitPriceCents: 5000,
      vatCode: "standard_21",
      vatRateBp: 2100,
      lineExclCents: 5000,
      lineVatCents: 1050,
    });
    await Promise.all([runRecurring(today), runRecurring(today)]);
    expect(await read(cut)).toMatchObject({ status: "sent", autoDueAt: null });
    const mails = await db.select().from(s.emailLog).where(eq(s.emailLog.entityId, cut));
    // One to the customer; the one that tells us is a notification.
    expect(mails.filter((m) => m.templateKey === "invoice_sent")).toHaveLength(1);
    await setRecurringState(id, "ended", ana);
  });
});

it("credit notes for parts of a line leave no loose cent of VAT", async () => {
  const inv = await issued({ lines: [line({ quantity: "2", unitPriceCents: "500,30" })] });
  for (let i = 0; i < 2; i++) {
    const note = await createCreditNote(inv.id, ana);
    await db
      .update(s.invoiceLines)
      .set({ quantity: "-1" })
      .where(eq(s.invoiceLines.invoiceId, note));
    await issueInvoice(note, ana);
  }
  const notes = await db.select().from(s.invoices).where(eq(s.invoices.creditedInvoiceId, inv.id));
  expect(notes.reduce((n, x) => n + x.vatTotalCents, inv.vatTotalCents)).toBe(0);
  for (const n of notes) {
    const [l] = await db.select().from(s.invoiceLines).where(eq(s.invoiceLines.invoiceId, n.id));
    expect(n.vatBreakdown[0].vatCents).toBe(l.lineVatCents);
    expect(n.totalInclCents).toBe(l.lineExclCents + l.lineVatCents);
  }
  expect(await read(inv.id)).toMatchObject({ status: "credited" });
  expect((await getInvoice(inv.id))!.openCents).toBe(0);
});

it("hours without a rate aren't invoiced for nothing", async () => {
  const [e] = await db
    .insert(s.timeEntries)
    .values({
      userId: ana,
      projectId: project,
      date: today,
      durationMinutes: 20,
      rateCents: null,
      billable: true,
      activity: "admin",
    })
    .returning();
  await expect(
    draftFromHours({ customer: `contact:${payer}`, entryIds: [e.id] }, ana),
  ).rejects.toThrow("invoices.errors.hoursRate");
});

it("a price change after the first instalment lands on the ones still to come", async () => {
  const rows = await db
    .insert(s.projectInstalments)
    .values([
      { projectId: project, label: "a", percentBp: 5000, sortOrder: 0, trigger: "start" as const },
      { projectId: project, label: "b", percentBp: 5000, sortOrder: 1, trigger: "manual" as const },
    ])
    .returning();
  const a = await draftFromInstalment(rows[0].id, ana);
  await db.update(s.projects).set({ fixedPriceCents: 120_000 }).where(eq(s.projects.id, project));
  const b = await draftFromInstalment(rows[1].id, ana);
  expect((await read(a)).subtotalExclCents).toBe(50_000);
  expect((await read(b)).subtotalExclCents).toBe(70_000);
});

describe("quotes", () => {
  it("a new version withdraws the old one when it goes out", async () => {
    const first = await quote();
    await markQuoteSent(first, ana);
    const second = await duplicateQuote(first, ana);
    expect((await getQuote(first))!.quote.status).toBe("sent");
    expect((await getQuote(second))!.replaces).toMatchObject({ id: first });
    await markQuoteSent(second, ana);
    await expect(acceptQuote(first, customer)).rejects.toThrow("quotes.errors.closed");
    expect((await acceptQuote(second, customer))!.invoiceId).toBeTruthy();
  });
  it("a copy for someone else leaves the original alone", async () => {
    const first = await quote();
    await markQuoteSent(first, ana);
    const copy = await duplicateQuote(first, ana);
    const [{ id: other }] = await db
      .insert(s.contacts)
      .values({ kind: "other", firstName: "Joan" })
      .returning();
    await db.update(s.quotes).set({ customerContactId: other }).where(eq(s.quotes.id, copy));
    await markQuoteSent(copy, ana);
    expect((await getQuote(first))!.quote.status).toBe("sent");
  });
  it("one for nothing can be accepted, without an invoice", async () => {
    const id = await quote({ lines: [line({ unitPriceCents: "0" })] });
    await markQuoteSent(id, ana);
    expect(await acceptQuote(id, customer)).toMatchObject({ invoiceId: null });
    await expect(invoiceFromQuote(id, ana)).rejects.toThrow("quotes.errors.free");
  });
  it("keeps saying what the customer was sent", async () => {
    const id = await quote();
    await markQuoteSent(id, ana);
    await db.update(s.contacts).set({ firstName: "Roser" }).where(eq(s.contacts.id, payer));
    await db.update(s.company).set({ legalName: "Otra vof" }).where(eq(s.company.id, 1));
    const { model } = await quoteModel(id);
    expect(model.customer.name).toBe("Rosa");
    expect(model.seller.legalName).toBe("Studex vof");
  });
  it("one with a number is withdrawn, not deleted", async () => {
    const id = await quote();
    vi.stubEnv("VERCEL", "1");
    await expect(
      sendQuote({ id, to: "a@b.test", subject: "x {number}", body: "b" }, ana),
    ).rejects.toThrow();
    vi.unstubAllEnvs();
    expect((await getQuote(id))!.quote).toMatchObject({ status: "draft" });
    await expect(deleteQuote(id, ana)).rejects.toThrow("quotes.errors.numbered");
    await rejectQuote(id, ana);
    expect((await getQuote(id))!.quote.status).toBe("rejected");
  });
});

describe("online payments", () => {
  it("go back to the open payment, and close it when the amount changed", async () => {
    const made = new Map<string, ProviderPayment>();
    const cancelled: string[] = [];
    const fake: PaymentProvider = {
      name: "mollie",
      createCheckout: async (i) => {
        const id = `tr_${made.size + 1}`;
        made.set(id, {
          id,
          invoiceId: i.invoiceId,
          status: "open",
          amountCents: i.amountCents,
          returnedCents: 0,
          paidAt: null,
          method: "ideal",
        });
        return { id, url: `https://pay.example.test/${id}` };
      },
      getPayment: async (id) => made.get(id) ?? null,
      cancel: async (id) => {
        cancelled.push(id);
      },
    };
    useProvider(fake);
    const inv = await issued();
    const first = await startCheckout(inv.id);
    expect(await startCheckout(inv.id)).toBe(first);
    const pay = (amountCents: number, provider: "manual" | "bank" = "manual") =>
      db.transaction((tx) =>
        recordPayment(
          tx,
          { invoiceId: inv.id, amountCents, date: today, method: "bank_transfer", provider },
          ana,
        ),
      );
    await pay(21_000);
    expect(await startCheckout(inv.id)).not.toBe(first);
    expect(cancelled).toEqual(["tr_1"]);
    // Paid, but its message hasn't arrived: it is booked instead of asking for the money again.
    made.get("tr_2")!.status = "paid";
    await expect(startCheckout(inv.id)).rejects.toThrow("payments.errors.amount");
    expect(await read(inv.id)).toMatchObject({ status: "paid" });
    await pay(1_000, "bank");
    expect((await getInvoice(inv.id))!.overpaidCents).toBe(1_000);
  });
});

it("offers the periods that have invoices", async () => {
  expect(await issuedPeriods(today)).toContain(today.slice(0, 4));
});
