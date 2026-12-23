import type { PaymentMethod } from "@/lib/book/constants";
import type { PaymentProvider, ProviderPayment } from "./provider";

const API = "https://api.mollie.com/v2";
const LOCALE = { es: "es_ES", ca: "ca_ES", en: "en_GB", nl: "nl_NL" } as const;
const METHODS: Record<string, PaymentMethod> = {
  ideal: "ideal",
  creditcard: "card",
  applepay: "card",
  googlepay: "card",
  directdebit: "sepa_direct_debit",
  paypal: "paypal",
  bizum: "bizum",
  banktransfer: "bank_transfer",
};
interface Amount {
  currency: string;
  value: string;
}
interface MolliePayment {
  id: string;
  status: string;
  amount: Amount;
  amountRefunded?: Amount;
  amountChargedBack?: Amount;
  paidAt?: string | null;
  method?: string | null;
  metadata?: { invoiceId?: string } | null;
  _links: { checkout?: { href: string } };
}
const value = (cents: number) => (cents / 100).toFixed(2);
const cents = (a?: Amount | null) => (a ? Math.round(Number(a.value) * 100) : 0);

/** Mollie's REST API. `fetcher` is replaced in tests. */
export function mollie(apiKey: string, fetcher: typeof fetch = fetch): PaymentProvider {
  const call = async (path: string, init?: RequestInit) =>
    fetcher(`${API}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
  return {
    name: "mollie",
    async createCheckout(i) {
      const res = await call("/payments", {
        method: "POST",
        body: JSON.stringify({
          amount: { currency: "EUR", value: value(i.amountCents) },
          description: i.description,
          redirectUrl: i.redirectUrl,
          ...(i.webhookUrl ? { webhookUrl: i.webhookUrl } : {}),
          locale: LOCALE[i.language],
          metadata: { invoiceId: i.invoiceId },
        }),
      });
      if (!res.ok) throw new Error(`Mollie ${res.status}: ${(await res.text()).slice(0, 300)}`);
      const p = (await res.json()) as MolliePayment;
      const url = p._links.checkout?.href;
      if (!url) throw new Error("Mollie returned no checkout link");
      return { id: p.id, url };
    },
    async cancel(id) {
      const res = await call(`/payments/${encodeURIComponent(id)}`, { method: "DELETE" });
      // 422: this payment can't be cancelled any more; 404: it is gone.
      if (!res.ok && res.status !== 404 && res.status !== 422)
        throw new Error(`Mollie ${res.status}`);
    },
    async getPayment(id) {
      if (!/^tr_\w{1,60}$/.test(id)) return null;
      const res = await call(`/payments/${id}`);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`Mollie ${res.status}`);
      const p = (await res.json()) as MolliePayment;
      if (p.amount.currency !== "EUR") throw new Error(`Mollie payment in ${p.amount.currency}`);
      const status: ProviderPayment["status"] =
        p.status === "paid"
          ? "paid"
          : ["failed", "canceled", "expired"].includes(p.status)
            ? "failed"
            : "open";
      return {
        id: p.id,
        invoiceId: p.metadata?.invoiceId ?? null,
        status,
        amountCents: cents(p.amount),
        returnedCents: cents(p.amountRefunded) + cents(p.amountChargedBack),
        paidAt: p.paidAt ? new Date(p.paidAt) : null,
        method: METHODS[p.method ?? ""] ?? "other",
      };
    },
  };
}
