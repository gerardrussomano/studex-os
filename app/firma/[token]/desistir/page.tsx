import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PublicFrame } from "@/components/public/frame";
import { PublicMessage } from "@/components/public/message";
import { WithdrawForm } from "@/components/public/withdraw-form";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/status";
import { signedMoment } from "@/lib/agreements/labels";
import { publicLink } from "@/lib/agreements/public";
import { withdrawTexts } from "@/lib/agreements/withdraw-texts";
import { withdrawalOf } from "@/lib/agreements/withdrawal";
import { getTradeName } from "@/lib/company";
import { clientIp } from "@/lib/http-client-ip";
import { docTranslator, formatDocDate } from "@/lib/i18n/documents";
import { rateLimit } from "@/lib/rate-limit";

export const metadata: Metadata = { referrer: "no-referrer", robots: { index: false } };

export default async function WithdrawPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!(await rateLimit(`public:${await clientIp()}`, 60, 600)))
    return <PublicMessage message="errors.busy" />;
  const found = await publicLink(token);
  if (!found || found.state !== "ok" || !found.signer.signedAt) notFound();
  const { quote: q, signer } = found;
  const [tradeName, already] = await Promise.all([getTradeName(q.tradeNameId), withdrawalOf(q.id)]);
  const t = docTranslator(q.language);
  return (
    <PublicFrame brand={tradeName.brand} lang={q.language}>
      <h1 className="type-title text-navy-ink">{t("withdraw.title")}</h1>
      <p className="mt-2 mb-8">
        <Link href={`/firma/${token}`} className="underline underline-offset-4">
          {t("signPage.title", { number: q.number! })}
        </Link>
      </p>
      <Card>
        {already ? (
          <Notice tone="info" title={t("withdraw.done")}>
            {t("withdraw.receivedOn", { at: signedMoment(already.receivedAt, q.language) })}
          </Notice>
        ) : (
          <>
            <p className="mb-6 max-w-[44em]">{t("withdraw.intro")}</p>
            <WithdrawForm
              token={token}
              language={q.language}
              texts={withdrawTexts(q.language)}
              defaults={{ name: signer.name, email: signer.email, reference: q.number! }}
              lateDate={q.withdrawUntil ? formatDocDate(q.withdrawUntil, q.language) : undefined}
            />
          </>
        )}
      </Card>
    </PublicFrame>
  );
}
