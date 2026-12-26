"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useHydrated } from "@/components/forms/use-hydrated";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Checkbox, Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { MAX_UPLOAD_BYTES } from "@/lib/files/types";

/** Uploads the contract signed by hand, for one or several of the people who sign. */
export function PaperDialog({
  quoteId,
  signers,
  today,
}: {
  quoteId: string;
  signers: { id: string; name: string }[];
  today: string;
}) {
  const t = useTranslations();
  const router = useRouter();
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const send = (body: FormData) =>
    start(async () => {
      const file = body.get("file");
      if (file instanceof File && file.size > MAX_UPLOAD_BYTES) return setError("files.tooBig");
      const res = await fetch(`/api/quotes/${quoteId}/signed`, { method: "POST", body }).catch(
        () => null,
      );
      if (!res?.ok) {
        const json = (await res?.json().catch(() => null)) as { error?: string } | null;
        const key = json?.error ?? "";
        return setError(t.has(key) ? key : "common.unexpected");
      }
      toast.success(t("agreements.paperSaved"));
      setOpen(false);
      router.refresh();
    });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          {t("agreements.paper")}
        </Button>
      </DialogTrigger>
      <DialogContent
        title={t("agreements.paper")}
        description={t("agreements.paperHelp")}
        closeLabel={t("common.close")}
      >
        <form
          noValidate
          inert={!hydrated}
          className="grid gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            send(new FormData(e.currentTarget));
          }}
        >
          <Field label={t("agreements.scan")} help={t("agreements.scanHelp")}>
            {(p) => (
              <Input {...p} name="file" type="file" accept="application/pdf,image/jpeg,image/png" />
            )}
          </Field>
          <fieldset>
            <legend className="mb-2 type-label text-navy-ink">{t("agreements.whoSigned")}</legend>
            <div className="grid gap-3">
              {signers.map((s) => (
                <label key={s.id} className="flex items-center gap-3">
                  <Checkbox name="signer" value={s.id} />
                  {s.name}
                </label>
              ))}
            </div>
          </fieldset>
          <Field label={t("agreements.signedOn")}>
            {(p) => <Input {...p} name="signedOn" type="date" defaultValue={today} max={today} />}
          </Field>
          <label className="flex items-start gap-3">
            <Checkbox name="early" className="mt-0.5" />
            <span>{t("agreements.paperEarly")}</span>
          </label>
          {error ? (
            <p role="alert" className="text-status-error">
              {t(error)}
            </p>
          ) : null}
          <Button type="submit" size="sm" disabled={pending} className="justify-self-end">
            {pending ? t("files.uploading") : t("agreements.paperSave")}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
