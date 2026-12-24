import Link from "next/link";
import { ArrowIcon } from "@/components/brand/arrow-icon";
import { Button } from "@/components/ui/button";
import { i18n } from "@/lib/i18n/server";
import { SEND_PAGES } from "@/lib/send/pages";

/** The four things to send, on a customer's page: already filled in with them. */
export async function SendActions({ customer }: { customer: string }) {
  const { t } = await i18n();
  return (
    <nav aria-label={t("send.to")} className="mb-8 flex flex-wrap items-center gap-2">
      <span aria-hidden="true" className="min-w-16 type-eyebrow text-text">
        {t("nav.send")}
      </span>
      {SEND_PAGES.map(({ key, href, icon: Icon }) => (
        <Button key={key} asChild variant="ghost" size="sm">
          <Link href={`${href}?customer=${customer}`}>
            <Icon className="size-4" aria-hidden="true" />
            {t(`send.kinds.${key}`)}
          </Link>
        </Button>
      ))}
    </nav>
  );
}

/** The same four, on the Send page. */
export async function SendMenu() {
  const { t } = await i18n();
  return (
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {SEND_PAGES.map(({ key, href, icon: Icon }) => (
        <li key={key}>
          <Link
            href={href}
            className="flex h-full flex-col rounded-lg border border-line bg-white p-5 no-underline transition-colors duration-200 ease-brand hover:border-navy"
          >
            <span className="flex items-center justify-between text-sky-ink">
              <Icon className="size-6" aria-hidden="true" />
              <ArrowIcon />
            </span>
            <span className="mt-6 type-subtitle text-navy-ink">{t(`send.kinds.${key}`)}</span>
            <span className="mt-1 text-[0.95rem] text-text">{t(`send.about.${key}`)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
