"use server";

import { z } from "zod";
import { PAYMENT_METHODS } from "@/lib/book/constants";
import { action } from "@/lib/action";
import { db } from "@/lib/db";
import { assertNoGaps } from "@/lib/email/gaps";
import { mayEmail } from "@/lib/email/limit";
import { fillTemplate } from "@/lib/i18n/doc-format";
import { createCreditNote, issueInvoice } from "@/lib/invoices/issue";
import { deletePayment, recordPayment } from "@/lib/invoices/payments";
import { saveRecurring, setRecurringState } from "@/lib/invoices/recurring";
import { emailSchema, invoiceSchema, quoteSchema, recurringSchema } from "@/lib/invoices/schemas";
import { issueAndSend, markSent, sendInvoice } from "@/lib/invoices/send";
import { deleteDraft, setRemindersPaused, saveInvoice } from "@/lib/invoices/service";
import { draftFromHours, draftFromInstalment } from "@/lib/invoices/sources";
import {
  acceptQuote,
  deleteQuote,
  duplicateQuote,
  invoiceFromQuote,
  markQuoteSent,
  rejectQuote,
  saveQuote,
  sendQuote,
} from "@/lib/quotes/service";
import { saveService, serviceSchema } from "@/lib/services/service";
import { isCustomerRef } from "@/lib/time/schemas";
import { idInput, optText, optUuid, reqDate, reqMoney } from "@/lib/validation/fields";

const draftMade = (id: string) => ({
  redirectTo: `/invoices/${id}`,
  message: "invoices.draftCreated",
});

// --- Invoices ---------------------------------------------------------------
export const saveInvoiceAction = action(invoiceSchema, async (v, user) => {
  const id = await saveInvoice(v, user.id);
  return { redirectTo: `/invoices/${id}`, message: "invoices.draftSaved" };
});
export const deleteDraftAction = action(idInput, async ({ id }, user) => {
  await deleteDraft(id, user.id);
  return { redirectTo: "/invoices", message: "common.deleted" };
});
export const issueInvoiceAction = action(
  z.object({ id: z.string().uuid(), expectedTotalCents: z.number().int() }),
  async (v, user) => {
    await issueInvoice(v.id, user.id, { expectedTotalCents: v.expectedTotalCents });
    return { message: "invoices.issued" };
  },
);
export const creditNoteAction = action(idInput, async ({ id }, user) => ({
  redirectTo: `/invoices/${await createCreditNote(id, user.id)}`,
  message: "invoices.draftCreated",
}));
export const issueAndSendAction = action(
  emailSchema.extend({ expectedTotalCents: z.number().int() }),
  async (v, user) => {
    await mayEmail(user.id);
    const { sent } = await issueAndSend(v, user.id);
    return sent
      ? { message: "invoices.issuedAndSent" }
      : { message: "invoices.issuedNotSent", warning: true };
  },
);
export const sendInvoiceAction = action(emailSchema, async (v, user) => {
  assertNoGaps(v.subject, v.body);
  await mayEmail(user.id);
  await sendInvoice(v, user.id);
  return { message: "invoices.sent" };
});
export const markSentAction = action(idInput, async ({ id }, user) => {
  await markSent(id, user.id);
  return { message: "invoices.markedSent" };
});
export const pauseRemindersAction = action(
  z.object({ id: z.string().uuid(), paused: z.boolean() }),
  async (v, user) => {
    await setRemindersPaused(v.id, v.paused, user.id);
    return { message: v.paused ? "invoices.remindersPaused" : "invoices.remindersOn" };
  },
);
export const recordPaymentAction = action(
  z.object({
    invoiceId: z.string().uuid(),
    amountCents: reqMoney,
    date: reqDate,
    method: z.enum(PAYMENT_METHODS),
    notes: optText(500),
  }),
  async (v, user) => {
    await db.transaction((tx) => recordPayment(tx, v, user.id));
    return { message: "invoices.paymentSaved" };
  },
);
export const deletePaymentAction = action(idInput, async ({ id }, user) => {
  await deletePayment(id, user.id);
  return { message: "invoices.paymentDeleted" };
});
export const hoursInvoiceAction = action(
  z.object({
    customer: z.string().refine(isCustomerRef),
    entryIds: z.array(z.string().uuid()).min(1, "invoices.errors.noHours").max(1000),
    tradeNameId: optUuid,
  }),
  async (v, user) => draftMade(await draftFromHours(v, user.id)),
);
export const instalmentInvoiceAction = action(idInput, async ({ id }, user) =>
  draftMade(await draftFromInstalment(id, user.id)),
);

// --- Quotes -----------------------------------------------------------------
export const saveQuoteAction = action(quoteSchema, async (v, user) => ({
  redirectTo: `/invoices/quotes/${await saveQuote(v, user.id)}`,
  message: "invoices.quoteSaved",
}));
export const deleteQuoteAction = action(idInput, async ({ id }, user) => {
  await deleteQuote(id, user.id);
  return { redirectTo: "/invoices/quotes", message: "common.deleted" };
});
export const duplicateQuoteAction = action(idInput, async ({ id }, user) => ({
  redirectTo: `/invoices/quotes/${await duplicateQuote(id, user.id)}/edit`,
  message: "invoices.quoteCopied",
}));
export const sendQuoteAction = action(emailSchema, async (v, user) => {
  assertNoGaps(...[v.subject, v.body].map((s) => fillTemplate(s, { number: "1" })));
  await mayEmail(user.id);
  await sendQuote(v, user.id);
  return { message: "invoices.quoteSent" };
});
export const markQuoteSentAction = action(idInput, async ({ id }, user) => {
  await markQuoteSent(id, user.id);
  return { message: "invoices.markedSent" };
});
export const acceptQuoteAction = action(idInput, async ({ id }, user) => {
  const done = await acceptQuote(id, { name: null, ip: null, userId: user.id });
  return done?.invoiceId ? draftMade(done.invoiceId) : undefined;
});
export const rejectQuoteAction = action(idInput, async ({ id }, user) => {
  await rejectQuote(id, user.id);
});
export const quoteInvoiceAction = action(idInput, async ({ id }, user) =>
  draftMade(await invoiceFromQuote(id, user.id)),
);

// --- Recurring invoices and services ----------------------------------------
export const saveRecurringAction = action(recurringSchema, async (v, user) => ({
  redirectTo: `/invoices/recurring/${await saveRecurring(v, user.id)}`,
}));
export const recurringStateAction = action(
  z.object({ id: z.string().uuid(), active: z.enum(["active", "paused", "ended"]) }),
  async (v, user) => {
    await setRecurringState(v.id, v.active, user.id);
  },
);
export const saveServiceAction = action(serviceSchema, async (v, user) => {
  await saveService(v, user.id);
});
