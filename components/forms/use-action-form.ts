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
export function useActionForm<TInput extends FieldValues, TOutput extends FieldValues = TInput>(
  form: UseFormReturn<TInput, unknown, TOutput>,
  action: (values: TOutput) => Promise<ActionResult>,
) {
  const t = useTranslations();
  const [pending, startTransition] = useTransition();
  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const res = await action(values);
      if (res.ok) {
        toast.success(t("common.saved"));
        // Keep what the user typed (the form's input shape) as the new baseline.
        form.reset(form.getValues());
        return;
      }
      for (const [name, key] of Object.entries(res.fieldErrors ?? {})) {
        form.setError(name as Path<TInput>, { type: "server", message: key });
      }
      toast.error(t(res.formError ?? "common.errorGeneric"));
    }),
  );
  /** Translate an error message key from Zod or the server. */
  const errorText = (key?: string) =>
    key ? (t.has(key) ? t(key) : t("common.invalidField")) : undefined;
  return { onSubmit, pending, errorText };
}
