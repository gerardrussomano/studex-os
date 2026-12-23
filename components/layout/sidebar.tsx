"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { LogOut, Plus } from "lucide-react";
import { NotificationBell } from "./bell";
import { openQuickAdd } from "./quick-add";
import { NAV, isActive } from "@/lib/nav";
import { StudexLogo } from "@/components/brand/logo";
import { cn } from "@/lib/utils";
import { signOutAction } from "@/app/(app)/actions";

/** Desktop sidebar: navy-900 ground, white/on-dark text, line-dark hairlines. */
export function Sidebar({
  user,
  shortcutEnabled,
  unread,
}: {
  user: { name: string | null; email: string; initials: string };
  shortcutEnabled: boolean;
  unread: number;
}) {
  const pathname = usePathname();
  const t = useTranslations();
  return (
    <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col bg-navy-900 text-on-dark lg:flex">
      <div className="flex items-center justify-between py-6 pr-3 pl-6">
        <Link
          href="/"
          className="inline-flex rounded-sm focus-visible:outline-sky"
          aria-label="Studex OS"
        >
          <StudexLogo variant="white" placeholderLabel={t("common.placeholderLogo")} />
        </Link>
        <NotificationBell dark unread={unread} label={t("notifications.bell", { count: unread })} />
      </div>
      <div className="px-3 pb-3">
        <button
          type="button"
          onClick={openQuickAdd}
          aria-keyshortcuts={shortcutEnabled ? "N" : undefined}
          className="flex w-full items-center gap-3 rounded-md border border-line-dark px-3 py-2.5 text-[0.95rem] font-medium text-white transition-colors duration-200 ease-brand hover:bg-navy focus-visible:outline-sky"
        >
          <Plus className="size-[18px]" aria-hidden="true" />
          <span className="flex-1 text-left">{t("nav.quickAdd")}</span>
          {shortcutEnabled ? (
            <kbd
              aria-hidden="true"
              className="rounded-sm border border-line-dark px-1.5 font-sans text-[0.75rem] text-on-dark-muted"
            >
              N
            </kbd>
          ) : null}
        </button>
      </div>
      <nav aria-label={t("nav.primary")} className="flex-1 overflow-y-auto px-3">
        <ul className="grid gap-0.5">
          {NAV.map((item) => {
            const active = isActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <li key={item.key}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-3 rounded-md px-3 py-2.5 text-[0.95rem] font-medium text-on-dark no-underline transition-colors duration-200 ease-brand",
                    "hover:bg-navy hover:text-white focus-visible:outline-sky",
                    active && "bg-navy text-white",
                  )}
                >
                  <Icon className="size-[18px]" aria-hidden="true" />
                  {t(`nav.${item.key}`)}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="border-t border-line-dark px-3 py-4">
        <div className="flex items-center gap-3 px-3 py-2">
          <span
            aria-hidden="true"
            className="grid size-8 place-items-center rounded-full bg-navy text-[0.8rem] font-semibold text-white"
          >
            {user.initials}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[0.9rem] font-medium text-white">
              {user.name ?? user.email}
            </span>
            <span className="block truncate text-[0.78rem] text-on-dark-muted">{user.email}</span>
          </span>
        </div>
        <form action={signOutAction}>
          <button
            type="submit"
            className="mt-1 flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-[0.9rem] text-on-dark hover:bg-navy hover:text-white focus-visible:outline-sky"
          >
            <LogOut className="size-[18px]" aria-hidden="true" />
            {t("common.signOut")}
          </button>
        </form>
      </div>
    </aside>
  );
}
