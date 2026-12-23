import { type ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Cards, panels, dialogs and forms: white, 1px line border, radius-lg (10px). Flat. */
export function Card({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      className={cn("min-w-0 rounded-lg border border-line bg-white p-5 sm:p-7", className)}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: ComponentProps<"header">) {
  return (
    <header
      className={cn("mb-5 flex flex-wrap items-end justify-between gap-3", className)}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: ComponentProps<"h2">) {
  return <h2 className={cn("type-subtitle text-navy-ink", className)} {...props} />;
}
