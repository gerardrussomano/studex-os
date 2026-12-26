import type { Metadata } from "next";
import { headers } from "next/headers";
import { PublicFrame } from "@/components/public/frame";
import { WithdrawForm } from "@/components/public/withdraw-form";
import { Card } from "@/components/ui/card";
import { withdrawTexts } from "@/lib/agreements/withdraw-texts";
import { docTranslator, documentLanguages } from "@/lib/i18n/documents";
import { type Params, readParams } from "@/lib/ui/options";

export const metadata: Metadata = {
  title: { absolute: "Studex: desistir de un contrato" },
  referrer: "no-referrer",
};

/** For the website to link to: withdrawing without the email, a link or an account. */
export default async function PublicWithdrawPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const wanted = [
    (await readParams(searchParams)).lang ?? "",
    ...((await headers()).get("accept-language") ?? "").split(","),
  ].map((x) => x.trim().slice(0, 2).toLowerCase());
  const lang = wanted.flatMap((w) => documentLanguages.filter((l) => l === w))[0] ?? "es";
  const t = docTranslator(lang);
  return (
    <PublicFrame brand="studex" lang={lang}>
      <h1 className="type-title text-navy-ink">{t("withdraw.title")}</h1>
      <p className="mt-3 mb-8 max-w-[44em]">{t("withdraw.publicIntro")}</p>
      <Card>
        <WithdrawForm
          language={lang}
          texts={withdrawTexts(lang)}
          defaults={{ name: "", email: "", reference: "" }}
        />
      </Card>
    </PublicFrame>
  );
}
