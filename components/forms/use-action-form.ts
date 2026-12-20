"use client";

import { useTranslations } from "next-intl";
import { useTransition } from "react";
import type { FieldValues, Path, UseFormReturn } from "react-hook-form";
import { toast } from "@/components/ui/toaster";
import type { ActionResult } from "@/lib/company/schemas";

/**
 * Submits a react-hook-form through a server action. The action re-validates
 * with the same Zod schema; its field errors (i18n keys) are mapped back.
 */
export function useActionForm<T extends FieldValues>(
  form: UseFormReturn<T>,
  action: (values: T) => Promise<ActionResult>,
) {
  const t = useTranslations();
  const [pending, startTransition] = useTransition();
  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const res = await action(values);
      if (res.ok) {
        toast.success(t("common.saved"));
        form.reset(values);
        return;
      }
      for (const [name, key] of Object.entries(res.fieldErrors ?? {})) {
        form.setError(name as Path<T>, { type: "server", message: key });
      }
      toast.error(t(res.formError ?? "common.errorGeneric"));
    }),
  );
  /** Translate an error message key from Zod or the server. */
  const errorText = (key?: string) =>
    key ? (t.has(key) ? t(key) : t("common.invalidField")) : undefined;
  return { onSubmit, pending, errorText };
}
