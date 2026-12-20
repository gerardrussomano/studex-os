import { getTranslations } from "next-intl/server";
import { asc } from "drizzle-orm";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { settings, taxRules } from "@/db/schema";
import { settingsDefaults, type SettingKey } from "@/lib/settings/schema";
import { Notice, StatusBadge } from "@/components/ui/status";
import { Table, TBody, THead, Td, Th, Tr } from "@/components/ui/table";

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
  const [rows, rules] = await Promise.all([
    db.select().from(settings),
    db.select().from(taxRules).orderBy(asc(taxRules.code)),
  ]);
  const stored = new Map(rows.map((r) => [r.key, r.value]));
  const keys = Object.keys(settingsDefaults) as SettingKey[];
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
            {keys.map((k) => (
              <Tr key={k} className="last:border-0">
                <Td className="font-medium text-navy-ink">{k}</Td>
                <Td className="num text-sm break-all">
                  {stored.has(k)
                    ? JSON.stringify(stored.get(k))
                    : JSON.stringify(settingsDefaults[k])}
                  {JSON.stringify(stored.get(k) ?? settingsDefaults[k]).includes("null") ? (
                    <StatusBadge tone="warning" label={t("toFill")} className="ml-3" />
                  ) : null}
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      </section>
      <section
        className="rounded-lg border border-line bg-white px-5 pt-2 pb-1 sm:px-7"
        aria-labelledby="tax-rules"
      >
        <h3 id="tax-rules" className="pt-4 type-heading-sans text-navy-ink">
          {t("rules")}
        </h3>
        <Table>
          <THead>
            <Tr className="border-0">
              <Th>{t("ruleCode")}</Th>
              <Th>{t("ruleState")}</Th>
              <Th className="hidden md:table-cell">{t("ruleParams")}</Th>
              <Th numeric>{t("ruleReminders")}</Th>
            </Tr>
          </THead>
          <TBody>
            {rules.map((r) => (
              <Tr key={r.code} className="last:border-0">
                <Td className="font-medium text-navy-ink">{r.code}</Td>
                <Td>
                  <StatusBadge
                    tone={r.enabled ? "ok" : "neutral"}
                    label={r.enabled ? tc("yes") : tc("no")}
                  />
                </Td>
                <Td className="num hidden text-sm break-all md:table-cell">
                  {JSON.stringify(r.params)}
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
