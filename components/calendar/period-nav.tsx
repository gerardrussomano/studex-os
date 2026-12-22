import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";

const btn =
  "grid size-10 place-items-center rounded-md border border-line-strong text-navy-ink transition-colors hover:border-navy";
/** "‹ marzo de 2027 ›  Hoy" */
export function PeriodNav({
  title,
  prev,
  next,
  today,
  labels,
}: {
  title: string;
  prev: string;
  next: string;
  today?: string;
  labels: { prev: string; next: string; today: string };
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Link href={prev} aria-label={labels.prev} className={btn} scroll={false}>
        <ChevronLeft className="size-5" aria-hidden="true" />
      </Link>
      <Link href={next} aria-label={labels.next} className={btn} scroll={false}>
        <ChevronRight className="size-5" aria-hidden="true" />
      </Link>
      <h2 className="type-subtitle text-navy-ink first-letter:uppercase" aria-live="polite">
        {title}
      </h2>
      {today ? (
        <Link
          href={today}
          className="ml-1 text-[0.95rem] font-medium text-navy-ink underline underline-offset-4"
          scroll={false}
        >
          {labels.today}
        </Link>
      ) : null}
    </div>
  );
}
