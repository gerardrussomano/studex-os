import { type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Big KPI figure in the serif `stat` style, lining tabular numerals, with an eyebrow label. */
export function StatNumber({
  label,
  value,
  hint,
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <p className="type-eyebrow text-muted">{label}</p>
      <p className="num mt-2 type-stat text-navy-ink">{value}</p>
      {hint ? <p className="mt-1 text-[0.92rem] text-muted">{hint}</p> : null}
    </div>
  );
}
