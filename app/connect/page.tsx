import { StudexLogo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/status";
import { ASSISTANT_KINDS, destinationOf } from "@/lib/assistants/constants";
import { answerUrl, listAssistants, readAuthorizeRequest } from "@/lib/assistants/service";
import { requireUser } from "@/lib/auth/session";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { type Params, readParams } from "@/lib/ui/options";
import { ConnectForm } from "./connect-form";

export const generateMetadata = pageTitle("assistants.connect.metaTitle");

const USED = [
  "client_id",
  "redirect_uri",
  "response_type",
  "code_challenge",
  "code_challenge_method",
  "state",
  "resource",
];

/** Where an assistant's app sends a founder to ask for access (OAuth authorization endpoint). */
export default async function ConnectPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireUser();
  const p = await readParams(searchParams);
  const [{ t }, asked, existing] = await Promise.all([
    i18n(),
    readAuthorizeRequest(p),
    listAssistants(),
  ]);
  const to = asked && destinationOf(asked.request.redirectUri);
  // An address we know can only come in as that assistant.
  const fits = (kind: string) => !to?.known || kind === to.known;
  const candidates = existing.filter((a) => fits(a.kind));
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-[540px] content-start gap-6 px-4 py-10 sm:content-center">
      <StudexLogo variant="navy" placeholderLabel={t("common.placeholderLogo")} />
      {asked && to ? (
        <>
          <div>
            <h1 className="type-title text-navy-ink">{t("assistants.connect.title")}</h1>
            <p className="mt-3">{t("assistants.connect.body", { app: asked.client.name })}</p>
          </div>
          <div className="grid gap-5 rounded-lg border border-line bg-white p-6 sm:p-8">
            <div>
              <p className="type-label text-navy-ink">{t("assistants.connect.destination")}</p>
              <p className="font-mono mt-1 break-all text-navy-ink">{to.host}</p>
            </div>
            <Notice tone={to.known ? "info" : "warning"}>
              {to.known
                ? t("assistants.connect.known", { name: t(`assistants.kinds.${to.known}`) })
                : t(to.local ? "assistants.connect.local" : "assistants.connect.unknown")}
            </Notice>
            <ConnectForm
              params={Object.fromEntries(USED.flatMap((k) => (p[k] ? [[k, p[k]]] : [])))}
              who={[
                ...candidates.map((a) => ({
                  value: a.id,
                  label: `${a.name} · ${t(a.canWrite ? "assistants.readWrite" : "assistants.readOnly")}`,
                })),
                ...ASSISTANT_KINDS.filter(fits).map((k) => ({
                  value: k,
                  label: t("assistants.connect.newOne", { name: t(`assistants.kinds.${k}`) }),
                })),
              ]}
              defaults={{
                who: (to.known && candidates[0]?.id) || (to.known ?? "other"),
                name: asked.client.name === "?" ? "" : asked.client.name.slice(0, 40),
              }}
            />
            <Button asChild variant="quiet" size="sm">
              <a href={answerUrl(asked.request, { error: "access_denied" })}>
                {t("assistants.connect.deny")}
              </a>
            </Button>
          </div>
        </>
      ) : (
        <div>
          <h1 className="type-title text-navy-ink">{t("assistants.connect.invalidTitle")}</h1>
          <p className="mt-3">{t("assistants.connect.invalid")}</p>
        </div>
      )}
    </main>
  );
}
