import { type ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Eyebrow: 12.48px / 600 / 0.14em, UPPERCASE via CSS. sky-ink by default (muted for index labels). */
export function Eyebrow({
  className,
  tone = "accent",
  ...props
}: ComponentProps<"p"> & { tone?: "accent" | "muted" | "on-dark" }) {
  const color =
    tone === "accent" ? "text-sky-ink" : tone === "muted" ? "text-muted" : "text-on-dark-muted";
  return <p className={cn("type-eyebrow", color, className)} {...props} />;
}
