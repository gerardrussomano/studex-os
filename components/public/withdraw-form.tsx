"use client";

import { useState, useTransition } from "react";
import {
  withdrawAction,
  type WithdrawField,
  withdrawPubliclyAction,
  type WithdrawResult,
} from "@/app/firma/[token]/actions";
import { useHydrated } from "@/components/forms/use-hydrated";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/status";
import type { WithdrawTexts } from "@/lib/agreements/withdraw-texts";
import { fillTemplate } from "@/lib/i18n/doc-format";

type Values = Record<WithdrawField, string>;

/** Two steps, as the law asks: fill in, then confirm. No account, no reasons. */
export function WithdrawForm({
  token,
  language,
  defaults,
  texts: x,
  lateDate,
}: {
  /** With their own link we already know the contract. */
  token?: string;
  language: string;
  defaults: Values;
  /** The `withdraw` texts, still with their gaps. */
  texts: WithdrawTexts;
  lateDate?: string;
}) {
  const [values, setValues] = useState(defaults);
  const [step, setStep] = useState<"fill" | "confirm">("fill");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Extract<WithdrawResult, { ok: true }> | null>(null);
  const [pending, start] = useTransition();
  const hydrated = useHydrated();
  if (done)
    return (
      <Notice tone="ok" title={x.done}>
        <p>
          {fillTemplate(done.receipt ? x.doneBody : x.doneNoMail, {
            at: done.at,
            email: values.email,
          })}
        </p>
        {done.late && lateDate ? (
          <p className="mt-2">{fillTemplate(x.late, { date: lateDate })}</p>
        ) : null}
        <p className="mt-2">{fillTemplate(x.statement, { ...values })}</p>
      </Notice>
    );
  const fields: { name: WithdrawField; auto: string; help?: string }[] = [
    { name: "name", auto: "name" },
    ...(token ? [] : [{ name: "reference" as const, auto: "off", help: x.referenceHelp }]),
    { name: "email", auto: "email" },
  ];
  const check = (): WithdrawField | null =>
    values.name.trim().length < 3
      ? "name"
      : !token && values.reference.trim().length < 3
        ? "reference"
        : !/^\S+@\S+\.\S+$/.test(values.email.trim())
          ? "email"
          : null;
  const alert = error ? (
    <p role="alert" className="text-status-error">
      {x.errors[error]}
    </p>
  ) : null;
  if (step === "confirm")
    return (
      <div className="grid gap-5">
        <h2 className="type-subtitle text-navy-ink">{x.reviewTitle}</h2>
        <div>
          <p>{x.reviewBody}</p>
          <blockquote className="mt-3 border-l-2 border-line-strong pl-4 break-words text-navy-ink">
            {fillTemplate(x.statement, { ...values })}
          </blockquote>
        </div>
        {alert}
        <div className="flex flex-wrap gap-3">
          <Button
            disabled={pending}
            className="h-auto w-full whitespace-normal sm:w-auto"
            onClick={() =>
              start(async () => {
                const res = await (
                  token
                    ? withdrawAction({ token, name: values.name, email: values.email })
                    : withdrawPubliclyAction({ ...values, language })
                ).catch((): WithdrawResult => ({ ok: false, error: "unexpected" }));
                if (res.ok) setDone(res);
                else {
                  setError(res.error);
                  if (["name", "email", "reference"].includes(res.error)) setStep("fill");
                }
              })
            }
          >
            {pending ? x.sending : x.confirm}
          </Button>
          <Button variant="ghost" disabled={pending} onClick={() => setStep("fill")}>
            {x.back}
          </Button>
        </div>
      </div>
    );
  return (
    <form
      noValidate
      inert={!hydrated}
      className="grid max-w-md gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        const bad = check();
        setError(bad);
        if (!bad) setStep("confirm");
      }}
    >
      {fields.map((f) => (
        <div key={f.name} className="grid gap-[7px]">
          <label htmlFor={f.name} className="type-label text-navy-ink">
            {x[f.name]}
          </label>
          <Input
            id={f.name}
            type={f.name === "email" ? "email" : "text"}
            autoComplete={f.auto}
            maxLength={f.name === "email" ? 254 : 120}
            value={values[f.name]}
            onChange={(e) => setValues({ ...values, [f.name]: e.target.value })}
            aria-invalid={error === f.name || undefined}
            aria-describedby={f.help ? `${f.name}-help` : undefined}
          />
          {f.help ? (
            <p id={`${f.name}-help`} className="type-caption text-muted">
              {f.help}
            </p>
          ) : null}
        </div>
      ))}
      {alert}
      <Button type="submit" className="w-full sm:w-auto sm:justify-self-start">
        {x.next}
      </Button>
    </form>
  );
}
