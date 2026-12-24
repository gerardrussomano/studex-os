"use client";

import { useHydrated } from "@/components/forms/use-hydrated";
import { useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState, useTransition } from "react";
import {
  type Control,
  Controller,
  type FieldErrors,
  useFieldArray,
  useForm,
  type UseFormRegister,
  useWatch,
} from "react-hook-form";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import type { FormResult } from "@/lib/action";
import { cn } from "@/lib/utils";

const RichTextEditor = dynamic(() => import("./rich-text-editor"), { ssr: false });

export interface Option {
  value: string;
  label: string;
}
export interface FieldDef {
  name: string;
  label: string;
  type?:
    | "text"
    | "email"
    | "tel"
    | "url"
    | "decimal"
    | "money"
    | "date"
    | "time"
    | "select"
    | "textarea"
    | "checkbox"
    | "checkboxes"
    | "richtext"
    | "rows";
  options?: Option[];
  /** Adds an empty first option with this text. */
  emptyOption?: string;
  optional?: boolean;
  help?: string;
  placeholder?: string;
  /** A textarea for a long text, such as a contract. */
  tall?: boolean;
  /** A textarea for something of a page or less, such as an email. */
  roomy?: boolean;
  /** Full width in the two-column grid. */
  wide?: boolean;
  /** Only shown while another field has one of these values. */
  showIf?: { name: string; in: (string | boolean)[] };
  /** Sub-fields of a "rows" field and the text of its add button. */
  fields?: FieldDef[];
  addLabel?: string;
  /** Default values of a new row. */
  newRow?: Record<string, unknown>;
  suffix?: string;
  autoComplete?: string;
}
export interface FormSection {
  title?: string;
  description?: string;
  fields: FieldDef[];
}
type Values = Record<string, unknown>;
/** Lets a form react to what the person just changed (choose a service, fill its price). */
export type FieldChange = (
  name: string,
  value: unknown,
  form: { set: (name: string, value: unknown) => void; get: (name: string) => unknown },
) => void;

/** Reads "rows.0.label"-style paths out of react-hook-form's error tree. */
function errorAt(errors: FieldErrors<Values>, path: string): string | undefined {
  let node: unknown = errors;
  for (const p of path.split(".")) {
    if (!node || typeof node !== "object") return undefined;
    node = (node as Record<string, unknown>)[p];
  }
  const m = (node as { message?: unknown } | undefined)?.message;
  return typeof m === "string" ? m : undefined;
}

interface Ctx {
  register: UseFormRegister<Values>;
  control: Control<Values>;
  errors: FieldErrors<Values>;
  errorText: (key?: string) => string | undefined;
  removeLabel: string;
}

function FormField({
  def,
  name,
  ctx,
  values,
}: {
  def: FieldDef;
  name: string;
  ctx: Ctx;
  values: Values;
}) {
  if (def.showIf && !def.showIf.in.includes(values[def.showIf.name] as string | boolean))
    return null;
  const error = ctx.errorText(errorAt(ctx.errors, name));
  const wide = def.wide || ["textarea", "richtext", "rows", "checkboxes"].includes(def.type ?? "");
  const cls = wide ? "sm:col-span-2" : undefined;

  if (def.type === "rows") return <RowsField def={def} name={name} ctx={ctx} className={cls} />;
  if (def.type === "checkbox")
    return (
      <label className={cn("flex items-start gap-3 self-center text-[0.95rem] text-text", cls)}>
        <Checkbox {...ctx.register(name)} className="mt-0.5" />
        <span>
          {def.label}
          {def.help ? <span className="block text-sm text-muted">{def.help}</span> : null}
          {error ? <span className="block text-sm text-status-error">{error}</span> : null}
        </span>
      </label>
    );
  if (def.type === "checkboxes")
    return (
      <fieldset className={cls}>
        <legend className="mb-2 type-label text-navy-ink">{def.label}</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          {def.options?.map((o) => (
            <label key={o.value} className="flex items-center gap-2.5 text-[0.95rem] text-text">
              <Checkbox value={o.value} {...ctx.register(name)} />
              {o.label}
            </label>
          ))}
        </div>
        {def.help ? <p className="mt-2 type-caption text-muted">{def.help}</p> : null}
        {error ? <p className="mt-1 text-sm text-status-error">{error}</p> : null}
      </fieldset>
    );
  return (
    <Field label={def.label} optional={def.optional} help={def.help} error={error} className={cls}>
      {(p) => {
        switch (def.type) {
          case "select":
            return (
              <Select {...p} {...ctx.register(name)}>
                {def.emptyOption !== undefined ? <option value="">{def.emptyOption}</option> : null}
                {def.options?.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            );
          case "textarea":
            return (
              <Textarea
                {...p}
                placeholder={def.placeholder}
                className={def.tall ? "min-h-[60vh]" : def.roomy ? "min-h-72" : undefined}
                {...ctx.register(name)}
              />
            );
          case "richtext":
            return (
              <Controller
                control={ctx.control}
                name={name}
                render={({ field }) => (
                  <RichTextEditor
                    id={p.id}
                    label={def.label}
                    value={(field.value as string) ?? ""}
                    onChange={field.onChange}
                  />
                )}
              />
            );
          default: {
            const numeric = def.type === "money" || def.type === "decimal";
            const input = (
              <Input
                {...p}
                type={numeric ? "text" : (def.type ?? "text")}
                inputMode={numeric ? "decimal" : undefined}
                placeholder={def.placeholder}
                autoComplete={def.autoComplete ?? "off"}
                className={cn(numeric && "num", (def.type === "money" || def.suffix) && "pr-12")}
                {...ctx.register(name)}
              />
            );
            const suffix = def.suffix ?? (def.type === "money" ? "€" : undefined);
            return suffix ? (
              <span className="relative block">
                {input}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-3.5 grid place-items-center text-muted"
                >
                  {suffix}
                </span>
              </span>
            ) : (
              input
            );
          }
        }
      }}
    </Field>
  );
}

function RowsField({
  def,
  name,
  ctx,
  className,
}: {
  def: FieldDef;
  name: string;
  ctx: Ctx;
  className?: string;
}) {
  const { fields, append, remove } = useFieldArray({
    control: ctx.control as unknown as Control<Record<string, Values[]>>,
    name,
  });
  const rows = (useWatch({ control: ctx.control, name }) as Values[] | undefined) ?? [];
  const error = ctx.errorText(errorAt(ctx.errors, name) ?? errorAt(ctx.errors, `${name}.root`));
  return (
    <fieldset className={className}>
      <legend className="mb-1 type-label text-navy-ink">{def.label}</legend>
      {def.help ? <p className="mb-2 type-caption text-muted">{def.help}</p> : null}
      <ul className="border-t border-line">
        {fields.map((f, i) => (
          <li key={f.id} className="flex items-start gap-2 border-b border-line py-4">
            <div className="grid flex-1 gap-4 sm:grid-cols-12">
              {def.fields?.map((sub) => (
                <div
                  key={sub.name}
                  className={cn(
                    sub.wide
                      ? "sm:col-span-12"
                      : (def.fields?.length ?? 0) > 3
                        ? "sm:col-span-3"
                        : "sm:col-span-4",
                  )}
                >
                  <FormField
                    def={{ ...sub, wide: false }}
                    name={`${name}.${i}.${sub.name}`}
                    ctx={ctx}
                    values={rows[i] ?? {}}
                  />
                </div>
              ))}
            </div>
            <Button
              variant="quiet"
              size="icon"
              aria-label={`${ctx.removeLabel} ${i + 1}`}
              onClick={() => remove(i)}
              className="mt-6 shrink-0"
            >
              <X className="size-4" />
            </Button>
          </li>
        ))}
      </ul>
      {error ? <p className="mt-2 text-sm text-status-error">{error}</p> : null}
      <Button variant="ghost" size="sm" className="mt-3" onClick={() => append(def.newRow ?? {})}>
        <Plus className="size-4" /> {def.addLabel}
      </Button>
    </fieldset>
  );
}

/**
 * One form for every record: sections of field definitions, react-hook-form
 * state, and a server action that validates with Zod and returns field
 * errors as i18n keys.
 */
export function EntityForm({
  sections,
  defaults,
  hidden,
  action,
  submitLabel,
  pendingLabel,
  variant = "page",
  successMessage,
  onDone,
  resetOnSuccess,
  children,
  submitVariant = "primary",
  fill,
  fillOver,
  onFieldChange,
  summary,
}: {
  sections: FormSection[];
  defaults?: Values;
  /** Values sent along unchanged (ids). */
  hidden?: Values;
  action: (input: unknown) => Promise<FormResult>;
  submitLabel?: string;
  /** While it runs, when that isn't "saving". */
  pendingLabel?: string;
  /** page = one card per section; plain = fields only (dialogs, inline forms). */
  variant?: "page" | "plain";
  successMessage?: string;
  onDone?: (result: Extract<FormResult, { ok: true }>) => void;
  resetOnSuccess?: boolean;
  children?: ReactNode;
  submitVariant?: "primary" | "ghost";
  /** Values read from somewhere else (a receipt). They only go into empty fields… */
  fill?: Values | null;
  /** …and these, whose default is just a starting point (today, the usual rate). */
  fillOver?: readonly string[];
  onFieldChange?: FieldChange;
  /** Shown above the button, worked out from what is typed. */
  summary?: (values: Values) => ReactNode;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const hydrated = useHydrated();
  const form = useForm<Values>({ defaultValues: defaults ?? {} });
  const values = useWatch({ control: form.control }) as Values;
  const { setValue, getFieldState, getValues } = form;
  const over = fillOver?.join();
  useEffect(() => {
    for (const [k, v] of Object.entries(fill ?? {}))
      if (!getFieldState(k).isDirty && (!getValues(k) || over?.split(",").includes(k)))
        setValue(k, v);
  }, [fill, over, setValue, getFieldState, getValues]);
  // Values of the last answer, for messages that name what is wrong.
  const [errorValues, setErrorValues] = useState<Record<string, string>>();
  const errorText = (key?: string) =>
    key ? (t.has(key) ? t(key, errorValues) : t("common.invalidField")) : undefined;

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      let res: FormResult;
      try {
        res = await action({ ...v, ...hidden });
      } catch {
        toast.error(t("common.unexpected"));
        return;
      }
      if (res.ok) {
        toast[res.warning ? "warning" : "success"](
          successMessage ?? t(res.message ?? "common.saved"),
        );
        if (resetOnSuccess) form.reset(defaults ?? {});
        else form.reset(v);
        onDone?.(res);
        if (res.redirectTo) router.push(res.redirectTo);
        return;
      }
      setErrorValues(res.values);
      const entries = Object.entries(res.fieldErrors ?? {});
      for (const [name, message] of entries) form.setError(name, { type: "server", message });
      if (entries[0]) form.setFocus(entries[0][0]);
      toast.error(res.formError ? t(res.formError) : t("common.errorGeneric"));
    }),
  );
  const ctx: Ctx = {
    register: ((name: string) =>
      form.register(name, {
        onChange: (e: { target: { value: unknown } }) =>
          onFieldChange?.(name, e.target.value, {
            set: (k, v) => setValue(k, v, { shouldDirty: true }),
            get: (k) => getValues(k),
          }),
      })) as UseFormRegister<Values>,
    control: form.control,
    errors: form.formState.errors,
    errorText,
    removeLabel: t("common.removeRow"),
  };
  const Wrap = variant === "page" ? Card : "div";
  return (
    <form onSubmit={onSubmit} inert={!hydrated} noValidate className="grid gap-6">
      {sections.map((s, i) => (
        <Wrap key={s.title ?? i}>
          {s.title ? <CardTitle className="mb-1">{s.title}</CardTitle> : null}
          {s.description ? <p className="mb-4 text-[0.95rem] text-muted">{s.description}</p> : null}
          <div className={cn("grid gap-5 sm:grid-cols-2", s.title && "mt-4")}>
            {s.fields.map((f) => (
              <FormField key={f.name} def={f} name={f.name} ctx={ctx} values={values} />
            ))}
          </div>
        </Wrap>
      ))}
      {summary?.(values)}
      {children}
      <div className="flex justify-end">
        <Button
          type="submit"
          disabled={pending}
          variant={submitVariant}
          size={variant === "plain" ? "sm" : "md"}
          className="w-full sm:w-auto"
        >
          {pending ? (pendingLabel ?? t("common.saving")) : (submitLabel ?? t("common.save"))}
        </Button>
      </div>
    </form>
  );
}
