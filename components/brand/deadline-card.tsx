import { type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * DeadlineCard spec: white card, the ONE element per screen with shadow-card.
 * Label sky-ink uppercase with a sky dot in a sky-50 halo; date serif navy-ink;
 * count muted with a tabular <strong>.
 */
export function DeadlineCard({
  label,
  date,
  text,
  count,
  href,
  className,
}: {
  label: string;
  date: string;
  text: ReactNode;
  count: ReactNode;
  href?: string;
  className?: string;
}) {
  const body = (
    <>
      <p className="flex items-center gap-2 text-[0.74rem] font-semibold tracking-[0.12em] text-sky-ink uppercase">
        <span
          aria-hidden="true"
          className="size-[7px] rounded-full bg-sky shadow-[0_0_0_4px_var(--sky-50)]"
        />
        {label}
      </p>
      <p className="mt-2.5 font-serif text-[1.55rem] leading-[1.15] text-navy-ink">{date}</p>
      <p className="mt-1.5 text-[0.9rem] leading-[1.45] text-text">{text}</p>
      <p className="[&_strong]:num mt-3.5 border-t border-line pt-3 text-[0.86rem] text-muted [&_strong]:font-semibold [&_strong]:text-navy-ink">
        {count}
      </p>
    </>
  );
  const cls = cn(
    "block w-full max-w-[340px] rounded-lg bg-white px-[22px] pt-5 pb-[18px] shadow-card",
    className,
  );
  return href ? (
    <a href={href} className={cn(cls, "no-underline")}>
      {body}
    </a>
  ) : (
    <div className={cls}>{body}</div>
  );
}
