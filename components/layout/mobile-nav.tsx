"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Ellipsis, LogOut } from "lucide-react";
import { useState } from "react";
import { MOBILE_PRIMARY, NAV, isActive } from "@/lib/nav";
import { Dialog, DialogTrigger, SheetContent } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { signOutAction } from "@/app/(app)/actions";

/** Phone bottom navigation: navy-900 bar, four primary destinations + "Más" sheet. */
export function MobileNav() {
  const pathname = usePathname();
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const primary = NAV.filter((n) => MOBILE_PRIMARY.includes(n.key));
  const rest = NAV.filter((n) => !MOBILE_PRIMARY.includes(n.key));
  const restActive = rest.some((n) => isActive(pathname, n.href));

  const itemCls = (active: boolean) =>
    cn(
      "flex min-h-14 flex-1 flex-col items-center justify-center gap-1 px-1 text-[0.72rem] font-medium no-underline",
      "focus-visible:outline-sky",
      active ? "text-white" : "text-on-dark-muted",
    );

  return (
    <nav
      aria-label={t("nav.primary")}
      className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line-dark bg-navy-900 lg:hidden"
    >
      <ul className="mx-auto flex max-w-xl">
        {primary.map((item) => {
          const active = isActive(pathname, item.href);
          const Icon = item.icon;
          return (
            <li key={item.key} className="flex flex-1">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={itemCls(active)}
              >
                <Icon className="size-[22px]" aria-hidden="true" />
                <span className="max-w-full truncate">{t(`nav.${item.key}`)}</span>
                <span
                  aria-hidden="true"
                  className={cn("h-0.5 w-5 rounded-full", active ? "bg-sky" : "bg-transparent")}
                />
              </Link>
            </li>
          );
        })}
        <li className="flex flex-1">
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger className={itemCls(restActive)}>
              <Ellipsis className="size-[22px]" aria-hidden="true" />
              <span>{t("common.more")}</span>
              <span
                aria-hidden="true"
                className={cn("h-0.5 w-5 rounded-full", restActive ? "bg-sky" : "bg-transparent")}
              />
            </DialogTrigger>
            <SheetContent
              title={t("common.menu")}
              closeLabel={t("common.close")}
              aria-describedby={undefined}
            >
              <ul className="grid gap-0.5">
                {rest.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(pathname, item.href);
                  return (
                    <li key={item.key}>
                      <Link
                        href={item.href}
                        onClick={() => setOpen(false)}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex min-h-12 items-center gap-3 rounded-md px-3 text-base text-on-dark no-underline focus-visible:outline-sky",
                          active && "bg-navy text-white",
                        )}
                      >
                        <Icon className="size-5" aria-hidden="true" />
                        {t(`nav.${item.key}`)}
                      </Link>
                    </li>
                  );
                })}
              </ul>
              <form action={signOutAction} className="mt-3 border-t border-line-dark pt-3">
                <button
                  type="submit"
                  className="flex min-h-12 w-full items-center gap-3 rounded-md px-3 text-base text-on-dark focus-visible:outline-sky"
                >
                  <LogOut className="size-5" aria-hidden="true" />
                  {t("common.signOut")}
                </button>
              </form>
            </SheetContent>
          </Dialog>
        </li>
      </ul>
    </nav>
  );
}
