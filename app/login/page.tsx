import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/status";
import { ArrowIcon } from "@/components/brand/arrow-icon";
import { authMethods, env } from "@/lib/env";
import { signInWithEmailAction, signInWithGoogleAction } from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("metaTitle") };
}

const ERRORS = [
  "AccessDenied",
  "Verification",
  "RateLimited",
  "InvalidEmail",
  "SessionExpired",
] as const;

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;
  const t = await getTranslations("auth");
  const methods = authMethods(env());
  const errorKey = error
    ? (ERRORS as readonly string[]).includes(error)
      ? error
      : "Default"
    : null;
  return (
    <>
      <h1 className="type-title text-navy-ink">{t("title")}</h1>
      <p className="mt-3 text-text">{t("subtitle")}</p>
      {errorKey ? (
        <Notice tone="error" className="mt-6">
          {t(`errors.${errorKey}`)}
        </Notice>
      ) : null}
      <div className="mt-8 rounded-lg border border-line bg-white p-6 sm:p-8">
        {!methods.google && !methods.magicLink ? (
          <p className="text-text">{t("noMethods")}</p>
        ) : null}
        {methods.google ? (
          <form action={signInWithGoogleAction}>
            <input type="hidden" name="next" value={next ?? "/"} />
            <Button type="submit" block>
              {t("google")} <ArrowIcon />
            </Button>
          </form>
        ) : null}
        {methods.google && methods.magicLink ? (
          <div className="my-6 flex items-center gap-4 text-sm text-muted" aria-hidden="true">
            <span className="h-px flex-1 bg-line" />
            {t("or")}
            <span className="h-px flex-1 bg-line" />
          </div>
        ) : null}
        {methods.magicLink ? (
          <form action={signInWithEmailAction} className="grid gap-4">
            <input type="hidden" name="next" value={next ?? "/"} />
            <div className="grid gap-[7px]">
              <label htmlFor="email" className="type-label text-navy-ink">
                {t("emailLabel")}
              </label>
              <Input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                placeholder={t("emailPlaceholder")}
              />
            </div>
            <Button type="submit" variant="ghost" block>
              {t("sendLink")}
            </Button>
          </form>
        ) : null}
      </div>
    </>
  );
}
