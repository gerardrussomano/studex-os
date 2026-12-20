import { type ReactNode } from "react";
import { cn } from "@/lib/utils";

export type StatusTone = "ok" | "info" | "warning" | "overdue" | "error" | "neutral";

const TONE: Record<StatusTone, { text: string; dot: string }> = {
  ok: { text: "text-status-ok", dot: "bg-status-ok" },
  info: { text: "text-status-info", dot: "bg-status-info" },
  warning: { text: "text-status-warning", dot: "bg-status-warning" },
  overdue: { text: "text-status-overdue", dot: "bg-status-overdue" },
  error: { text: "text-status-error", dot: "bg-status-error" },
  neutral: { text: "text-muted", dot: "bg-line-strong" },
};

/**
 * Status label: a dot plus a text label, both in the status colour.
 * Status is never colour alone, so `label` is required.
 */
export function StatusBadge({
  tone,
  label,
  className,
}: {
  tone: StatusTone;
  label: string;
  className?: string;
}) {
  const t = TONE[tone];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 text-sm font-medium whitespace-nowrap",
        t.text,
        className,
      )}
    >
      <span aria-hidden="true" className={cn("size-[7px] rounded-full", t.dot)} />
      {label}
    </span>
  );
}

/** Inline notice: tint ground + status text, full sentence. */
export function Notice({
  tone,
  title,
  children,
  className,
}: {
  tone: Exclude<StatusTone, "neutral">;
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  const ground: Record<string, string> = {
    ok: "bg-status-ok-50 text-status-ok",
    info: "bg-sky-50 text-status-info",
    warning: "bg-status-warning-50 text-status-warning",
    overdue: "bg-status-overdue-50 text-status-overdue",
    error: "bg-status-error-50 text-status-error",
  };
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn("rounded-md px-4 py-3 text-[0.95rem]", ground[tone], className)}
    >
      {title ? <p className="font-semibold">{title}</p> : null}
      <div>{children}</div>
    </div>
  );
}
