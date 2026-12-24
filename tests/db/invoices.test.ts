import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import * as s from "@/db/schema";
import { addDays } from "@/lib/dates";
import { db } from "@/lib/db";
import { todayInAmsterdam } from "@/lib/format";
import { formatDocDate } from "@/lib/i18n/documents";
import { createCreditNote, documentModel, invoicePdf, issueInvoice } from "@/lib/invoices/issue";
import { recordPayment } from "@/lib/invoices/payments";
import { runRecurring, saveRecurring, setRecurringState } from "@/lib/invoices/recurring";
import { invoiceSchema, quoteSchema, recurringSchema } from "@/lib/invoices/schemas";
import {
  draftInvoiceEmail,
  issueAndSend,
  reminderStage,
  sendInvoice,
  sendOverdueReminders,
} from "@/lib/invoices/send";
import { deleteDraft, getInvoice, listInvoices, saveInvoice } from "@/lib/invoices/service";
import { draftFromHours, draftFromInstalment } from "@/lib/invoices/sources";
import { payToken, quoteToken, readPayToken } from "@/lib/links";
import { mollie } from "@/lib/payments/mollie";
import type { PaymentProvider, ProviderPayment } from "@/lib/payments/provider";
import { handleWebhook, startCheckout, syncPayment, useProvider } from "@/lib/payments/service";
import {
  acceptQuote,
  duplicateQuote,
  expireQuotes,
  getQuote,
  invoiceFromQuote,
  markQuoteSent,
  quoteByToken,
  saveQuote,
  sendQuote,
} from "@/lib/quotes/service";
import { setSetting } from "@/lib/settings";
import { freshDb } from "./setup";

let ctx: Awaited<ReturnType<typeof freshDb>>;
let ana: string, studex: string, contact: string, payer: string, org: string, project: string;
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
const values = (o: Record<string, unknown> = {}) =>
  invoiceSchema.parse({
    tradeNameId: studex,
    customer: `contact:${payer}`,
    language: "es",
    serviceDateFrom: today,
    paymentTermsDays: "14",
    lines: [line()],
    ...o,
  });
const make = (o: Record<string, unknown> = {}) => saveInvoice(values(o), ana);
const read = async (id: string) =>
  (await db.select().from(s.invoices).where(eq(s.invoices.id, id)))[0];
async function issued(o: Record<string, unknown> = {}) {
  const id = await make(o);
  await issueInvoice(id, ana);
  return read(id);
}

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
  const address = { addressLine1: "Carrer Major 1", postalCode: "17001", city: "Girona" };
  [{ id: payer }] = await db
    .insert(s.contacts)
    .values({ kind: "parent", firstName: "Rosa", email: "rosa@example.test", ...address })
    .returning();
  [{ id: contact }] = await db
    .insert(s.contacts)
    .values({ kind: "student", firstName: "Pau", payerContactId: payer, leadStage: "call_done" })
    .returning();
  [{ id: org }] = await db
    .insert(s.organisations)
    .values({ name: "Forn", ...address })
    .returning();
  [{ id: project }] = await db
    .insert(s.projects)
    .values({
      name: "Plan completo",
      tradeNameId: studex,
      ownerUserId: ana,
      customerContactId: contact,
      fixedPriceCents: 100_000,
    })
    .returning();
});
afterAll(() => ctx.sql.end());
afterEach(() => {
  useProvider(null);
  vi.unstubAllEnvs();
});

describe("issuing", () => {
  it("doesn't number an invoice while something the law asks for is missing", async () => {
    const id = await make();
    await expect(issueInvoice(id, ana)).rejects.toThrow("invoices.errors.incomplete");
    expect(await read(id)).toMatchObject({ status: "draft", number: null });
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
    await issueInvoice(id, ana);
    const inv = await read(id);
    const year = today.slice(0, 4);
    expect(inv).toMatchObject({
      status: "issued",
      number: `STX-${year}-0001`,
      issueDate: today,
      dueDate: addDays(today, 14),
      subtotalExclCents: 100_000,
      vatTotalCents: 21_000,
      totalInclCents: 121_000,
    });
    expect(inv.sellerSnapshot).toMatchObject({ legalName: "Studex vof", kvkNumber: "12345678" });
    expect(inv.customerSnapshot).toMatchObject({
      name: "Rosa",
      addressLines: ["Carrer Major 1", "17001 Girona"],
    });
  });
  it("keeps its PDF, whatever changes later", async () => {
    const inv = await issued();
    const first = await invoicePdf(inv.id);
    expect(Buffer.from(first.data.subarray(0, 5)).toString()).toBe("%PDF-");
    await db.update(s.contacts).set({ firstName: "Otra" }).where(eq(s.contacts.id, payer));
    expect((await documentModel(inv.id)).model.customer.name).toBe("Rosa");
    expect(
      Buffer.compare(Buffer.from((await invoicePdf(inv.id)).data), Buffer.from(first.data)),
    ).toBe(0);
    await db.update(s.contacts).set({ firstName: "Rosa" }).where(eq(s.contacts.id, payer));
  });
  it("numbers several at once without gaps or repeats, and refuses a second issue", async () => {
    const ids = await Promise.all([make(), make(), make(), make()]);
    await Promise.all(ids.map((id) => issueInvoice(id, ana)));
    const numbers = (await Promise.all(ids.map(read)))
      .map((i) => i.sequenceNumber!)
      .sort((a, b) => a - b);
    expect(numbers.map((n) => n - numbers[0])).toEqual([0, 1, 2, 3]);
    await expect(issueInvoice(ids[0], ana)).rejects.toThrow("invoices.errors.issued");
    await expect(saveInvoice(values({ id: ids[0] }), ana)).rejects.toThrow(
      "invoices.errors.issued",
    );
    await expect(deleteDraft(ids[0], ana)).rejects.toThrow("invoices.errors.issued");
  });
  it("stops when the total is no longer the one on screen", async () => {
    const id = await make();
    await expect(issueInvoice(id, ana, { expectedTotalCents: 1 })).rejects.toThrow("totalChanged");
  });
  it("charges no VAT under the KOR, with the exemption line, and only while it applies", async () => {
    const kor = {
      enabled: true,
      since: "2030-01-01",
      until: null,
      thresholdCents: null,
      warnAtPercent: 80,
      exemptionText: { es: "Exento por KOR" },
    };
    await setSetting("vat.kor", kor, ana);
    expect(await issued()).toMatchObject({ vatScheme: "standard", vatTotalCents: 21_000 });
    await setSetting("vat.kor", { ...kor, since: null }, ana);
    const inv = await issued();
    expect(inv).toMatchObject({
      vatScheme: "kor",
      vatTotalCents: 0,
      totalInclCents: 100_000,
      legalNotes: ["Exento por KOR"],
    });
    await setSetting("vat.kor", { ...kor, enabled: false }, ana);
  });
});

describe("credit notes", () => {
  it("correct an invoice in their own series, and never for more than it has", async () => {
    const inv = await issued();
    const id = await createCreditNote(inv.id, ana);
    expect(await createCreditNote(inv.id, ana)).toBe(id); // the open draft, not a second one
    const [l] = (await getInvoice(id))!.lines;
    const edit = (quantity: string) =>
      saveInvoice(values({ id, lines: [line({ id: l.id, quantity })] }), ana);
    await edit("-1.5");
    await expect(issueInvoice(id, ana)).rejects.toThrow("incomplete");
    await edit("-0.25");
    await issueInvoice(id, ana);
    expect(await read(id)).toMatchObject({ kind: "credit_note", totalInclCents: -30_250 });
    expect((await read(id)).number).toMatch(/^STX-CN-\d{4}-0001$/);
    expect((await getInvoice(inv.id))!.openCents).toBe(90_750);
    // The rest.
    const rest = await createCreditNote(inv.id, ana);
    await expect(issueInvoice(rest, ana)).rejects.toThrow("incomplete");
    const [r] = (await getInvoice(rest))!.lines;
    await saveInvoice(values({ id: rest, lines: [line({ id: r.id, quantity: "-0.75" })] }), ana);
    await issueInvoice(rest, ana);
    expect(await read(inv.id)).toMatchObject({ status: "credited" });
    await expect(createCreditNote(inv.id, ana)).rejects.toThrow("cannotCredit");
  });
  it("keep the VAT rate of the original after a change of rates", async () => {
    const inv = await issued();
    await setSetting("vat.rates", { standard_21: 2500, reduced_9: 900, zero: 0 }, ana);
    const id = await createCreditNote(inv.id, ana);
    await issueInvoice(id, ana);
    expect(await read(id)).toMatchObject({ vatTotalCents: -21_000, totalInclCents: -121_000 });
    await setSetting("vat.rates", { standard_21: 2100, reduced_9: 900, zero: 0 }, ana);
  });
});

describe("where invoices come from", () => {
  const hours = async (minutes: number, rateCents: number, o = {}) =>
    (
      await db
        .insert(s.timeEntries)
        .values({
          userId: ana,
          date: today,
          durationMinutes: minutes,
          projectId: project,
          activity: "client_work",
          billable: true,
          rateCents,
          ...o,
        })
        .returning()
    )[0].id;
  const lineOf = async (id: string) =>
    (await db.select().from(s.timeEntries).where(eq(s.timeEntries.id, id)))[0].invoiceLineId;

  it("hours: one line per rate, billed once, to whoever pays", async () => {
    const [a, b, c] = [await hours(90, 6000), await hours(20, 6000), await hours(60, 8000)];
    const input = { customer: `contact:${contact}`, entryIds: [a, b, c] };
    const id = await draftFromHours(input, ana);
    const d = (await getInvoice(id))!;
    expect(d.invoice.customerContactId).toBe(payer);
    expect(d.lines.map((l) => [l.quantity, l.lineExclCents])).toEqual([
      ["1.833", 10_998],
      ["1.000", 8_000],
    ]);
    await expect(draftFromHours(input, ana)).rejects.toThrow("hoursTaken");
    await deleteDraft(id, ana);
    expect(await lineOf(a)).toBeNull();
    const again = await draftFromHours(input, ana);
    // A line taken off the draft frees its hours; the other keeps them.
    const [first] = (await getInvoice(again))!.lines;
    await saveInvoice(
      values({ id: again, lines: [line({ id: first.id, description: "Horas" })] }),
      ana,
    );
    expect(await lineOf(a)).toBe(first.id);
    expect(await lineOf(c)).toBeNull();
    await issueInvoice(again, ana);
    await issueInvoice(await createCreditNote(again, ana), ana);
    expect(await lineOf(a)).toBeNull();
    const own = await hours(30, 6000, { projectId: null, organisationId: org });
    await expect(
      draftFromHours({ customer: `contact:${contact}`, entryIds: [own], tradeNameId: studex }, ana),
    ).rejects.toThrow("hoursCustomer");
  });
  it("instalments: percentages add up to the price, each invoiced once", async () => {
    const parts = await db
      .insert(s.projectInstalments)
      .values(
        [3333, 3333, 3334].map((percentBp, i) => ({
          projectId: project,
          label: `Pago ${i + 1}`,
          percentBp,
          trigger: "manual" as const,
          sortOrder: i,
        })),
      )
      .returning();
    const ids = [];
    for (const p of parts) ids.push(await draftFromInstalment(p.id, ana));
    const sums = await Promise.all(ids.map(async (id) => (await read(id)).subtotalExclCents));
    expect(sums.reduce((a, b) => a + b, 0)).toBe(100_000);
    await expect(draftFromInstalment(parts[0].id, ana)).rejects.toThrow("instalmentInvoiced");
    await deleteDraft(ids[0], ana);
    await draftFromInstalment(parts[0].id, ana);
  });
});

describe("quotes", () => {
  const quote = (o: Record<string, unknown> = {}) =>
    saveQuote(
      quoteSchema.parse({
        tradeNameId: studex,
        customer: `contact:${contact}`,
        language: "ca",
        validUntil: addDays(today, 30),
        lines: [line()],
        ...o,
      }),
      ana,
    );
  const status = async (id: string) => (await getQuote(id))!.quote.status;

  it("go out with a number and a link; accepting prepares the invoice, once", async () => {
    const id = await quote();
    expect(await quoteByToken(quoteToken(id))).toBeNull();
    await sendQuote({ id, to: "pau@example.test", subject: "Q {number}", body: "Hola" }, ana);
    const q = (await quoteByToken(quoteToken(id)))!;
    expect(q).toMatchObject({ status: "sent", totalInclCents: 121_000 });
    expect(q.number).toMatch(/^STX-Q-\d{4}-0001$/);
    const [mail] = await db.select().from(s.emailLog).where(eq(s.emailLog.entityId, id));
    expect(mail.subject).toBe(`Q ${q.number}`);
    const [lead] = await db.select().from(s.contacts).where(eq(s.contacts.id, contact));
    expect(lead.leadStage).toBe("proposal_sent");
    await expect(
      saveQuote(
        quoteSchema.parse({
          id,
          tradeNameId: studex,
          customer: `contact:${contact}`,
          language: "ca",
          validUntil: today,
          lines: [line()],
        }),
        ana,
      ),
    ).rejects.toThrow("quotes.errors.sent");

    const by = { name: "Pau Soler", ip: "1.2.3.4", userId: null };
    const both = await Promise.all([acceptQuote(id, by), acceptQuote(id, by)]);
    expect(both.filter(Boolean)).toHaveLength(1);
    const invoice = (await getQuote(id))!.invoice!;
    expect(invoice).toMatchObject({
      status: "draft",
      customerContactId: payer,
      totalInclCents: 121_000,
      language: "ca",
    });
    expect(
      await db.select().from(s.notifications).where(eq(s.notifications.type, "quote.accepted")),
    ).toHaveLength(1);
    await issueInvoice(invoice.id, ana);
    expect(await status(id)).toBe("converted");
    // Undone with a credit note: it can be invoiced again.
    await issueInvoice(await createCreditNote(invoice.id, ana), ana);
    expect(await status(id)).toBe("accepted");
    expect(await invoiceFromQuote(id, ana)).not.toBe(invoice.id);
  });
  it("can't be accepted after their last day", async () => {
    const id = await quote();
    await markQuoteSent(id, ana);
    const late = addDays(today, 31);
    await expect(acceptQuote(id, { name: "Pau", ip: null, userId: null }, late)).rejects.toThrow(
      "quotes.errors.closed",
    );
    await expireQuotes(late);
    expect(await status(id)).toBe("expired");
    const copy = await duplicateQuote(id, ana);
    expect((await getQuote(copy))!.quote).toMatchObject({ status: "draft", number: null });
  });
  it("go back to draft, keeping the number, when the email fails", async () => {
    const id = await quote();
    vi.stubEnv("VERCEL", "1");
    const mail = { id, to: "pau@example.test", subject: "Q", body: "Hola" };
    await expect(sendQuote(mail, ana)).rejects.toThrow("emailOff");
    vi.unstubAllEnvs();
    const { quote: q } = (await getQuote(id))!;
    expect(q).toMatchObject({ status: "draft", sentAt: null });
    await sendQuote(mail, ana);
    expect((await getQuote(id))!.quote).toMatchObject({ status: "sent", number: q.number });
  });
});

describe("online payments", () => {
  function fake(p: Partial<ProviderPayment> & { id: string }): PaymentProvider {
    return {
      name: "mollie",
      cancel: async () => {},
      createCheckout: async (i) => {
        p.invoiceId = i.invoiceId;
        p.amountCents = i.amountCents;
        return { id: p.id, url: "https://pay.example.test/x" };
      },
      getPayment: async (id) =>
        id === p.id
          ? {
              invoiceId: null,
              status: "open",
              amountCents: 0,
              returnedCents: 0,
              paidAt: null,
              method: "ideal",
              ...p,
            }
          : null,
    };
  }
  it("mark the invoice paid once, and take refunds back", async () => {
    const inv = await issued();
    const p: Partial<ProviderPayment> & { id: string } = { id: "tr_one" };
    useProvider(fake(p));
    expect(await startCheckout(inv.id)).toBe("https://pay.example.test/x");
    expect(await syncPayment("tr_one")).toBe("open");
    Object.assign(p, { status: "paid", paidAt: new Date() });
    await Promise.all([handleWebhook("tr_one"), handleWebhook("tr_one"), handleWebhook("tr_one")]);
    expect(await read(inv.id)).toMatchObject({ status: "paid", amountPaidCents: 121_000 });
    await expect(startCheckout(inv.id)).rejects.toThrow();
    p.returnedCents = 21_000;
    await handleWebhook("tr_one");
    await handleWebhook("tr_one");
    expect(await read(inv.id)).toMatchObject({
      status: "partially_paid",
      amountPaidCents: 100_000,
    });
    p.returnedCents = 121_000;
    await handleWebhook("tr_one");
    expect(await read(inv.id)).toMatchObject({ status: "issued", amountPaidCents: 0 });
    expect(await syncPayment("tr_other")).toBe("unknown");
  });
  it("speaks Mollie's format", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const reply = (body: object) =>
      mollie("test_key", (async (url: string, init?: RequestInit) => {
        calls.push({ url, init });
        return Response.json(body);
      }) as typeof fetch);
    const out = await reply({
      id: "tr_x",
      _links: { checkout: { href: "https://www.mollie.com/checkout/x" } },
    }).createCheckout({
      amountCents: 121_005,
      description: "STX-2027-0001",
      invoiceId: org,
      redirectUrl: "https://app.test/pay/x",
      language: "ca",
    });
    expect(out).toEqual({ id: "tr_x", url: "https://www.mollie.com/checkout/x" });
    expect(JSON.parse(String(calls[0].init!.body))).toEqual({
      amount: { currency: "EUR", value: "1210.05" },
      description: "STX-2027-0001",
      redirectUrl: "https://app.test/pay/x",
      locale: "ca_ES",
      metadata: { invoiceId: org },
    });
    const eur = (value: string) => ({ currency: "EUR", value });
    const payment = await reply({
      id: "tr_x",
      status: "paid",
      amount: eur("1210.05"),
      amountRefunded: eur("10.05"),
      paidAt: "2027-03-01T10:00:00+00:00",
      method: "creditcard",
      metadata: { invoiceId: org },
      _links: {},
    }).getPayment("tr_x");
    expect(payment).toMatchObject({ amountCents: 121_005, returnedCents: 1005, method: "card" });
    expect(await reply({}).getPayment("../orders")).toBeNull();
  });
  it("only opens real payment links", () => {
    const token = payToken(org);
    expect(readPayToken(token)).toBe(org);
    expect(readPayToken(`${token.slice(0, -1)}!`)).toBeNull();
    expect(readPayToken(`${contact}${token.slice(36)}`)).toBeNull();
  });
});

describe("recurring invoices", () => {
  const agreement = (o: Record<string, unknown> = {}) =>
    saveRecurring(
      recurringSchema.parse({
        name: "Hosting",
        tradeNameId: studex,
        customer: `organisation:${org}`,
        language: "nl",
        interval: "monthly",
        nextRunDate: today,
        autoSend: "draft",
        lines: [line()],
        ...o,
      }),
      ana,
    );
  const count = async (id: string) =>
    (await db.select().from(s.invoices).where(eq(s.invoices.recurringInvoiceId, id))).length;

  it("make one invoice per period, however often the job runs, until the last day", async () => {
    await expect(agreement({ nextRunDate: addDays(today, -1) })).rejects.toThrow("pastRun");
    const id = await agreement({ endDate: addDays(today, 40) });
    await Promise.all([runRecurring(today), runRecurring(today)]);
    expect(await count(id)).toBe(1);
    await runRecurring(addDays(today, 100));
    expect(await count(id)).toBe(2);
    const [r] = await db.select().from(s.recurringInvoices).where(eq(s.recurringInvoices.id, id));
    expect(r.active).toBe("ended");
  });
  it("issue and send when asked to; what can't be issued stays a draft", async () => {
    const id = await agreement({ autoSend: "issue_and_send", customer: `contact:${payer}` });
    const [ok] = await runRecurring(today);
    expect(await read(ok)).toMatchObject({ status: "sent" });
    await setRecurringState(id, "paused", ana);
    const incomplete = await agreement({ autoSend: "issue", customer: `contact:${contact}` });
    const [draft] = await runRecurring(today);
    expect(await read(draft)).toMatchObject({ status: "draft", number: null });
    await setRecurringState(incomplete, "ended", ana);
  });
});

describe("overdue reminders", () => {
  it("reach the last stage due, once each, and only for sent invoices", async () => {
    expect(reminderStage([3, 14, 30], 2)).toBeNull();
    expect(reminderStage([30, 3, 14], 20)).toEqual({ days: 14, key: "overdue_second" });
    expect(reminderStage([3, 14, 30], 99)).toEqual({ days: 30, key: "overdue_final" });
    const inv = await issued();
    const unsent = await issued();
    const paused = await issued();
    const mail = { to: "otra@example.test", subject: "F", body: "Hola" };
    await sendInvoice({ id: inv.id, ...mail }, ana);
    await sendInvoice({ id: paused.id, ...mail }, ana);
    await db.update(s.invoices).set({ remindersPaused: true }).where(eq(s.invoices.id, paused.id));
    const sentTo = async (id: string) =>
      (
        await db
          .select()
          .from(s.emailLog)
          .where(and(eq(s.emailLog.entityId, id)))
      )
        .filter((e) => e.templateKey?.startsWith("overdue"))
        .map((e) => [e.templateKey, e.to]);
    await sendOverdueReminders(addDays(inv.dueDate!, 2));
    expect(await read(inv.id)).toMatchObject({ status: "overdue" });
    expect(await sentTo(inv.id)).toEqual([]);
    const later = addDays(inv.dueDate!, 16);
    await Promise.all([sendOverdueReminders(later), sendOverdueReminders(later)]);
    expect(await sentTo(inv.id)).toEqual([["overdue_second", mail.to]]);
    expect(await sentTo(unsent.id)).toEqual([]);
    expect(await sentTo(paused.id)).toEqual([]);
    await db.transaction((tx) =>
      recordPayment(
        tx,
        { invoiceId: inv.id, amountCents: 121_000, date: today, method: "bank_transfer" },
        ana,
      ),
    );
    await sendOverdueReminders(addDays(inv.dueDate!, 40));
    expect(await sentTo(inv.id)).toHaveLength(1);
  });
});

it("lists with what is open", async () => {
  const { rows } = await listInvoices({ status: "paid" });
  expect(rows.every((r) => r.openCents === 0)).toBe(true);
  expect((await listInvoices({ q: "rosa" })).total).toBeGreaterThan(3);
});

describe("issue and send in one step", () => {
  const press = async (id: string, o: object = {}) => {
    const mail = await draftInvoiceEmail(id);
    return issueAndSend(
      {
        id,
        expectedTotalCents: 121_000,
        to: mail.to,
        subject: mail.subject,
        body: mail.body,
        ...o,
      },
      ana,
    );
  };
  const mailsOf = (id: string) => db.select().from(s.emailLog).where(eq(s.emailLog.entityId, id));

  it("shows the email beforehand; what isn't known until then stays open", async () => {
    const id = await make();
    const mail = await draftInvoiceEmail(id);
    expect(mail).toMatchObject({
      to: "rosa@example.test",
      subject: "Factura {number} de Studex",
    });
    expect(mail.body).toContain("Hola, Rosa:");
    expect(mail.body).toMatch(
      /la factura \{number\}, por un total de 1\.210,00.€\. Vence el \{dueDate\}\./,
    );
  });
  it("gives it its number, sends it with that number and marks it as sent", async () => {
    const print = vi.spyOn(console, "info").mockClear();
    const id = await make();
    expect(await press(id)).toEqual({ sent: true });
    const inv = await read(id);
    expect(inv).toMatchObject({ status: "sent", sentAt: expect.any(Date) });
    expect(await mailsOf(id)).toMatchObject([
      { subject: `Factura ${inv.number} de Studex`, status: "sent", templateKey: "invoice_sent" },
    ]);
    expect(print.mock.lastCall![0]).toContain(`factura ${inv.number}, por un total`);
    expect(print.mock.lastCall![0]).toContain(`Vence el ${formatDocDate(inv.dueDate!, "es")}.`);
  });
  it("stays issued when the email fails, and can then be sent", async () => {
    const id = await make();
    const mail = await draftInvoiceEmail(id);
    vi.stubEnv("VERCEL", "1");
    expect(await press(id)).toEqual({ sent: false });
    expect(await read(id)).toMatchObject({ status: "issued", sentAt: null });
    vi.unstubAllEnvs();
    await sendInvoice({ id, to: mail.to, subject: "Factura", body: "Hola" }, ana);
    expect(await read(id)).toMatchObject({ status: "sent" });
  });
  it("neither issues nor sends when the total isn't the one that was shown, or a gap is open", async () => {
    const id = await make();
    await expect(press(id, { expectedTotalCents: 100 })).rejects.toThrow("totalChanged");
    await expect(press(id, { body: "Hola {nombre}" })).rejects.toThrow("send.errors.gaps");
    expect(await read(id)).toMatchObject({ status: "draft", number: null });
    expect(await mailsOf(id)).toEqual([]);
  });
  it("goes out once when the button is pressed twice", async () => {
    const id = await make();
    const r = await Promise.allSettled([press(id), press(id)]);
    expect(r.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await mailsOf(id)).toHaveLength(1);
  });
});
