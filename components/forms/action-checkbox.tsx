"use client";

import { useTranslations } from "next-intl";
import { useOptimistic, useTransition } from "react";
import { Checkbox } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import type { FormResult } from "@/lib/action";

/** A checkbox that saves on change. `on`/`off` are the inputs sent for each state. */
export function ActionCheckbox({
  action,
  checked,
  on,
  off,
  label,
  className,
}: {
  action: (input: unknown) => Promise<FormResult>;
  checked: boolean;
  on: unknown;
  off: unknown;
  label: string;
  className?: string;
}) {
  const t = useTranslations();
  const [current, setCurrent] = useOptimistic(checked);
  const [, start] = useTransition();
  return (
    <Checkbox
      aria-label={label}
      checked={current}
      className={className}
      onChange={(e) => {
        const next = e.target.checked;
        start(async () => {
          setCurrent(next);
          try {
            const res = await action(next ? on : off);
            if (!res.ok) toast.error(t("common.unexpected"));
          } catch {
            toast.error(t("common.unexpected"));
          }
        });
      }}
    />
  );
}
