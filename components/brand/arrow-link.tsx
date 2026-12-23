import Link from "next/link";
import { type ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { ArrowIcon } from "./arrow-icon";

/** "Ver todo" link-arrow: navy-ink label, underline draws from the left, sky-ink arrow nudges up-right. */
export function ArrowLink({ className, children, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link
      className={cn(
        "group/al inline-flex items-center gap-2 pb-1 font-semibold text-navy-ink no-underline",
        "bg-[linear-gradient(var(--navy),var(--navy)),linear-gradient(var(--line-strong),var(--line-strong))] bg-[length:0_1px,100%_1px] bg-[position:0_100%,0_100%] bg-no-repeat",
        "transition-[background-size] duration-500 ease-brand hover:bg-[length:100%_1px,100%_1px]",
        className,
      )}
      {...props}
    >
      {children}
      <ArrowIcon className="text-sky-ink transition-transform duration-250 ease-brand group-hover/al:translate-x-[2px] group-hover/al:-translate-y-[2px]" />
    </Link>
  );
}
