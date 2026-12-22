import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DocumentPreview } from "@/components/invoices/document-preview";
import { AcceptForm } from "@/components/public/accept-form";
import { PublicMessage } from "@/components/public/message";
import { PublicFrame } from "@/components/public/frame";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/status";
import { todayInAmsterdam } from "@/lib/format";
import { clientIp } from "@/lib/http-client-ip";
import { docTranslator, formatDocDate } from "@/lib/i18n/documents";
import { docMoney } from "@/lib/invoices/show";
import { isExpired, quoteByToken, quoteModel } from "@/lib/quotes/service";
import { rateLimit } from "@/lib/rate-limit";

type Props = { params: Promise<{ token: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const q = await quoteByToken((await params).token);
  return {
    title: {
      absolute: q ? docTranslator(q.language)("quotePage.title", { number: q.number! }) : "404",
    },
    referrer: "no-referrer",
  };
}

export default async function PublicQuotePage({ params }: Props) {
  const { token } = await params;
  if (!(await rateLimit(`public:${await clientIp()}`, 60, 600)))
    return <PublicMessage message="errors.busy" />;
  const found = await quoteByToken(token);
  if (!found) notFound();
  const { quote: q, model, tradeName } = await quoteModel(found.id);
  const t = docTranslator(q.language);
  const p = (k: string, v?: Record<string, string>) => t(`quotePage.${k}`, v);
  const accepted = q.status === "accepted" || q.status === "converted";
  const expired = isExpired(q, todayInAmsterdam());
  const email = model.seller.email;
  return (
    <PublicFrame brand={tradeName.brand} lang={q.language}>
      <h1 className="type-title text-navy-ink">{p("title", { number: q.number! })}</h1>
      <p className="mt-2 mb-8">
        {p("from", { name: tradeName.name })} · {model.customer.name} · {t("validUntil")}{" "}
        {formatDocDate(q.validUntil!, q.language)}
      </p>
      <div className="grid gap-6">
        {accepted ? (
          <Notice tone="ok" title={p("accepted")}>
            {p("acceptedBody", {
              name: q.acceptedByName ?? model.customer.name,
              date: formatDocDate(q.acceptedAt!, q.language),
            })}
          </Notice>
        ) : expired ? (
          <Notice tone="warning">
            {p("expired", { date: formatDocDate(q.validUntil!, q.language) })}
          </Notice>
        ) : q.status === "rejected" ? (
          <Notice tone="warning">{p("rejected")}</Notice>
        ) : null}
        <Card>
          <DocumentPreview model={model} />
          <Button asChild variant="ghost" size="sm" className="mt-6">
            <a href={`/q/${token}/pdf`} target="_blank" rel="noopener">
              {p("download")}
            </a>
          </Button>
        </Card>
        {q.status === "sent" && !expired ? (
          <Card>
            <CardTitle>{p("acceptTitle")}</CardTitle>
            <p className="mt-1">{p(model.totalInclCents ? "acceptBody" : "acceptBodyFree")}</p>
            <AcceptForm
              token={token}
              labels={{
                name: p("name"),
                confirm: p("confirm", { total: docMoney(model.totalInclCents) }),
                accept: p("accept"),
                accepting: p("accepting"),
                errors: {
                  name: t("errors.name"),
                  confirm: t("errors.confirm"),
                  busy: t("errors.busy"),
                  unexpected: t("errors.unexpected"),
                },
              }}
            />
          </Card>
        ) : null}
        {email ? <p>{p("questions", { email })}</p> : null}
      </div>
    </PublicFrame>
  );
}
