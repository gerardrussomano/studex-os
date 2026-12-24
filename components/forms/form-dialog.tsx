"use client";

import { useTranslations } from "next-intl";
import { type ComponentProps, type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { EntityForm } from "./entity-form";

/** A button that opens an EntityForm in a dialog and closes it when saved. */
export function FormDialog({
  trigger,
  triggerVariant = "ghost",
  title,
  description,
  disabled,
  ...form
}: {
  trigger: ReactNode;
  triggerVariant?: ComponentProps<typeof Button>["variant"];
  title: string;
  description?: string;
  /** The button is there but can't be used yet. */
  disabled?: boolean;
} & Omit<ComponentProps<typeof EntityForm>, "variant" | "onDone">) {
  const t = useTranslations("common");
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={triggerVariant} size="sm" disabled={disabled}>
          {trigger}
        </Button>
      </DialogTrigger>
      <DialogContent
        title={title}
        description={description}
        closeLabel={t("close")}
        {...(description ? {} : { "aria-describedby": undefined })}
      >
        <EntityForm {...form} variant="plain" onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
