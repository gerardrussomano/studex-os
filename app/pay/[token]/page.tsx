import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { PublicFrame } from "@/components/public/frame";
import { PublicMessage } from "@/components/public/message";
import { PayButton, Recheck } from "@/components/public/pay-button";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/status";
import { tradeNames } from "@/db/schema";
import { db } from "@/lib/db";
import { clientIp } from "@/lib/http-client-ip";
import { docTranslator, formatDocDate } from "@/lib/i18n/documents";
import { publicInvoice } from "@/lib/invoices/public";
import { docMoney } from "@/lib/invoices/show";
import { openAmount, provider, syncPayment } from "@/lib/payments/service";
import { rateLimit } from "@/lib/rate-limit";

type Props = {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ back?: string }>;
};
export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const i = await publicInvoice((await params).token);
  return {
    title: {
      absolute: i ? docTranslator(i.language)("payPage.title", { number: i.number! }) : "404",
    },
    referrer: "no-referrer",
  };
}

export default async function PayPage({ params, searchParams }: Props) {
  const [{ token }, { back }] = await Promise.all([params, searchParams]);
  if (!(await rateLimit(`public:${await clientIp()}`, 60, 600)))
    return <PublicMessage message="errors.busy" />;
  const i = await publicInvoice(token);
  if (!i) notFound();
  // Back from the payment page: ask for the result instead of waiting for the webhook.
  const result =
    back && i.paymentProviderRef
      ? await syncPayment(i.paymentProviderRef).catch(() => "open" as const)
      : null;
  const [open, [tradeName]] = await Promise.all([
    openAmount(i.id),
    db.select().from(tradeNames).where(eq(tradeNames.id, i.tradeNameId)),
  ]);
  const t = docTranslator(i.language);
  const p = (k: string, v?: Record<string, string>) => t(`payPage.${k}`, v);
  const seller = i.sellerSnapshot!;
  const waiting = open > 0 && result === "open";
  const rows: [string, string | undefined][] = [
    [p("beneficiary"), seller.legalName],
    [t("iban"), seller.iban],
    [p("amount"), docMoney(open)],
    [p("reference"), i.number!],
  ];
  return (
    <PublicFrame brand={tradeName.brand} lang={i.language}>
      <h1 className="type-title text-navy-ink">{p("title", { number: i.number! })}</h1>
      <p className="mt-2 mb-8">
        {tradeName.name} · {i.customerSnapshot?.name}
        {i.dueDate ? ` · ${t("due")} ${formatDocDate(i.dueDate, i.language)}` : ""}
      </p>
      <div className="grid gap-6">
        {i.status === "credited" ? (
          <Notice tone="info">{p("credited")}</Notice>
        ) : open === 0 ? (
          <Notice tone="ok" title={p("paid")}>
            {p("paidBody")}
          </Notice>
        ) : (
          <>
            {waiting ? (
              <Notice tone="info">
                {p("processing")}
                <Recheck />
              </Notice>
            ) : result === "failed" ? (
              <Notice tone="warning">{p("failed")}</Notice>
            ) : null}
            <Card>
              <p className="type-eyebrow text-text">{p("open")}</p>
              <p className="num mt-1 mb-6 type-title text-navy-ink">{docMoney(open)}</p>
              {provider() && !waiting ? (
                <PayButton token={token} label={p("online")} error={p("error")} />
              ) : null}
              {seller.iban ? (
                <div className={provider() && !waiting ? "mt-8" : undefined}>
                  <CardTitle className="mb-3">{p("transfer")}</CardTitle>
                  <dl className="border-t border-line">
                    {rows.map(([k, v]) =>
                      v ? (
                        <div
                          key={k}
                          className="flex flex-wrap justify-between gap-x-6 border-b border-line py-3"
                        >
                          <dt>{k}</dt>
                          <dd className="num font-medium text-navy-ink">{v}</dd>
                        </div>
                      ) : null,
                    )}
                  </dl>
                </div>
              ) : null}
            </Card>
          </>
        )}
        <Button asChild variant="ghost" size="sm" className="justify-self-start">
          <a href={`/pay/${token}/pdf`} target="_blank" rel="noopener">
            {p("download")}
          </a>
        </Button>
      </div>
    </PublicFrame>
  );
}
