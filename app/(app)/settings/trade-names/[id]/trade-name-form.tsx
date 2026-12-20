"use client";

import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { tradeNameSchema, type TradeNameValues } from "@/lib/company/schemas";
import { formatDocumentNumber } from "@/lib/invoices/format-number";
import { PREFIX_RE } from "@/lib/invoices/prefix";
import { useActionForm } from "@/components/forms/use-action-form";
import { updateTradeNameAction } from "../../actions";

type FormValues = TradeNameValues;
const LANGS = ["es", "ca", "en", "nl"] as const;

export function TradeNameForm({
  id,
  year,
  numberLocked,
  defaults,
}: {
  id: string;
  year: number;
  numberLocked: boolean;
  defaults: FormValues;
}) {
  const t = useTranslations("settings.tradeNames");
  const tc = useTranslations("common");
  const tl = useTranslations("languages");
  const form = useForm<FormValues>({
    resolver: zodResolver(tradeNameSchema) as never,
    defaultValues: defaults,
    mode: "onBlur",
  });
  const { onSubmit, pending, errorText } = useActionForm(form, (v) => updateTradeNameAction(id, v));
  const e = form.formState.errors;
  const err = (k: keyof FormValues) => errorText(e[k]?.message as string | undefined);
  const [prefix, next] = useWatch({
    control: form.control,
    name: ["invoicePrefix", "nextInvoiceNumber"],
  });
  const preview =
    PREFIX_RE.test(String(prefix ?? "").toUpperCase()) && Number(next) >= 1
      ? formatDocumentNumber(String(prefix).toUpperCase(), year, Number(next))
      : null;

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-6">
      <Card>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t("name")} error={err("name")}>
            {(p) => <Input {...p} {...form.register("name")} />}
          </Field>
          <Field label={t("brand")} error={err("brand")}>
            {(p) => (
              <Select {...p} {...form.register("brand")}>
                <option value="studex">{t("brandStudex")}</option>
                <option value="faro">{t("brandFaro")}</option>
              </Select>
            )}
          </Field>
          <label className="flex items-center gap-3 text-[0.95rem] text-text sm:col-span-2">
            <Checkbox {...form.register("active")} />
            {t("active")}
          </label>
          <p className="text-sm text-muted sm:col-span-2">{t("logoHelp")}</p>
        </div>
      </Card>

      <Card>
        <div className="grid gap-5 sm:grid-cols-3">
          <Field
            label={t("invoicePrefix")}
            help={t("invoicePrefixHelp", { example: "STX" })}
            error={err("invoicePrefix")}
          >
            {(p) => (
              <Input
                {...p}
                {...form.register("invoicePrefix")}
                className="num uppercase"
                autoCapitalize="characters"
              />
            )}
          </Field>
          <Field label={t("creditNotePrefix")} error={err("creditNotePrefix")}>
            {(p) => (
              <Input
                {...p}
                {...form.register("creditNotePrefix")}
                className="num uppercase"
                autoCapitalize="characters"
              />
            )}
          </Field>
          <Field label={t("quotePrefix")} error={err("quotePrefix")}>
            {(p) => (
              <Input
                {...p}
                {...form.register("quotePrefix")}
                className="num uppercase"
                autoCapitalize="characters"
              />
            )}
          </Field>
          <Field
            label={t("nextNumber", { year })}
            help={numberLocked ? t("nextNumberLocked") : t("nextNumberHelp")}
            error={err("nextInvoiceNumber")}
            className="sm:col-span-3"
          >
            {(p) => (
              <Input
                {...p}
                {...form.register("nextInvoiceNumber", { valueAsNumber: true })}
                type="number"
                min={1}
                inputMode="numeric"
                disabled={numberLocked}
                className="num max-w-40"
              />
            )}
          </Field>
          {preview ? (
            <p className="num text-[0.95rem] text-text sm:col-span-3" aria-live="polite">
              {t("preview", { number: preview })}
            </p>
          ) : null}
        </div>
      </Card>

      <Card>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label={t("senderName")}
            error={err("senderName")}
            optional
            optionalLabel={tc("optional")}
          >
            {(p) => <Input {...p} {...form.register("senderName")} />}
          </Field>
          <Field
            label={t("senderEmail")}
            error={err("senderEmail")}
            optional
            optionalLabel={tc("optional")}
          >
            {(p) => <Input {...p} {...form.register("senderEmail")} type="email" />}
          </Field>
          <Field
            label={t("replyToEmail")}
            error={err("replyToEmail")}
            optional
            optionalLabel={tc("optional")}
          >
            {(p) => <Input {...p} {...form.register("replyToEmail")} type="email" />}
          </Field>
          <Field
            label={t("website")}
            error={err("website")}
            optional
            optionalLabel={tc("optional")}
          >
            {(p) => (
              <Input {...p} {...form.register("website")} type="url" placeholder="https://" />
            )}
          </Field>
          <Field label={t("defaultLanguage")} error={err("defaultLanguage")}>
            {(p) => (
              <Select {...p} {...form.register("defaultLanguage")}>
                {LANGS.map((l) => (
                  <option key={l} value={l}>
                    {tl(l)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t("paymentTermsDays")} error={err("paymentTermsDays")}>
            {(p) => (
              <Input
                {...p}
                {...form.register("paymentTermsDays", { valueAsNumber: true })}
                type="number"
                min={0}
                max={120}
                inputMode="numeric"
                className="num max-w-32"
              />
            )}
          </Field>
        </div>
      </Card>

      <Card>
        <h3 className="type-heading-sans text-navy-ink">{t("footer")}</h3>
        <p className="mt-1 mb-4 text-sm text-muted">{t("footerHelp")}</p>
        <div className="grid gap-5 sm:grid-cols-2">
          {LANGS.map((l) => (
            <Field key={l} label={tl(l)} optional optionalLabel={tc("optional")}>
              {(p) => (
                <Textarea
                  {...p}
                  {...form.register(`footer.${l}`)}
                  lang={l}
                  rows={3}
                  className="min-h-20"
                />
              )}
            </Field>
          ))}
        </div>
      </Card>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button asChild variant="ghost">
          <Link href="/settings/trade-names">{tc("back")}</Link>
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? tc("saving") : tc("save")}
        </Button>
      </div>
    </form>
  );
}
