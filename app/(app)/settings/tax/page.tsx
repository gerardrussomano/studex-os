import { asc } from "drizzle-orm";
import { ActionButton } from "@/components/forms/action-button";
import { EntityForm, type FieldDef } from "@/components/forms/entity-form";
import { FormDialog } from "@/components/forms/form-dialog";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Notice, StatusBadge } from "@/components/ui/status";
import { taxRules } from "@/db/schema";
import { getTeam, requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatDateLong, formatMoney, formatNumber } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { moneyInput } from "@/lib/money";
import { getSetting } from "@/lib/settings";
import { ruleFormValues } from "@/lib/settings/tax-forms";
import { listAssessments, listOverrides } from "@/lib/settings/tax-service";
import { enumOptions, nameOf, teamOptions } from "@/lib/ui/options";
import {
  deleteAssessmentAction,
  deleteOverrideAction,
  saveAssessmentAction,
  saveGeneralAction,
  saveOverrideAction,
  saveRuleAction,
  saveVatAction,
} from "./actions";

export const generateMetadata = pageTitle("settings.tax.title");
const LANGS = ["es", "ca", "en", "nl"] as const;

export default async function TaxSettingsPage() {
  await requireUser();
  const [{ t, locale }, team, rules, overrides, assessments] = await Promise.all([
    i18n(),
    getTeam(),
    db.select().from(taxRules).orderBy(asc(taxRules.isOfficial), asc(taxRules.code)),
    listOverrides(),
    listAssessments(),
  ]);
  const [
    frequency,
    rates,
    kor,
    reverse,
    exempt,
    retention,
    hours,
    mileage,
    terms,
    overdue,
    official,
    student,
    shift,
    digest,
  ] = await Promise.all([
    getSetting("vat.filingFrequency"),
    getSetting("vat.rates"),
    getSetting("vat.kor"),
    getSetting("vat.reverseChargeText"),
    getSetting("vat.exemptText"),
    getSetting("retention.years"),
    getSetting("hours.targetPerYear"),
    getSetting("mileage.rate"),
    getSetting("invoices.paymentTermsDays"),
    getSetting("invoices.overdueReminderDays"),
    getSetting("reminders.officialOffsets"),
    getSetting("reminders.studentOffsets"),
    getSetting("taxCalendar.shiftToPreviousWorkingDay"),
    getSetting("digest.schedule"),
  ]);
  const f = (k: string) => t(`settings.tax.${k}`);
  const localized = (p: string, label: string): FieldDef[] =>
    LANGS.map((l) => ({
      name: `${p}_${l}`,
      label: `${label} (${t(`languages.${l}`)})`,
      optional: true,
    }));
  const texts = (p: string, v: Partial<Record<(typeof LANGS)[number], string>>) =>
    Object.fromEntries(LANGS.map((l) => [`${p}_${l}`, v[l] ?? ""]));
  const num = (name: string, label: string): FieldDef => ({ name, label, type: "decimal" });
  const months = Array.from({ length: 12 }, (_, i) => ({
    value: String(i + 1),
    label: t(`months.${i + 1}`),
  }));
  const monthDay = (m: string, d: string, label: string): FieldDef[] => [
    { name: d, label: `${label}: ${f("day")}`, type: "decimal" },
    { name: m, label: `${label}: ${f("month")}`, type: "select", options: months },
  ];
  const ruleFields: Record<string, FieldDef[]> = {
    vat_return: [
      { ...num("monthsAfter", f("fields.monthsAfter")), help: f("fields.monthsAfterHelp") },
      { ...num("day", f("fields.dayOfMonth")), help: f("fields.lastDayHelp") },
      ...monthDay("yearlyMonth", "yearlyDay", f("fields.yearlyReturn")),
      {
        name: "whenKor",
        label: f("fields.whenKor"),
        help: f("fields.whenKorHelp"),
        type: "checkbox",
        wide: true,
      },
    ],
    income_tax: [
      ...monthDay("opensMonth", "opensDay", f("fields.opens")),
      ...monthDay("dueMonth", "dueDay", f("fields.due")),
    ],
    income_tax_extension: monthDay("toMonth", "toDay", f("fields.extendedTo")),
    kor: [
      {
        ...num("applicationLeadDays", f("fields.korApply")),
        optional: true,
        help: f("fields.korHelp"),
      },
      {
        ...num("withdrawalLeadDays", f("fields.korWithdraw")),
        optional: true,
        help: f("fields.korHelp"),
      },
    ],
    internal_reconcile: [num("dayOfMonth", f("fields.dayOfMonth"))],
    internal_vat_prep: [num("daysBeforeVatDeadline", f("fields.daysBefore"))],
    internal_year_end: monthDay("month", "day", f("fields.due")),
  };
  const ruleSummary = (enabled: boolean, offsets: number[]) =>
    enabled ? t("settings.tax.remindersAt", { days: offsets.join(", ") || "—" }) : "";
  const assessmentFields: FieldDef[] = [
    { name: "year", label: f("fields.year"), type: "decimal" },
    {
      name: "taxType",
      label: f("fields.taxType"),
      type: "select",
      options: enumOptions(t, "settings.tax.taxTypes", ["income_tax", "zvw", "other"]),
    },
    {
      name: "userId",
      label: f("fields.person"),
      type: "select",
      emptyOption: t("common.both"),
      options: teamOptions(team),
    },
    { name: "reference", label: f("fields.reference"), optional: true },
    {
      name: "instalments",
      label: f("fields.instalments"),
      type: "rows",
      addLabel: f("fields.addInstalment"),
      newRow: { id: "", dueDate: "", amountCents: "" },
      fields: [
        { name: "dueDate", label: t("common.date"), type: "date" },
        { name: "amountCents", label: t("common.amount"), type: "money" },
      ],
    },
    { name: "note", label: t("crm.fields.notes"), type: "textarea", optional: true },
  ];
  return (
    <div className="grid gap-8">
      <div className="max-w-[44em]">
        <h2 className="type-subtitle text-navy-ink">{f("title")}</h2>
        <p className="mt-2 text-text">{f("intro")}</p>
      </div>
      <Notice tone="warning">{f("advisorNote")}</Notice>

      <EntityForm
        action={saveVatAction}
        defaults={{
          filingFrequency: frequency,
          standard: formatNumber(rates.standard_21 / 100, rates.standard_21 % 100 ? 2 : 0),
          reduced: formatNumber(rates.reduced_9 / 100, rates.reduced_9 % 100 ? 2 : 0),
          korEnabled: kor.enabled,
          korSince: kor.since ?? "",
          korUntil: kor.until ?? "",
          korThresholdCents: moneyInput(kor.thresholdCents),
          korWarnAt: String(kor.warnAtPercent),
          ...texts("kor", kor.exemptionText),
          ...texts("reverse", reverse),
          ...texts("exempt", exempt),
        }}
        sections={[
          {
            title: f("sections.vat"),
            fields: [
              {
                name: "filingFrequency",
                label: f("keys.vat_filingFrequency"),
                type: "select",
                options: ["monthly", "quarterly", "yearly"].map((v) => ({
                  value: v,
                  label: f(`freq_${v}`),
                })),
              },
              { ...num("standard", f("fields.standardRate")), suffix: "%" },
              { ...num("reduced", f("fields.reducedRate")), suffix: "%" },
            ],
          },
          {
            title: f("sections.kor"),
            description: f("korIntro"),
            fields: [
              { name: "korEnabled", label: f("fields.korEnabled"), type: "checkbox", wide: true },
              {
                name: "korSince",
                label: f("fields.korSince"),
                type: "date",
                optional: true,
                help: f("fields.korSinceHelp"),
              },
              {
                name: "korUntil",
                label: f("fields.korUntil"),
                type: "date",
                optional: true,
                help: f("fields.korUntilHelp"),
              },
              {
                name: "korThresholdCents",
                label: f("fields.korThreshold"),
                type: "money",
                optional: true,
                help: f("fields.korThresholdHelp"),
              },
              { ...num("korWarnAt", f("fields.korWarnAt")), suffix: "%" },
              ...localized("kor", f("fields.korText")),
            ],
          },
          {
            title: f("sections.texts"),
            description: f("textsIntro"),
            fields: [
              ...localized("reverse", f("fields.reverseText")),
              ...localized("exempt", f("fields.exemptText")),
            ],
          },
        ]}
      />

      <EntityForm
        action={saveGeneralAction}
        defaults={{
          retentionYears: String(retention),
          hoursTarget: String(hours),
          mileageCents: moneyInput(mileage.centsPerKm),
          paymentTermsDays: String(terms),
          overdueDays: overdue.join(", "),
          officialOffsets: official.join(", "),
          studentOffsets: student.join(", "),
          shift,
          dailyHour: String(digest.dailyHour),
          weeklyWeekday: String(digest.weeklyWeekday),
        }}
        sections={[
          {
            title: f("sections.general"),
            fields: [
              num("retentionYears", f("keys.retention_years")),
              num("hoursTarget", f("keys.hours_targetPerYear")),
              {
                name: "mileageCents",
                label: f("fields.mileage"),
                type: "money",
                optional: true,
                help: f("fields.mileageHelp"),
              },
              num("paymentTermsDays", f("keys.invoices_paymentTermsDays")),
              {
                name: "overdueDays",
                label: f("keys.invoices_overdueReminderDays"),
                help: t("common.commaSeparated"),
              },
              {
                name: "studentOffsets",
                label: f("keys.reminders_studentOffsets"),
                help: t("common.commaSeparated"),
              },
              {
                name: "officialOffsets",
                label: f("keys.reminders_officialOffsets"),
                help: f("fields.officialHelp"),
              },
              { ...num("dailyHour", f("fields.dailyHour")), help: f("fields.dailyHourHelp") },
              {
                name: "weeklyWeekday",
                label: f("fields.weeklyWeekday"),
                type: "select",
                options: [1, 2, 3, 4, 5, 6, 7].map((d) => ({
                  value: String(d),
                  label: t(`weekdaysLong.${d}`),
                })),
              },
              { name: "shift", label: f("fields.shift"), type: "checkbox" },
            ],
          },
        ]}
      />

      <Card>
        <CardHeader>
          <CardTitle>{f("rules")}</CardTitle>
        </CardHeader>
        <p className="mb-4 text-[0.95rem] text-text">{f("rulesIntro")}</p>
        <ul className="border-t border-line">
          {rules.map((r) => (
            <li
              key={r.code}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line py-3.5"
            >
              <div className="min-w-56 flex-1">
                <p className="font-medium text-navy-ink">{f(`ruleNames.${r.code}`)}</p>
                <p className="text-sm text-text">{ruleSummary(r.enabled, r.reminderOffsets)}</p>
              </div>
              <StatusBadge
                tone={r.enabled ? "ok" : "neutral"}
                label={r.enabled ? f("on") : f("off")}
              />
              <FormDialog
                key={`${r.code}-${r.updatedAt?.getTime()}`}
                trigger={t("common.edit")}
                triggerVariant="quiet"
                title={f(`ruleNames.${r.code}`)}
                action={saveRuleAction}
                hidden={{ code: r.code }}
                defaults={{
                  enabled: r.enabled,
                  reminderOffsets: r.reminderOffsets.join(", "),
                  ...ruleFormValues(r.code, r.params),
                }}
                sections={[
                  {
                    fields: [
                      { name: "enabled", label: f("ruleState"), type: "checkbox", wide: true },
                      ...(ruleFields[r.code] ?? []),
                      {
                        name: "reminderOffsets",
                        label: f("ruleReminders"),
                        help: t("common.commaSeparated"),
                        wide: true,
                      },
                    ],
                  },
                ]}
              />
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{f("overrides")}</CardTitle>
          <FormDialog
            trigger={f("addOverride")}
            title={f("addOverride")}
            action={saveOverrideAction}
            resetOnSuccess
            defaults={{ year: "", userId: "", dueDate: "", note: "" }}
            sections={[
              {
                fields: [
                  {
                    name: "year",
                    label: f("fields.taxYear"),
                    type: "decimal",
                    help: f("fields.taxYearHelp"),
                  },
                  {
                    name: "userId",
                    label: f("fields.person"),
                    type: "select",
                    emptyOption: t("common.both"),
                    options: teamOptions(team),
                  },
                  { name: "dueDate", label: f("fields.exactDate"), type: "date" },
                  { name: "note", label: t("crm.fields.notes"), optional: true },
                ],
              },
            ]}
          />
        </CardHeader>
        <p className="text-[0.95rem] text-text">{f("overridesIntro")}</p>
        {overrides.length ? (
          <ul className="mt-4 border-t border-line">
            {overrides.map((o) => (
              <li key={o.id} className="flex items-center gap-4 border-b border-line py-3">
                <span className="flex-1 text-navy-ink">
                  {o.year}: {formatDateLong(o.dueDate, locale)}
                  <span className="text-text">
                    {" "}
                    · {o.userId ? nameOf(team, o.userId) : t("common.both")}
                  </span>
                </span>
                <ActionButton action={deleteOverrideAction} input={{ id: o.id }} variant="quiet">
                  {t("common.delete")}
                </ActionButton>
              </li>
            ))}
          </ul>
        ) : null}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{f("assessments")}</CardTitle>
          <FormDialog
            trigger={f("addAssessment")}
            title={f("addAssessment")}
            action={saveAssessmentAction}
            hidden={{ id: "" }}
            resetOnSuccess
            defaults={{
              year: "",
              taxType: "income_tax",
              userId: "",
              reference: "",
              note: "",
              instalments: [{ id: "", dueDate: "", amountCents: "" }],
            }}
            sections={[{ fields: assessmentFields }]}
          />
        </CardHeader>
        <p className="text-[0.95rem] text-text">{f("assessmentsIntro")}</p>
        {assessments.length ? (
          <ul className="mt-4 border-t border-line">
            {assessments.map((a) => (
              <li
                key={a.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line py-3"
              >
                <span className="min-w-56 flex-1 text-navy-ink">
                  {f(`taxTypes.${a.taxType}`)} {a.year}
                  <span className="num block text-sm text-text">
                    {[
                      a.userId ? nameOf(team, a.userId) : t("common.both"),
                      t("settings.tax.instalmentCount", { count: a.instalments.length }),
                      a.totalCents !== null ? formatMoney(a.totalCents) : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <FormDialog
                  key={a.updatedAt?.getTime()}
                  trigger={t("common.edit")}
                  triggerVariant="quiet"
                  title={f("assessments")}
                  action={saveAssessmentAction}
                  hidden={{ id: a.id }}
                  defaults={{
                    year: String(a.year),
                    taxType: a.taxType,
                    userId: a.userId ?? "",
                    reference: a.reference ?? "",
                    note: a.note ?? "",
                    instalments: a.instalments.map((i) => ({
                      id: i.id,
                      dueDate: i.dueDate,
                      amountCents: moneyInput(i.amountCents),
                    })),
                  }}
                  sections={[{ fields: assessmentFields }]}
                />
                <ActionButton
                  action={deleteAssessmentAction}
                  input={{ id: a.id }}
                  variant="quiet"
                  confirm={f("deleteAssessment")}
                >
                  {t("common.delete")}
                </ActionButton>
              </li>
            ))}
          </ul>
        ) : null}
      </Card>
    </div>
  );
}
