"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toaster";

export function CopyLink({ url, children }: { url: string; children: string }) {
  const t = useTranslations("common");
  return (
    <Button
      variant="ghost"
      data-url={url}
      size="sm"
      onClick={() =>
        navigator.clipboard.writeText(url).then(
          () => toast.success(t("copied")),
          () => toast.error(t("copyFailed")),
        )
      }
    >
      {children}
    </Button>
  );
}
