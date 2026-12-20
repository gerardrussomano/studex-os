import { getLocale, getTranslations } from "next-intl/server";
import { asc } from "drizzle-orm";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { settings, taxRules } from "@/db/schema";
import { settingsDefaults, type SettingKey } from "@/lib/settings/schema";
import { Notice, StatusBadge } from "@/components/ui/status";
import { Table, TBody, THead, Td, Th, Tr } from "@/components/ui/table";
import { formatNumber } from "@/lib/format";

/** True when a value still has a field to fill in (null) or is empty text. */
function needsInput(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === "string") return v.trim() === "";
  if (Array.isArray(v)) return false;
  if (typeof v === "object") {
    const entries = Object.values(v as Record<string, unknown>);
    return entries.length === 0 || entries.some(needsInput);
  }
  return false;
}

export async function generateMetadata() {
  const t = await getTranslations("settings.tax");
  return { title: t("title") };
}

/**
 * Read-only overview of the tax settings and tax-calendar rules stored in the
 * database. Editing arrives with the tax-calendar generator (Phase 2).
 */
export default async function TaxSettingsPage() {
  await requireUser();
  const t = await getTranslations("settings.tax");
  const tc = await getTranslations("common");
  const locale = await getLocale();
  const [rows, rules] = await Promise.all([
    db.select().from(settings),
    db.select().from(taxRules).orderBy(asc(taxRules.code)),
  ]);
  const stored = new Map(rows.map((r) => [r.key, r.value]));
  const keys = Object.keys(settingsDefaults) as SettingKey[];

  const ruleName = (code: string) => (t.has(`ruleNames.${code}`) ? t(`ruleNames.${code}`) : code);
  const sortedRules = [...rules].sort((a, b) =>
    ruleName(a.code).localeCompare(ruleName(b.code), locale),
  );

  /** Short, human-readable summary of a setting; objects just say "configured". */
  function summary(key: SettingKey, v: unknown): string {
    if (key === "vat.rates" && v && typeof v === "object")
      return Object.values(v as Record<string, number>)
        .map((bp) => `${formatNumber(bp / 100)} %`)
        .join(" · ");
    if (key === "vat.filingFrequency" && typeof v === "string") return t(`freq_${v}`);
    if (key === "vat.kor" && v && typeof v === "object")
      return (v as { enabled: boolean }).enabled ? tc("yes") : tc("no");
    if (key === "mileage.rate" && v && typeof v === "object") {
      const cents = (v as { centsPerKm: number | null }).centsPerKm;
      return cents === null ? "—" : formatNumber(cents);
    }
    if (typeof v === "boolean") return v ? tc("yes") : tc("no");
    if (typeof v === "number") return formatNumber(v);
    if (Array.isArray(v)) return v.map((n) => formatNumber(Number(n))).join(" · ");
    if (typeof v === "string") return v;
    return needsInput(v) ? "—" : t("configured");
  }
  return (
    <div className="grid gap-6">
      <div className="max-w-[44em]">
        <h2 className="type-subtitle text-navy-ink">{t("title")}</h2>
        <p className="mt-2 text-text">{t("intro")}</p>
      </div>
      <Notice tone="warning">{t("advisorNote")}</Notice>
      <Notice tone="info">{t("comingSoon")}</Notice>
      <section
        className="rounded-lg border border-line bg-white px-5 pt-2 pb-1 sm:px-7"
        aria-labelledby="tax-settings"
      >
        <h3 id="tax-settings" className="sr-only">
          {t("title")}
        </h3>
        <Table>
          <THead>
            <Tr className="border-0">
              <Th>{t("settingKey")}</Th>
              <Th>{t("settingValue")}</Th>
            </Tr>
          </THead>
          <TBody>
            {keys.map((k) => {
              const value = stored.has(k) ? stored.get(k) : settingsDefaults[k];
              return (
                <Tr key={k} className="last:border-0">
                  <Td className="font-medium text-navy-ink">{t(`keys.${k.replace(".", "_")}`)}</Td>
                  <Td className="num">
                    {summary(k, value)}
                    {needsInput(value) ? (
                      <StatusBadge tone="warning" label={t("toFill")} className="ml-3" />
                    ) : null}
                  </Td>
                </Tr>
              );
            })}
          </TBody>
        </Table>
      </section>
      <section
        className="rounded-lg border border-line bg-white px-5 pt-2 pb-1 sm:px-7"
        aria-labelledby="tax-rules"
      >
        <h3 id="tax-rules" className="pt-4 type-subtitle text-[1.25rem] text-navy-ink">
          {t("rules")}
        </h3>
        <Table>
          <THead>
            <Tr className="border-0">
              <Th>{t("ruleCode")}</Th>
              <Th>{t("ruleState")}</Th>
              <Th numeric>{t("ruleReminders")}</Th>
            </Tr>
          </THead>
          <TBody>
            {sortedRules.map((r) => (
              <Tr key={r.code} className="last:border-0">
                <Td className="font-medium text-navy-ink">{ruleName(r.code)}</Td>
                <Td>
                  <StatusBadge
                    tone={r.enabled ? "ok" : "neutral"}
                    label={r.enabled ? tc("yes") : tc("no")}
                  />
                </Td>
                <Td numeric>{r.reminderOffsets.join(" · ")}</Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      </section>
    </div>
  );
}
