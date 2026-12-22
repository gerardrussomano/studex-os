import Link from "next/link";
import type { ComponentProps } from "react";
import { EmptyState } from "@/components/brand/empty-state";
import { PageHeader } from "@/components/brand/page-header";
import { StatNumber } from "@/components/brand/stat-number";
import { ActionButton } from "@/components/forms/action-button";
import { FormDialog } from "@/components/forms/form-dialog";
import type { Button } from "@/components/ui/button";
import { ParamSelect } from "@/components/ui/param-controls";
import { PeriodPicker } from "@/components/ui/period-picker";
import { Notice } from "@/components/ui/status";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { getTeam, requireUser } from "@/lib/auth/session";
import { listMileage } from "@/lib/book/mileage";
import { formatDateShort, formatMoney, formatNumber, todayInAmsterdam } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { resolvePeriod } from "@/lib/period";
import { periodTitle } from "@/lib/period-title";
import { projectOptions } from "@/lib/projects/service";
import { getSetting } from "@/lib/settings";
import { type Params, teamOptions, readParams } from "@/lib/ui/options";
import { isUuid } from "@/lib/utils";
import { deleteMileageAction, saveMileageAction } from "../actions";
import { BookTabs } from "../book-tabs";

export const generateMetadata = pageTitle("book.tabs.mileage");
type Trip = Awaited<ReturnType<typeof listMileage>>[number];

export default async function MileagePage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireUser();
  const p = await readParams(searchParams);
  const [{ t, locale }, team, projects, rate] = await Promise.all([
    i18n(),
    getTeam(),
    projectOptions(),
    getSetting("mileage.rate"),
  ]);
  const today = todayInAmsterdam();
  const period = resolvePeriod(p, today, "year");
  const userId = isUuid(p.user ?? "") ? p.user : undefined;
  const trips = await listMileage({ from: period.from, to: period.to, userId });
  const f = (k: string) => t(`book.fields.${k}`);
  const dialog = (trip?: Trip, variant: ComponentProps<typeof Button>["variant"] = "ghost") => (
    <FormDialog
      trigger={trip ? t("common.edit") : t("book.newTrip")}
      triggerVariant={variant}
      title={t(trip ? "book.editTrip" : "book.newTrip")}
      action={saveMileageAction}
      hidden={{ id: trip?.id }}
      resetOnSuccess={!trip}
      defaults={{
        userId: trip?.userId ?? user.id,
        date: trip?.date ?? today,
        fromLocation: trip?.fromLocation ?? "",
        toLocation: trip?.toLocation ?? "",
        km: trip ? trip.km.replace(".", ",") : "",
        roundTrip: false,
        purpose: trip?.purpose ?? "",
        projectId: trip?.projectId ?? "",
      }}
      sections={[
        {
          fields: [
            { name: "date", label: t("common.date"), type: "date" },
            { name: "userId", label: f("person"), type: "select", options: teamOptions(team) },
            { name: "fromLocation", label: f("from") },
            { name: "toLocation", label: f("to") },
            { name: "km", label: f("km"), type: "decimal", suffix: "km" },
            ...(trip
              ? []
              : [{ name: "roundTrip", label: f("roundTrip"), type: "checkbox" as const }]),
            { name: "purpose", label: f("purpose"), wide: true },
            {
              name: "projectId",
              label: f("project"),
              type: "select",
              optional: true,
              emptyOption: t("common.none"),
              options: projects,
              wide: true,
            },
          ],
        },
      ]}
    />
  );
  const actions = (m: Trip) => (
    <>
      {dialog(m, "quiet")}
      <ActionButton
        action={deleteMileageAction}
        input={{ id: m.id }}
        variant="quiet"
        confirm={t("book.deleteTripConfirm")}
      >
        {t("common.delete")}
      </ActionButton>
    </>
  );
  return (
    <>
      <PageHeader
        title={t("nav.book")}
        actions={rate.centsPerKm === null ? null : dialog(undefined, "primary")}
      />
      <BookTabs current="/book/mileage" />
      {rate.centsPerKm === null ? (
        <Notice tone="warning" className="mb-8">
          {t("book.errors.noMileageRate")}{" "}
          <Link href="/settings/tax" className="underline">
            {t("book.setRate")}
          </Link>
        </Notice>
      ) : null}
      <div className="mb-8 grid gap-4">
        <PeriodPicker period={period} title={periodTitle(t, period, locale)} today={today} />
        <div>
          <ParamSelect
            name="user"
            label={f("person")}
            value={userId ?? ""}
            emptyLabel={t("common.both")}
            options={teamOptions(team)}
          />
        </div>
      </div>
      {trips.length ? (
        <>
          <div className="mb-6 grid gap-6 sm:grid-cols-2">
            <StatNumber
              value={`${formatNumber(
                trips.reduce((n, m) => n + Number(m.km), 0),
                1,
              )} km`}
              label={t("book.totalKm")}
            />
            <StatNumber
              value={formatMoney(trips.reduce((n, m) => n + m.amountCents, 0))}
              label={t("book.totalMileage")}
            />
          </div>
          <Table>
            <THead>
              <Tr>
                <Th>{t("common.date")}</Th>
                <Th>{t("book.trip")}</Th>
                <Th className="hidden md:table-cell">{f("person")}</Th>
                <Th numeric>km</Th>
                <Th numeric className="hidden sm:table-cell">
                  {f("amount")}
                </Th>
                <Th className="hidden sm:table-cell">
                  <span className="sr-only">{t("common.edit")}</span>
                </Th>
              </Tr>
            </THead>
            <TBody>
              {trips.map((m) => (
                <Tr key={m.id}>
                  <Td className="num whitespace-nowrap">{formatDateShort(m.date, locale)}</Td>
                  <Td>
                    <span className="font-medium text-navy-ink">
                      {m.fromLocation} – {m.toLocation}
                    </span>
                    <span className="block text-sm">
                      {[m.purpose, m.projectName].filter(Boolean).join(" · ")}
                    </span>
                    <span className="block text-sm md:hidden">{m.userName}</span>
                    <span className="-ml-3 flex sm:hidden">{actions(m)}</span>
                  </Td>
                  <Td className="hidden md:table-cell">{m.userName}</Td>
                  <Td numeric>{formatNumber(Number(m.km), 1)}</Td>
                  <Td numeric className="hidden sm:table-cell">
                    {formatMoney(m.amountCents)}
                  </Td>
                  <Td className="hidden text-right whitespace-nowrap sm:table-cell">
                    {actions(m)}
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        </>
      ) : (
        <EmptyState title={t("book.mileageEmpty")} body={t("book.mileageEmptyBody")} />
      )}
    </>
  );
}
