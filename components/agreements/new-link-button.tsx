"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { newLinkAction } from "@/app/(app)/invoices/quotes/agreement-actions";
import { CopyLink } from "@/components/invoices/copy-link";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";

/** Makes a new private link and shows it once, to send some other way. */
export function NewLinkButton({ signerId }: { signerId: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [url, setUrl] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const field = useId();
  return (
    <>
      <Button
        variant="quiet"
        size="sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await newLinkAction({ id: signerId }).catch(() => null);
            if (res?.ok) setUrl(String(res.data));
            else toast.error(t(res?.formError ?? "common.unexpected"));
          })
        }
      >
        {t("agreements.newLink")}
      </Button>
      <Dialog
        open={url !== null}
        onOpenChange={() => {
          setUrl(null);
          router.refresh();
        }}
      >
        <DialogContent
          title={t("agreements.newLink")}
          description={t("agreements.newLinkHelp")}
          closeLabel={t("common.close")}
        >
          <label htmlFor={field} className="mb-2 block type-label text-navy-ink">
            {t("agreements.link")}
          </label>
          <Input id={field} readOnly value={url ?? ""} onFocus={(e) => e.target.select()} />
          <div className="mt-5 flex justify-end">
            <CopyLink url={url ?? ""}>{t("agreements.copy")}</CopyLink>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
