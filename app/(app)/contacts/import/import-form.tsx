"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Notice } from "@/components/ui/status";
import { toast } from "@/components/ui/toaster";
import type { ImportResult } from "@/lib/crm/import";
import { decodeCsv } from "@/lib/csv-decode";
import { importContactsAction } from "../actions";

/** Pick a file → see what would happen → import. */
export function ImportForm() {
  const t = useTranslations();
  const router = useRouter();
  const [csv, setCsv] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [pending, start] = useTransition();
  const run = (text: string, dryRun: boolean) =>
    start(async () => {
      try {
        const res = await importContactsAction({ csv: text, dryRun });
        if (!res.ok) {
          toast.error(t("common.unexpected"));
          return;
        }
        const data = res.data as ImportResult;
        if (dryRun) setResult(data);
        else {
          toast.success(t("crm.import.done", { count: data.created }));
          router.push("/contacts");
        }
      } catch {
        toast.error(t("common.unexpected"));
      }
    });
  const msg = (k: string) =>
    t.has(k as "common.invalidField") ? t(k as "common.invalidField") : t("common.invalidField");
  return (
    <Card className="grid max-w-2xl gap-6">
      <Field label={t("crm.import.file")}>
        {(p) => (
          <input
            {...p}
            type="file"
            accept=".csv,text/csv"
            className="block w-full text-[0.95rem] text-text file:mr-4 file:rounded-md file:border file:border-line-strong file:bg-white file:px-4 file:py-2 file:font-medium file:text-navy-ink"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              setResult(null);
              if (!f) return;
              const text = decodeCsv(await f.arrayBuffer());
              setCsv(text);
              run(text, true);
            }}
          />
        )}
      </Field>
      {pending && !result ? <p className="text-text">{t("common.loading")}</p> : null}
      {result ? (
        <div className="grid gap-4" aria-live="polite">
          <p className="text-navy-ink">
            {t("crm.import.summary", {
              ready: result.ready,
              duplicates: result.duplicates,
              errors: result.errors.length,
            })}
          </p>
          {result.unknownColumns.length ? (
            <Notice tone="info">
              {t("crm.import.unknown", { columns: result.unknownColumns.join(", ") })}
            </Notice>
          ) : null}
          {result.errors.length ? (
            <ul className="max-h-64 overflow-y-auto border-t border-line">
              {result.errors.slice(0, 100).map((e, i) => (
                <li key={i} className="border-b border-line py-2 text-[0.95rem]">
                  <span className="num font-medium text-navy-ink">
                    {t("crm.import.line", { line: e.line })}
                  </span>{" "}
                  {e.field}: {msg(e.message)}
                </li>
              ))}
            </ul>
          ) : null}
          <div className="flex justify-end">
            <Button disabled={pending || !result.ready} onClick={() => run(csv, false)}>
              {t("crm.import.confirm", { count: result.ready })}
            </Button>
          </div>
        </div>
      ) : null}
    </Card>
  );
}
