"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useId } from "react";
import { cn } from "@/lib/utils";

/**
 * Label + control + help + error. The label is always visible (placeholders
 * are hints, never the only label). Errors are full sentences in status-error.
 */
export function Field({
  label,
  optional,
  optionalLabel,
  help,
  error,
  className,
  children,
}: {
  label: ReactNode;
  optional?: boolean;
  optionalLabel?: string;
  help?: ReactNode;
  error?: string;
  className?: string;
  children: (props: {
    id: string;
    "aria-describedby"?: string;
    "aria-invalid"?: boolean;
  }) => ReactNode;
}) {
  const t = useTranslations("common");
  const id = useId();
  const helpId = help ? `${id}-help` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [helpId, errorId].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn("grid content-start gap-[7px]", className)}>
      <label htmlFor={id} className="type-label text-navy-ink">
        {label}
        {optional ? (
          <span className="ml-1 font-normal text-muted">({optionalLabel ?? t("optional")})</span>
        ) : null}
      </label>
      {children({ id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined })}
      {help ? (
        <p id={helpId} className="type-caption text-muted">
          {help}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="text-sm text-status-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
