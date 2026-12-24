"use client";

import { useTranslations } from "next-intl";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/input";
import { useParamSetter } from "@/components/ui/param-controls";
import type { Option } from "@/components/forms/entity-form";

/** Chooses the customer of the page. What depended on the previous one is let go of. */
export function PickCustomer({ value, options }: { value: string; options: Option[] }) {
  const t = useTranslations("send");
  const set = useParamSetter();
  return (
    <Field label={t("customer")} className="max-w-md">
      {(p) => (
        <Select
          {...p}
          value={value}
          onChange={(e) => set({ customer: e.target.value, lang: null, brand: null })}
        >
          <option value="">{t("chooseCustomer")}</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}
