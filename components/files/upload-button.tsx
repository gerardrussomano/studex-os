"use client";

import { Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { type ComponentProps, type ReactNode, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toaster";
import { UPLOAD_TYPES } from "@/lib/files/types";
import { uploadFile } from "./upload";

export function UploadButton({
  meta,
  children,
  multiple,
  variant = "ghost",
}: {
  meta: Record<string, string>;
  children: ReactNode;
  multiple?: boolean;
  variant?: ComponentProps<typeof Button>["variant"];
}) {
  const t = useTranslations();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <input
        ref={input}
        type="file"
        hidden
        multiple={multiple}
        accept={Object.entries(UPLOAD_TYPES)
          .flatMap(([m, e]) => [m, `.${e}`])
          .join(",")}
        onChange={async (e) => {
          const list = [...(e.target.files ?? [])];
          e.target.value = "";
          if (!list.length) return;
          setBusy(true);
          try {
            for (const f of list) await uploadFile(f, meta);
            toast.success(t("files.uploaded"));
            router.refresh();
          } catch (err) {
            const key = err instanceof Error ? err.message : "";
            toast.error(t.has(key) ? t(key) : t("common.unexpected"));
          } finally {
            setBusy(false);
          }
        }}
      />
      <Button size="sm" variant={variant} disabled={busy} onClick={() => input.current?.click()}>
        <Upload className="size-4" />
        {busy ? t("files.uploading") : children}
      </Button>
    </>
  );
}
