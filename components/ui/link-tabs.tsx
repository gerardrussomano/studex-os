"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/** Underlined section navigation made of links (each tab has its own URL). */
export function LinkTabs({
  label,
  items,
  current,
  hrefPrefix = "",
}: {
  label: string;
  items: { href: string; label: string; exact?: boolean }[];
  /** Overrides the path match (for tabs kept in ?tab=). */
  current?: string;
  /** Put before each href, so `current` can be compared with a short value ("?tab=" tabs). */
  hrefPrefix?: string;
}) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="relative -mx-4 mb-8 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-6 border-b border-line">
        {items.map((i) => {
          const active =
            current !== undefined
              ? current === i.href
              : pathname === i.href || (!i.exact && pathname.startsWith(`${i.href}/`));
          return (
            <li key={i.href}>
              <Link
                href={`${hrefPrefix}${i.href}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px block border-b-2 py-3 text-[0.95rem] font-medium whitespace-nowrap no-underline transition-colors duration-200 ease-brand",
                  active
                    ? "border-navy text-navy-ink"
                    : "border-transparent text-text hover:text-navy-ink",
                )}
              >
                {i.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
