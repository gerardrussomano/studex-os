import type { PaymentMethod } from "@/lib/book/constants";
import type { DocLanguage } from "@/lib/i18n/documents";

/** What the app needs from an online payment service. Mollie is the first one. */
export interface CheckoutInput {
  amountCents: number;
  description: string;
  invoiceId: string;
  redirectUrl: string;
  /** Left out when the app isn't reachable from the internet (local development). */
  webhookUrl?: string;
  language: DocLanguage;
}
export interface ProviderPayment {
  id: string;
  /** The invoice it was made for, from the data we attached to it. */
  invoiceId: string | null;
  status: "open" | "paid" | "failed";
  amountCents: number;
  /** Refunds and chargebacks: money that went back. */
  returnedCents: number;
  paidAt: Date | null;
  method: PaymentMethod;
}
export interface PaymentProvider {
  name: "mollie";
  createCheckout(input: CheckoutInput): Promise<{ id: string; url: string }>;
  /** The state of a payment, asked directly to the service. */
  getPayment(id: string): Promise<ProviderPayment | null>;
  /** Closes a payment nobody finished, so that it can't be paid next to a newer one. */
  cancel(id: string): Promise<void>;
}
