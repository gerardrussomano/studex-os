"use server";

import { z } from "zod";
import { action } from "@/lib/action";
import { draftForPayment } from "@/lib/agreements/payments";
import {
  cancelLinks,
  markAgreementSent,
  renewLink,
  sendAgreement,
  sendCopies,
  setBirthDate,
  signForStudex,
} from "@/lib/agreements/service";
import {
  decideRefund,
  markRefunded,
  matchWithdrawal,
  recordWithdrawal,
} from "@/lib/agreements/withdrawal";
import { mayEmail } from "@/lib/email/limit";
import { UserError } from "@/lib/errors";
import { todayInAmsterdam } from "@/lib/format";
import { duplicateQuote } from "@/lib/quotes/service";
import { idInput, reqDate, reqMoneyPositive, reqUuid } from "@/lib/validation/fields";

/** Some of it went out: said as a warning, so that nobody thinks everyone has it. */
const partly = (failed: string[], ok: string, some: string) =>
  failed.length ? { message: some, warning: true } : { message: ok };

export const sendAgreementAction = action(idInput, async ({ id }, user) => {
  await mayEmail(user.id);
  const { failed } = await sendAgreement(id, user.id);
  return partly(failed, "agreements.sent", "agreements.sentPartly");
});
export const markAgreementSentAction = action(idInput, async ({ id }, user) => {
  await markAgreementSent(id, user.id);
  return { message: "invoices.markedSent" };
});
export const birthDateAction = action(
  z.object({ id: reqUuid, dateOfBirth: reqDate }),
  async ({ id, dateOfBirth }, user) => {
    if (dateOfBirth >= todayInAmsterdam()) throw new UserError("validation.date", "dateOfBirth");
    await setBirthDate(id, dateOfBirth, user.id);
  },
);
export const resendLinkAction = action(idInput, async ({ id }, user) => {
  await mayEmail(user.id);
  await renewLink(id, user.id, true);
  return { message: "agreements.linkSent" };
});
/** The address is shown once: afterwards only its hash exists. */
export const newLinkAction = action(idInput, async ({ id }, user) => ({
  message: "agreements.linkMade",
  data: await renewLink(id, user.id, false),
}));
export const cancelLinksAction = action(idInput, async ({ id }, user) => {
  await cancelLinks(id, user.id);
  return { message: "agreements.linksCancelled" };
});
export const signForStudexAction = action(idInput, async ({ id }, user) => {
  await mayEmail(user.id);
  const { failed } = await signForStudex(id, user.id);
  return partly(failed, "agreements.completed", "agreements.completedNotSent");
});
export const sendCopiesAction = action(idInput, async ({ id }, user) => {
  await mayEmail(user.id);
  const { failed } = await sendCopies(id);
  return partly(failed, "agreements.copiesSent", "agreements.completedNotSent");
});
export const newVersionAction = action(idInput, async ({ id }, user) => ({
  redirectTo: `/invoices/quotes/${await duplicateQuote(id, user.id)}/edit`,
  message: "invoices.quoteCopied",
}));
export const copyAgreementAction = action(idInput, async ({ id }, user) => ({
  redirectTo: `/invoices/quotes/${await duplicateQuote(id, user.id, false)}/edit`,
  message: "invoices.quoteCopied",
}));
export const paymentInvoiceAction = action(idInput, async ({ id }, user) => ({
  redirectTo: `/invoices/${await draftForPayment(id, user.id)}`,
  message: "invoices.draftCreated",
}));

// --- Withdrawal -------------------------------------------------------------
export const recordWithdrawalAction = action(
  z.object({ quoteId: reqUuid, receivedOn: reqDate }),
  async (v, user) => {
    await mayEmail(user.id);
    await recordWithdrawal(v, user.id);
  },
);
export const matchWithdrawalAction = action(
  z.object({ id: reqUuid, quoteId: reqUuid }),
  async (v, user) => {
    await matchWithdrawal(v.id, v.quoteId, user.id);
  },
);
export const decideRefundAction = action(
  z.object({ id: reqUuid, refundCents: reqMoneyPositive }),
  async (v, user) => {
    await decideRefund(v, user.id);
  },
);
export const markRefundedAction = action(idInput, async ({ id }, user) => {
  await markRefunded(id, user.id);
});
