"use client";

import { ScanText, Upload, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { readReceiptAction, saveExpenseAction } from "@/app/(app)/book/actions";
import { EntityForm, type FormSection } from "@/components/forms/entity-form";
import { type UploadedFile, uploadFile } from "@/components/files/upload";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { toast } from "@/components/ui/toaster";
import { RECEIPT_TYPES } from "@/lib/files/types";

/** Receipts first, then the details. With a key for it, the details are read from the receipt. */
export function ExpenseForm({
  id,
  defaults,
  sections,
  initialFiles = [],
  bankTransactionId,
  canRead,
}: {
  id?: string;
  defaults: Record<string, unknown>;
  sections: FormSection[];
  /** Uploaded before and not registered yet. */
  initialFiles?: UploadedFile[];
  bankTransactionId?: string;
  canRead: boolean;
}) {
  const t = useTranslations();
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState(initialFiles);
  const [busy, setBusy] = useState(false);
  const [reading, read] = useTransition();
  const [fill, setFill] = useState<Record<string, unknown> | null>(null);
  const [suggestion, setSuggestion] = useState<unknown>(null);
  const say = (key: string) => {
    toast.error(t.has(key) ? t(key) : t("common.unexpected"));
  };

  const upload = async (list: File[]) => {
    setBusy(true);
    for (const f of list)
      try {
        const saved = await uploadFile(f, { purpose: "receipt" });
        setFiles((x) => [...x, saved]);
      } catch (e) {
        say(e instanceof Error ? e.message : "");
      }
    setBusy(false);
  };
  const readReceipt = () =>
    read(async () => {
      try {
        const res = await readReceiptAction({ fileIds: files.slice(0, 5).map((f) => f.id) });
        if (!res.ok) return say(res.formError ?? "");
        const data = res.data as { suggestion: unknown; values: Record<string, unknown> };
        setFill(data.values);
        setSuggestion(data.suggestion);
        toast.success(t("ocr.done"));
      } catch {
        say("");
      }
    });
  return (
    <div className="grid gap-6">
      <Card>
        <CardTitle>{t("book.receipts")}</CardTitle>
        <p className="mt-1 text-[0.95rem] text-muted">{t("book.receiptsHelp")}</p>
        {files.length ? (
          <ul className="mt-4 border-t border-line">
            {files.map((f) => (
              <li key={f.id} className="flex items-center gap-3 border-b border-line py-2.5">
                <a
                  href={`/api/files/${f.id}`}
                  target="_blank"
                  rel="noopener"
                  className="min-w-0 flex-1 truncate font-medium text-navy-ink underline-offset-4 hover:underline"
                >
                  {f.name}
                </a>
                <Button
                  variant="quiet"
                  size="icon"
                  aria-label={t("book.leaveOut", { name: f.name })}
                  title={t("book.leaveOut", { name: f.name })}
                  onClick={() => setFiles((x) => x.filter((y) => y.id !== f.id))}
                >
                  <X className="size-4" aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        <input
          ref={input}
          type="file"
          hidden
          multiple
          accept={[...RECEIPT_TYPES, "image/heic", "image/heif"].join(",")}
          onChange={(e) => {
            const list = [...(e.target.files ?? [])];
            e.target.value = "";
            void upload(list);
          }}
        />
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => input.current?.click()}>
            <Upload className="size-4" aria-hidden="true" />
            {busy ? t("files.uploading") : t("book.uploadReceipt")}
          </Button>
          {canRead && files.length ? (
            <Button variant="ghost" size="sm" disabled={reading || busy} onClick={readReceipt}>
              <ScanText className="size-4" aria-hidden="true" />
              {reading ? t("ocr.reading") : t("ocr.read")}
            </Button>
          ) : null}
        </div>
        {canRead ? <p className="mt-3 type-caption text-muted">{t("ocr.help")}</p> : null}
      </Card>
      <EntityForm
        action={saveExpenseAction}
        hidden={{ id, bankTransactionId, fileIds: files.map((f) => f.id), ocr: suggestion }}
        defaults={defaults}
        sections={sections}
        fill={fill}
        fillOver={id ? [] : bankTransactionId ? ["vatCode"] : ["date", "vatCode"]}
        submitLabel={id ? undefined : t("book.register")}
        onDone={() => setFiles([])}
      >
        {fill ? (
          <p className="text-[0.95rem] text-status-info" role="status">
            {t("ocr.check")}
          </p>
        ) : null}
      </EntityForm>
    </div>
  );
}
