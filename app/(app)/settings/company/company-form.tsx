"use client";

import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { companySchema, type CompanyInput, type CompanyValues } from "@/lib/company/schemas";
import { useActionForm } from "@/components/forms/use-action-form";
import { updateCompanyAction } from "../actions";

type FormValues = { [K in keyof CompanyInput]: string };

export function CompanyForm({
  defaults,
  team,
}: {
  defaults: FormValues;
  team: { id: string; label: string }[];
}) {
  const t = useTranslations("settings");
  const tc = useTranslations("common");
  const form = useForm<FormValues, unknown, CompanyValues>({
    resolver: zodResolver(companySchema) as never,
    defaultValues: defaults,
    mode: "onBlur",
  });
  const { onSubmit, pending, errorText } = useActionForm(form as never, (v) =>
    updateCompanyAction(v),
  );
  const legalForm = useWatch({ control: form.control, name: "legalForm" });
  const e = form.formState.errors;
  const reg = (name: keyof FormValues) => form.register(name);
  const err = (name: keyof FormValues) => errorText(e[name]?.message as string | undefined);

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-6">
      <Card>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t("company.legalName")} error={err("legalName")} className="sm:col-span-2">
            {(p) => <Input {...p} {...reg("legalName")} autoComplete="organization" />}
          </Field>
          <Field
            label={t("company.legalForm")}
            help={t("company.legalFormHelp")}
            error={err("legalForm")}
          >
            {(p) => (
              <Select {...p} {...reg("legalForm")}>
                <option value="eenmanszaak">{t("legalForms.eenmanszaak")}</option>
                <option value="vof">{t("legalForms.vof")}</option>
              </Select>
            )}
          </Field>
          {legalForm === "eenmanszaak" ? (
            <Field
              label={t("company.soleProprietor")}
              help={t("company.soleProprietorHelp")}
              error={err("soleProprietorUserId")}
            >
              {(p) => (
                <Select {...p} {...reg("soleProprietorUserId")}>
                  <option value="">—</option>
                  {team.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          ) : (
            <div />
          )}
          <Field
            label={t("company.kvkNumber")}
            help={t("company.kvkHelp")}
            error={err("kvkNumber")}
            optional
            optionalLabel={tc("optional")}
          >
            {(p) => <Input {...p} {...reg("kvkNumber")} inputMode="numeric" className="num" />}
          </Field>
          <Field
            label={t("company.vatNumber")}
            help={t("company.vatHelp")}
            error={err("vatNumber")}
            optional
            optionalLabel={tc("optional")}
          >
            {(p) => (
              <Input
                {...p}
                {...reg("vatNumber")}
                className="num uppercase"
                autoCapitalize="characters"
              />
            )}
          </Field>
          <Field
            label={t("company.startDate")}
            help={t("company.startDateHelp")}
            error={err("startDate")}
            optional
            optionalLabel={tc("optional")}
          >
            {(p) => <Input {...p} {...reg("startDate")} type="date" />}
          </Field>
        </div>
      </Card>

      <Card>
        <h3 className="mb-4 type-heading-sans text-navy-ink">{t("company.address")}</h3>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label={t("company.addressLine1")}
            error={err("addressLine1")}
            className="sm:col-span-2"
          >
            {(p) => <Input {...p} {...reg("addressLine1")} autoComplete="address-line1" />}
          </Field>
          <Field
            label={t("company.addressLine2")}
            error={err("addressLine2")}
            optional
            optionalLabel={tc("optional")}
            className="sm:col-span-2"
          >
            {(p) => <Input {...p} {...reg("addressLine2")} autoComplete="address-line2" />}
          </Field>
          <Field label={t("company.postalCode")} error={err("postalCode")}>
            {(p) => <Input {...p} {...reg("postalCode")} autoComplete="postal-code" />}
          </Field>
          <Field label={t("company.city")} error={err("city")}>
            {(p) => <Input {...p} {...reg("city")} autoComplete="address-level2" />}
          </Field>
          <Field label={t("company.country")} error={err("country")}>
            {(p) => (
              <Input
                {...p}
                {...reg("country")}
                maxLength={2}
                className="uppercase"
                autoComplete="country"
              />
            )}
          </Field>
        </div>
      </Card>

      <Card>
        <h3 className="mb-4 type-heading-sans text-navy-ink">{t("company.bank")}</h3>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t("company.iban")} error={err("iban")}>
            {(p) => (
              <Input
                {...p}
                {...reg("iban")}
                className="num uppercase"
                autoCapitalize="characters"
              />
            )}
          </Field>
          <Field
            label={t("company.bic")}
            error={err("bic")}
            optional
            optionalLabel={tc("optional")}
          >
            {(p) => (
              <Input {...p} {...reg("bic")} className="uppercase" autoCapitalize="characters" />
            )}
          </Field>
        </div>
      </Card>

      <Card>
        <h3 className="mb-4 type-heading-sans text-navy-ink">{t("company.contact")}</h3>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label={t("company.email")}
            error={err("email")}
            optional
            optionalLabel={tc("optional")}
          >
            {(p) => <Input {...p} {...reg("email")} type="email" autoComplete="email" />}
          </Field>
          <Field
            label={t("company.phone")}
            error={err("phone")}
            optional
            optionalLabel={tc("optional")}
          >
            {(p) => <Input {...p} {...reg("phone")} type="tel" autoComplete="tel" />}
          </Field>
          <Field
            label={t("company.website")}
            error={err("website")}
            optional
            optionalLabel={tc("optional")}
            className="sm:col-span-2"
          >
            {(p) => <Input {...p} {...reg("website")} type="url" placeholder="https://" />}
          </Field>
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
