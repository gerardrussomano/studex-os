"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { acceptQuoteAction, type PublicError } from "@/app/q/[token]/actions";
import { useHydrated } from "@/components/forms/use-hydrated";
import { Button } from "@/components/ui/button";
import { Checkbox, Input } from "@/components/ui/input";

export function AcceptForm({
  token,
  labels,
}: {
  token: string;
  labels: Record<"name" | "confirm" | "accept" | "accepting", string> & {
    errors: Record<PublicError, string>;
  };
}) {
  const [error, setError] = useState<PublicError | null>(null);
  const [pending, start] = useTransition();
  const hydrated = useHydrated();
  const router = useRouter();
  return (
    <form
      noValidate
      inert={!hydrated}
      className="mt-5 grid max-w-md gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        start(async () => {
          try {
            const res = await acceptQuoteAction({
              token,
              name: f.get("name"),
              confirm: f.get("confirm") === "on",
            });
            setError(res);
            if (!res) router.refresh();
          } catch {
            setError("unexpected");
          }
        });
      }}
    >
      <div className="grid gap-[7px]">
        <label htmlFor="name" className="type-label text-navy-ink">
          {labels.name}
        </label>
        <Input
          id="name"
          name="name"
          autoComplete="name"
          aria-invalid={error === "name" || undefined}
          aria-describedby={error ? "accept-error" : undefined}
        />
      </div>
      <label className="flex items-start gap-3">
        <Checkbox name="confirm" className="mt-1" aria-invalid={error === "confirm" || undefined} />
        <span>{labels.confirm}</span>
      </label>
      {error ? (
        <p id="accept-error" role="alert" className="text-status-error">
          {labels.errors[error]}
        </p>
      ) : null}
      <Button type="submit" disabled={pending} className="w-full sm:w-auto sm:justify-self-start">
        {pending ? labels.accepting : labels.accept}
      </Button>
    </form>
  );
}
