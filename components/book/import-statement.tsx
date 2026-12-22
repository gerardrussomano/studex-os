"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { importStatementAction } from "@/app/(app)/book/actions";
import type { Option } from "@/components/forms/entity-form";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import type { ImportSummary } from "@/lib/bank/service";
import { decodeCsv } from "@/lib/csv-decode";
import { formatDateShort, formatMoney, type UiLocale } from "@/lib/format";
import { useLocale } from "next-intl";

/** Choose the account and its file, see what is new, import. */
export function ImportStatement({ accounts }: { accounts: Option[] }) {
  const t = useTranslations();
  const locale = useLocale() as UiLocale;
  const router = useRouter();
  const [accountId, setAccount] = useState(accounts[0].value);
  const [file, setFile] = useState<{ name: string; csv: string } | null>(null);
  const [result, setResult] = useState<ImportSummary | null>(null);
  const [pending, start] = useTransition();
  const run = (account: string, f: { name: string; csv: string }, dryRun: boolean) =>
    start(async () => {
      setResult(null);
      try {
        const res = await importStatementAction({ accountId: account, ...f, dryRun });
        if (!res.ok) {
          const key = res.formError ?? Object.values(res.fieldErrors ?? {})[0] ?? "";
          toast.error(t.has(key) ? t(key) : t("common.unexpected"));
          return;
        }
        const data = res.data as ImportSummary;
        if (dryRun) return setResult(data);
        toast.success(t("bank.imported", { count: data.fresh }));
        setFile(null);
        router.refresh();
      } catch {
        toast.error(t("common.unexpected"));
      }
    });
  return (
    <Card>
      <CardTitle>{t("bank.import")}</CardTitle>
      <p className="mt-1 mb-4 text-[0.95rem] text-muted">{t("bank.importHelp")}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("bank.account")}>
          {(p) => (
            <Select
              {...p}
              value={accountId}
              onChange={(e) => {
                setAccount(e.target.value);
                if (file) run(e.target.value, file, true);
              }}
            >
              {accounts.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t("bank.file")}>
          {(p) => (
            <input
              {...p}
              key={file ? "chosen" : "empty"}
              type="file"
              accept=".csv,.tab,.txt,text/csv,text/plain,text/tab-separated-values"
              className="block w-full text-[0.95rem] text-text file:mr-4 file:rounded-md file:border file:border-line-strong file:bg-white file:px-4 file:py-2 file:font-medium file:text-navy-ink"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                if (f.size > 4_000_000) return void toast.error(t("files.tooBig"));
                const next = { name: f.name, csv: decodeCsv(await f.arrayBuffer()) };
                setFile(next);
                run(accountId, next, true);
              }}
            />
          )}
        </Field>
      </div>
      {file ? (
        <p className="mt-3 text-[0.95rem] text-text">
          <span className="font-medium text-navy-ink">{file.name}</span>
          {pending ? ` · ${t("common.loading")}` : ""}
        </p>
      ) : null}
      {result && file ? (
        <div className="mt-3 grid gap-3" aria-live="polite">
          <p className="text-navy-ink">
            {t("bank.preview", { fresh: result.fresh, duplicates: result.duplicates })}
            {result.from && result.to
              ? ` ${t("bank.previewDates", { from: formatDateShort(result.from, locale), to: formatDateShort(result.to, locale) })}`
              : ""}
          </p>
          {result.sample.length ? (
            <ul className="border-t border-line text-[0.95rem]">
              {result.sample.map((r, i) => (
                <li key={i} className="flex gap-4 border-b border-line py-1.5">
                  <span className="num whitespace-nowrap">{formatDateShort(r.date, locale)}</span>
                  <span className="min-w-0 flex-1 truncate">{r.name ?? t("bank.noName")}</span>
                  <span className="num text-navy-ink">
                    {r.amountCents > 0 ? "+" : ""}
                    {formatMoney(r.amountCents)}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {result.errors.length ? (
            <ul className="max-h-48 overflow-y-auto border-t border-line text-[0.95rem]">
              {result.errors.slice(0, 50).map((e) => (
                <li key={e.line} className="border-b border-line py-1.5">
                  {t("crm.import.line", { line: e.line })}: {t(e.message)}
                </li>
              ))}
            </ul>
          ) : null}
          <div>
            <Button
              size="sm"
              disabled={pending || !result.fresh}
              onClick={() => run(accountId, file, false)}
            >
              {t("bank.importButton", { count: result.fresh })}
            </Button>
          </div>
        </div>
      ) : null}
    </Card>
  );
}
