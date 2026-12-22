"use client";

import { useTranslations } from "next-intl";
import { useOptimistic, useTransition } from "react";
import { Select } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import type { FormResult } from "@/lib/action";
import { cn } from "@/lib/utils";
import type { Option } from "./entity-form";

/** A select that saves on change (status, assignee), optimistically. */
export function ActionSelect({
  action,
  input,
  field,
  value,
  options,
  label,
  className,
}: {
  action: (input: unknown) => Promise<FormResult>;
  input: Record<string, unknown>;
  field: string;
  value: string;
  options: Option[];
  label: string;
  className?: string;
}) {
  const t = useTranslations();
  const [current, setCurrent] = useOptimistic(value);
  const [, startTransition] = useTransition();
  return (
    <Select
      aria-label={label}
      value={current}
      className={cn("py-2 text-[0.94rem]", className)}
      onChange={(e) => {
        const next = e.target.value;
        startTransition(async () => {
          setCurrent(next);
          try {
            const res = await action({ ...input, [field]: next });
            if (!res.ok) {
              const key = res.formError ?? Object.values(res.fieldErrors ?? {})[0];
              toast.error(key && t.has(key) ? t(key) : t("common.unexpected"));
            }
          } catch {
            toast.error(t("common.unexpected"));
          }
        });
      }}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </Select>
  );
}
