"use client";

import { type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Chip spec: toggle filters only (never tags/badges). State lives in
 * aria-pressed; pressed = navy fill, white text. Unpressed = line-strong
 * border, navy-ink text. radius-pill.
 */
export function Chip({
  pressed,
  className,
  ...props
}: Omit<ComponentProps<"button">, "aria-pressed"> & { pressed: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={cn(
        "rounded-pill border border-line-strong bg-transparent px-3.5 py-2 text-[0.9rem] font-medium text-navy-ink",
        "transition-[background-color,color,border-color] duration-200 ease-brand hover:border-navy",
        "aria-pressed:border-navy aria-pressed:bg-navy aria-pressed:text-white",
        className,
      )}
      {...props}
    />
  );
}

export function FilterRow({
  label,
  count,
  children,
  className,
}: {
  label: string;
  count?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("flex flex-wrap items-center gap-2", className)}
    >
      <span aria-hidden="true" className="min-w-16 type-eyebrow text-text">
        {label}
      </span>
      {children}
      {count ? <span className="ml-1 text-[0.9rem] text-text">{count}</span> : null}
    </div>
  );
}
