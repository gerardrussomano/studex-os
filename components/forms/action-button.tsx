"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { type ComponentProps, type ReactNode, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toaster";
import type { FormResult } from "@/lib/action";

/** Runs a server action with a fixed input; asks first when `confirm` is set. */
export function ActionButton({
  action,
  input,
  confirm,
  confirmTitle,
  successMessage,
  children,
  variant = "ghost",
  size = "sm",
  ...props
}: Omit<ComponentProps<typeof Button>, "action" | "onClick"> & {
  action: (input: unknown) => Promise<FormResult>;
  input: unknown;
  confirm?: string;
  confirmTitle?: string;
  successMessage?: string;
  children: ReactNode;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const run = () =>
    startTransition(async () => {
      try {
        const res = await action(input);
        setOpen(false);
        if (!res.ok) {
          const key = res.formError ?? Object.values(res.fieldErrors ?? {})[0];
          toast.error(key && t.has(key) ? t(key) : t("common.unexpected"));
          return;
        }
        toast.success(successMessage ?? t(res.message ?? "common.saved"));
        if (res.redirectTo) router.push(res.redirectTo);
      } catch {
        toast.error(t("common.unexpected"));
      }
    });
  return (
    <>
      <Button
        variant={variant}
        size={size}
        disabled={pending}
        onClick={() => (confirm ? setOpen(true) : run())}
        {...props}
      >
        {children}
      </Button>
      {confirm ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent
            title={confirmTitle ?? t("common.confirmTitle")}
            description={confirm}
            closeLabel={t("common.close")}
          >
            <div className="flex flex-wrap justify-end gap-3">
              <DialogClose asChild>
                <Button variant="ghost" size="sm">
                  {t("common.cancel")}
                </Button>
              </DialogClose>
              <Button size="sm" disabled={pending} onClick={run}>
                {children}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
