"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { createKeyAction } from "@/app/(app)/settings/assistants/actions";
import { CopyField } from "@/components/forms/copy-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/status";
import { toast } from "@/components/ui/toaster";

/** Creates (or replaces) an assistant's key and shows it once. */
export function KeyButton({ id, name, hasKey }: { id: string; name: string; hasKey: boolean }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState("");
  const [pending, start] = useTransition();
  const create = () =>
    start(async () => {
      try {
        const res = await createKeyAction({ id });
        if (res.ok) {
          setKey((res.data as { key: string }).key);
          setOpen(true);
        } else toast.error(t("common.unexpected"));
      } catch {
        toast.error(t("common.unexpected"));
      }
    });
  const label = t(hasKey ? "assistants.replaceKey" : "assistants.createKey");
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        onClick={() => (hasKey ? setOpen(true) : create())}
      >
        {label}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setKey("");
        }}
      >
        <DialogContent
          title={key ? t("assistants.keyLabel", { name }) : label}
          closeLabel={t("common.close")}
          aria-describedby={undefined}
        >
          {key ? (
            <div className="grid gap-4">
              <Notice tone="warning">{t("assistants.keyOnce", { name })}</Notice>
              <CopyField label={t("assistants.keyLabel", { name })} value={key} />
            </div>
          ) : (
            <div className="grid gap-5">
              <p>{t("assistants.replaceConfirm")}</p>
              <div className="flex justify-end">
                <Button size="sm" disabled={pending} onClick={create}>
                  {label}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
