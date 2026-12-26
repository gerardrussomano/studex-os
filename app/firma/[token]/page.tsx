import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ContractView } from "@/components/agreements/contract-view";
import { SignForm } from "@/components/public/sign-form";
import { Viewed } from "@/components/public/viewed";
import { PublicFrame } from "@/components/public/frame";
import { PublicMessage } from "@/components/public/message";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/status";
import { signedMoment, statementTexts } from "@/lib/agreements/labels";
import { signersOf } from "@/lib/agreements/model";
import { holdUntil } from "@/lib/agreements/period";
import { publicLink } from "@/lib/agreements/public";
import { isOpen } from "@/lib/agreements/service";
import { canWithdraw, withdrawalOf } from "@/lib/agreements/withdrawal";
import { getTradeName } from "@/lib/company";
import { db } from "@/lib/db";
import { todayInAmsterdam } from "@/lib/format";
import { clientIp } from "@/lib/http-client-ip";
import { docTranslator, formatDocDate } from "@/lib/i18n/documents";
import { docMoney } from "@/lib/invoices/show";
import { rateLimit } from "@/lib/rate-limit";

type Props = { params: Promise<{ token: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await publicLink((await params).token);
  return {
    title: {
      absolute: found
        ? docTranslator(found.quote.language)("signPage.title", { number: found.quote.number! })
        : "404",
    },
    referrer: "no-referrer",
    robots: { index: false, follow: false },
  };
}

export default async function SignPage({ params }: Props) {
  const { token } = await params;
  if (!(await rateLimit(`public:${await clientIp()}`, 60, 600)))
    return <PublicMessage message="errors.busy" />;
  const found = await publicLink(token);
  if (!found || !found.quote.contractSnapshot || found.signer.role === "studex") notFound();
  const { quote: q, signer, state } = found;
  const role = found.signer.role;
  const lang = q.language;
  const t = docTranslator(lang);
  const p = (k: string, v?: Record<string, string>) => t(`signPage.${k}`, v);
  const day = (d: string) => formatDocDate(d, lang);
  const [tradeName, signers, withdrawal] = await Promise.all([
    getTradeName(q.tradeNameId),
    signersOf(db, q.id),
    withdrawalOf(q.id),
  ]);
  const contract = q.contractSnapshot!;
  const email = contract.seller.email;
  const frame = (children: React.ReactNode) => (
    <PublicFrame brand={tradeName.brand} lang={lang}>
      <h1 className="type-title text-navy-ink">{p("title", { number: q.number! })}</h1>
      <p className="mt-2 mb-8">{p("from", { name: tradeName.name })}</p>
      <div className="grid gap-6">
        {children}
        {email ? <p>{t("quotePage.questions", { email })}</p> : null}
      </div>
    </PublicFrame>
  );
  if (state !== "ok") return frame(<Notice tone="warning">{p(state)}</Notice>);

  const today = todayInAmsterdam();
  const toSign = isOpen(q.status) && !signer.signedAt;
  if (["rejected", "expired"].includes(q.status) || (toSign && q.validUntil! < today))
    return frame(<Notice tone="warning">{p("closed")}</Notice>);
  const missing = signers.filter((s) => !s.signedAt).map((s) => s.name);
  const mayWithdraw = Boolean(signer.signedAt) && canWithdraw(q, today) && !withdrawal;
  const hold = holdUntil(q, today);
  return frame(
    <>
      {withdrawal && q.status === "withdrawn" ? (
        <Notice tone="info" title={p("withdrawn")}>
          {p("withdrawnBody", { at: signedMoment(withdrawal.receivedAt, lang) })}
        </Notice>
      ) : q.status === "accepted" ? (
        <Notice tone="ok" title={p("complete")}>
          {p("completeBody", { date: day(q.concludedOn!) })}{" "}
          {p(mayWithdraw ? "until" : "periodOver", { date: day(q.withdrawUntil!) })}
          {hold ? ` ${p("hold", { date: day(hold) })}` : null}
        </Notice>
      ) : signer.signedAt ? (
        <Notice tone="ok" title={p("signed")}>
          {missing.length ? p("waiting", { names: missing.join(", ") }) : p("waitingUs")}
        </Notice>
      ) : null}
      {toSign ? (
        <div className="max-w-[44em]">
          <p>{p("hello", { name: signer.name.split(" ")[0] })}</p>
          <p className="mt-2">{p("intro", { date: day(q.validUntil!) })}</p>
          <Viewed token={token} />
        </div>
      ) : null}
      <Card>
        <CardTitle className="mb-4">{p("summary")}</CardTitle>
        <p className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-y border-line py-3">
          <span>{p("total")}</span>
          <span className="num text-xl font-semibold text-navy-ink">
            {docMoney(contract.totalInclCents)}
          </span>
        </p>
        <Button asChild variant="ghost" size="sm" className="mt-5">
          <a href={`/firma/${token}/pdf`} target="_blank" rel="noopener">
            {p(q.signedFileId ? "downloadSigned" : "download")}
          </a>
        </Button>
      </Card>
      {mayWithdraw ? (
        <Card>
          <CardTitle>{t("withdraw.title")}</CardTitle>
          <p className="mt-2 mb-5 max-w-[44em]">{t("withdraw.intro")}</p>
          <Button asChild variant="ghost">
            <Link href={`/firma/${token}/desistir`} prefetch={false}>
              {t("withdraw.button")}
            </Link>
          </Button>
        </Card>
      ) : null}
      <Card>
        <h2 className="sr-only">{p("document")}</h2>
        <ContractView contract={contract} lang={lang} />
      </Card>
      {toSign ? (
        <Card>
          <CardTitle>{p("signTitle")}</CardTitle>
          <SignForm
            token={token}
            documentSha256={q.documentSha256!}
            boxes={statementTexts(role, lang)}
            total={`${p("total")}: ${docMoney(contract.totalInclCents)}`}
            labels={{
              ...Object.fromEntries(
                [
                  "boxesHelp",
                  "optional",
                  "required",
                  "name",
                  "nameHelp",
                  "draw",
                  "drawHelp",
                  "clear",
                  "submit",
                  "sending",
                ].map((k) => [k, p(k)]),
              ),
              errors: {
                ...Object.fromEntries(
                  ["name", "signature", "boxes", "changed", "closed"].map((k) => [
                    k,
                    p(`errors.${k}`),
                  ]),
                ),
                busy: t("errors.busy"),
                unexpected: t("errors.unexpected"),
              },
            }}
          />
          {email ? <p className="mt-6 text-sm">{p("paper", { email })}</p> : null}
        </Card>
      ) : null}
    </>,
  );
}
