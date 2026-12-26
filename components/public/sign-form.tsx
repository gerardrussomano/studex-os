"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { signAction, type SignResult } from "@/app/firma/[token]/actions";
import { useHydrated } from "@/components/forms/use-hydrated";
import { Button } from "@/components/ui/button";
import { Checkbox, Input } from "@/components/ui/input";
import type { Strokes } from "@/lib/agreements/signature";
import { SignaturePad } from "./signature-pad";

type Failure = Exclude<SignResult, null>;

/** Two or three boxes, none ticked beforehand; name, signature, and a button that says it costs money. */
export function SignForm({
  token,
  documentSha256,
  boxes,
  total,
  labels,
}: {
  token: string;
  documentSha256: string;
  boxes: { key: string; required: boolean; text: string }[];
  total: string;
  labels: Record<string, string | Record<string, string>> & { errors: Record<string, string> };
}) {
  const l = (k: string) => labels[k] as string;
  const [error, setError] = useState<Failure | null>(null);
  const [strokes, setStrokes] = useState<Strokes>([]);
  const [pending, start] = useTransition();
  const hydrated = useHydrated();
  const router = useRouter();
  return (
    <form
      noValidate
      inert={!hydrated}
      className="mt-6 grid gap-7"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const accepted = f.getAll("box").map(String);
        const typedName = String(f.get("name") ?? "").trim();
        const early: Failure | null = boxes.some((b) => b.required && !accepted.includes(b.key))
          ? "boxes"
          : !/\S\s+\S/.test(typedName)
            ? "name"
            : strokes.reduce((n, s) => n + s.length, 0) < 8
              ? "signature"
              : null;
        setError(early);
        if (early) return;
        start(async () => {
          try {
            const res = await signAction({ token, documentSha256, accepted, typedName, strokes });
            setError(res);
            if (!res) {
              router.refresh();
              window.scrollTo({ top: 0 });
            }
          } catch {
            setError("unexpected");
          }
        });
      }}
    >
      <div className="grid gap-5">
        <p className="text-[0.95rem]">{l("boxesHelp")}</p>
        {boxes.map((b) => (
          <label key={b.key} className="flex items-start gap-3">
            <Checkbox
              name="box"
              value={b.key}
              className="mt-1 shrink-0"
              aria-invalid={(error === "boxes" && b.required) || undefined}
            />
            <span>
              {b.text}
              <span className="block text-sm text-muted">
                {l(b.required ? "required" : "optional")}
              </span>
            </span>
          </label>
        ))}
      </div>
      <div className="grid max-w-md gap-[7px]">
        <label htmlFor="name" className="type-label text-navy-ink">
          {l("name")}
        </label>
        <Input
          id="name"
          name="name"
          autoComplete="name"
          maxLength={120}
          aria-invalid={error === "name" || undefined}
          aria-describedby="name-help"
        />
        <p id="name-help" className="type-caption text-muted">
          {l("nameHelp")}
        </p>
      </div>
      <SignaturePad
        strokes={strokes}
        onChange={setStrokes}
        label={l("draw")}
        help={l("drawHelp")}
        clear={l("clear")}
        invalid={error === "signature"}
      />
      {error ? (
        <p role="alert" className="text-status-error">
          {labels.errors[error]}
        </p>
      ) : null}
      <div className="grid gap-3">
        <p className="font-semibold text-navy-ink">{total}</p>
        <Button
          type="submit"
          disabled={pending}
          className="h-auto w-full whitespace-normal sm:w-auto sm:justify-self-start"
        >
          {pending ? l("sending") : l("submit")}
        </Button>
      </div>
    </form>
  );
}
