import "server-only";
import { company } from "@/db/schema";
import { csvMoney, toCsv } from "@/lib/csv";
import { amsterdamParts } from "@/lib/dates";
import { db } from "@/lib/db";
import {
  formatDateLong,
  formatDateShort,
  formatMoney,
  formatNumber,
  type UiLocale,
} from "@/lib/format";
import type { AnyTranslator } from "@/lib/i18n/translator";
import { renderTableReport } from "@/lib/pdf/table-report";
import type { PdfBrand } from "@/lib/pdf/theme";
import { formatDuration } from "./calc";
import type { ReportGroup } from "./constants";
import type { TimeReport } from "./service";

/** The name of a group as shown: activities and months are translated, "no project" is said. */
export function groupLabel(
  t: AnyTranslator,
  group: ReportGroup,
  g: { key: string; label: string | null },
) {
  if (group === "activity") return t(`time.activities.${g.key}`);
  if (group === "month")
    return t("periods.month", {
      month: t(`months.${Number(g.key.slice(5))}`),
      year: g.key.slice(0, 4),
    });
  return g.label ?? t(group === "customer" ? "time.noCustomer" : "time.noProject");
}

/** One row per entry. Hours are rounded for reading; the minutes add up exactly. */
export function reportCsv(t: AnyTranslator, r: TimeReport): string {
  const f = (k: string) => t(`time.fields.${k}`);
  const time = (d: Date | null) => (d ? amsterdamParts(d).time : "");
  return toCsv([
    [
      t("common.date"),
      f("person"),
      f("customer"),
      f("project"),
      f("task"),
      f("activity"),
      f("start"),
      f("end"),
      f("hours"),
      f("minutes"),
      f("billable"),
      f("rate"),
      f("value"),
      t("time.invoiced"),
      f("comment"),
    ],
    ...[...r.entries]
      .reverse()
      .map((e) => [
        e.date,
        e.userName,
        e.customer,
        e.projectName,
        e.taskTitle,
        t(`time.activities.${e.activity}`),
        time(e.startAt),
        time(e.endAt),
        formatNumber(e.durationMinutes / 60, 2),
        e.durationMinutes,
        t(e.billable ? "common.yes" : "common.no"),
        csvMoney(e.billable ? e.rateCents : null),
        csvMoney(e.billable ? e.valueCents : null),
        t(e.invoiceLineId ? "common.yes" : "common.no"),
        e.notes,
      ]),
  ]);
}

export async function reportPdf(
  t: AnyTranslator,
  r: TimeReport,
  o: {
    group: ReportGroup;
    brand: PdfBrand;
    locale: UiLocale;
    title: string;
    today: string;
    /** The filters in words. */
    scope: string[];
  },
) {
  const [c] = await db.select().from(company);
  const f = (k: string) => t(`time.fields.${k}`);
  return renderTableReport({
    brand: o.brand,
    lang: o.locale,
    eyebrow: t("nav.time"),
    title: o.title,
    subtitle: [...o.scope, t("time.report.made", { date: formatDateLong(o.today, o.locale) })].join(
      " · ",
    ),
    tables: [
      {
        columns: [
          { label: t(`time.groups.${o.group}`), width: 4 },
          { label: f("hours"), width: 1.2, numeric: true },
          { label: f("billable"), width: 1.4, numeric: true },
          { label: f("value"), width: 1.5, numeric: true },
        ],
        rows: r.groups.map((g) => [
          groupLabel(t, o.group, g),
          formatDuration(g.minutes),
          formatDuration(g.billableMinutes),
          formatMoney(g.valueCents),
        ]),
        total: [
          t("time.sheet.total"),
          formatDuration(r.total.minutes),
          formatDuration(r.total.billableMinutes),
          formatMoney(r.total.valueCents),
        ],
      },
      {
        title: t("time.tabs.entries"),
        columns: [
          { label: t("common.date"), width: 1.3 },
          { label: f("person"), width: 1.6 },
          { label: f("work"), width: 4.5 },
          { label: f("hours"), width: 1, numeric: true },
        ],
        rows: [...r.entries]
          .reverse()
          .map((e) => [
            formatDateShort(e.date, o.locale),
            e.userName,
            [e.projectName ?? e.customer, t(`time.activities.${e.activity}`), e.notes]
              .filter(Boolean)
              .join(" · "),
            formatDuration(e.durationMinutes),
          ]),
      },
    ],
    footer: [c?.legalName, c?.kvkNumber ? `KvK ${c.kvkNumber}` : null].filter(Boolean).join(" · "),
    pageLabel: (page, pages) => t("common.pageOf", { page, pages }),
  });
}
