"use client";

import { useHydrated } from "@/components/forms/use-hydrated";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Checkbox, Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { profileSchema, type ProfileInput } from "@/lib/company/schemas";
import { useActionForm } from "@/components/forms/use-action-form";
import { updateProfileAction } from "../actions";

export function ProfileForm({ defaults, email }: { defaults: ProfileInput; email: string }) {
  const t = useTranslations("settings.profile");
  const hydrated = useHydrated();
  const tc = useTranslations("common");
  const tl = useTranslations("languages");
  const router = useRouter();
  const form = useForm<ProfileInput>({
    resolver: zodResolver(profileSchema),
    defaultValues: defaults,
    mode: "onBlur",
  });
  const { onSubmit, pending, errorText } = useActionForm(form, async (v) => {
    const r = await updateProfileAction(v);
    if (r.ok) router.refresh();
    return r;
  });
  const e = form.formState.errors;
  return (
    <form onSubmit={onSubmit} inert={!hydrated} noValidate className="grid gap-6">
      <Card>
        <p className="mb-5 text-[0.95rem] text-muted">{email}</p>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t("name")} error={errorText(e.name?.message)}>
            {(p) => <Input {...p} {...form.register("name")} autoComplete="name" />}
          </Field>
          <Field label={t("initials")} error={errorText(e.initials?.message)}>
            {(p) => (
              <Input
                {...p}
                {...form.register("initials")}
                maxLength={3}
                className="max-w-24 uppercase"
              />
            )}
          </Field>
          <Field label={t("locale")} help={t("localeHelp")} error={errorText(e.locale?.message)}>
            {(p) => (
              <Select {...p} {...form.register("locale")}>
                {(["es", "ca", "en"] as const).map((l) => (
                  <option key={l} value={l} lang={l}>
                    {tl(l)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <label className="flex items-start gap-3 text-[0.95rem] text-text sm:col-span-2">
            <Checkbox {...form.register("keyboardShortcuts")} className="mt-0.5" />
            <span>
              {t("shortcuts")}
              <span className="block text-sm text-muted">{t("shortcutsHelp")}</span>
            </span>
          </label>
        </div>
      </Card>
      <div className="flex justify-end">
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? tc("saving") : tc("save")}
        </Button>
      </div>
    </form>
  );
}
