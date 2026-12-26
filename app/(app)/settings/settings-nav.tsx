"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/settings/company", key: "company" },
  { href: "/settings/trade-names", key: "tradeNames" },
  { href: "/settings/terms", key: "terms" },
  { href: "/settings/tax", key: "tax" },
  { href: "/settings/categories", key: "categories" },
  { href: "/settings/emails", key: "emails" },
  { href: "/settings/calendar", key: "calendar" },
  { href: "/settings/assistants", key: "assistants" },
  { href: "/settings/data", key: "data" },
  { href: "/settings/profile", key: "profile" },
] as const;

export function SettingsNav() {
  const t = useTranslations("settings.nav");
  const pathname = usePathname();
  return (
    <nav aria-label={t("label")} className="relative -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex gap-6 border-b border-line">
        {ITEMS.map((i) => {
          const active = pathname === i.href || pathname.startsWith(`${i.href}/`);
          return (
            <li key={i.href}>
              <Link
                href={i.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px block border-b-2 py-3 text-[0.95rem] font-medium whitespace-nowrap no-underline transition-colors duration-200 ease-brand",
                  active
                    ? "border-navy text-navy-ink"
                    : "border-transparent text-text hover:text-navy-ink",
                )}
              >
                {t(i.key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
