"use client";

import { Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";

/** A read-only value with a copy button. */
export function CopyField({ label, value }: { label: string; value: string }) {
  const t = useTranslations("common");
  return (
    <div className="flex gap-2">
      <Input readOnly value={value} aria-label={label} onFocus={(e) => e.target.select()} />
      <Button
        variant="ghost"
        size="icon"
        aria-label={`${t("copy")}: ${label}`}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            toast.success(t("copied"));
          } catch {
            toast.error(t("copyFailed"));
          }
        }}
      >
        <Copy className="size-4" aria-hidden="true" />
      </Button>
    </div>
  );
}
