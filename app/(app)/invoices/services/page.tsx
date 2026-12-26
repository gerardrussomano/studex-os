import { EmptyState } from "@/components/brand/empty-state";
import { PageHeader } from "@/components/brand/page-header";
import { FormDialog } from "@/components/forms/form-dialog";
import type { FieldDef } from "@/components/forms/entity-form";
import { BrandFilter } from "@/components/layout/brand-filter";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/session";
import { getBrandFilter } from "@/lib/brand-filter";
import { listTradeNames } from "@/lib/company";
import { DOC_LOCALES } from "@/lib/crm/constants";
import { formatMoney } from "@/lib/format";
import { localText } from "@/lib/i18n/local-text";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { moneyInput } from "@/lib/money";
import { SERVICE_KINDS, SERVICE_UNITS } from "@/lib/services/constants";
import { listServices } from "@/lib/services/service";
import { enumOptions } from "@/lib/ui/options";
import { VAT_CODES } from "@/lib/vat";
import { saveServiceAction } from "../actions";
import { InvoiceTabs } from "../invoice-tabs";

export const generateMetadata = pageTitle("invoices.tabs.services");

export default async function ServicesPage() {
  await requireUser();
  const [{ t, locale }, brand, names, all] = await Promise.all([
    i18n(),
    getBrandFilter(),
    listTradeNames(),
    listServices(),
  ]);
  const rows = all.filter((r) => brand === "all" || r.brand === brand);
  const f = (k: string) => t(`invoices.fields.${k}`);
  const texts = (kind: "name" | "description" | "includes" | "excludes"): FieldDef[] =>
    DOC_LOCALES.map((l) => ({
      name: `${kind}_${l}`,
      label: `${f(kind === "name" ? "serviceName" : "description")} (${t(`languages.${l}`)})`,
      optional: kind !== "name" || l !== "es",
      type: kind === "name" ? "text" : "textarea",
      wide: kind !== "name",
    }));
  const dialog = (s?: (typeof rows)[number]["service"]) => (
    <FormDialog
      trigger={t(s ? "common.edit" : "invoices.newService")}
      triggerVariant={s ? "quiet" : "primary"}
      title={t(s ? "invoices.editService" : "invoices.newService")}
      description={t("invoices.serviceHelp")}
      action={saveServiceAction}
      hidden={{ id: s?.id }}
      resetOnSuccess={!s}
      defaults={{
        tradeNameId: s?.tradeNameId ?? names.find((n) => n.brand === brand)?.id ?? names[0]?.id,
        kind: s?.kind ?? "service",
        unit: s?.unit ?? "fixed",
        priceCents: s ? moneyInput(s.priceCents) : "",
        vatCode: s?.vatCode ?? "standard_21",
        active: s?.active ?? true,
        priceIncludesVat: s?.priceIncludesVat ?? false,
        ...Object.fromEntries(
          DOC_LOCALES.flatMap((l) => [
            [`name_${l}`, s?.name[l] ?? ""],
            [`description_${l}`, s?.description[l] ?? ""],
            [`includes_${l}`, s?.includes[l] ?? ""],
            [`excludes_${l}`, s?.excludes[l] ?? ""],
          ]),
        ),
      }}
      sections={[
        {
          fields: [
            ...texts("name"),
            {
              name: "tradeNameId",
              label: f("tradeName"),
              type: "select",
              options: names.map((n) => ({ value: n.id, label: n.name })),
            },
            {
              name: "kind",
              label: f("kind"),
              type: "select",
              options: enumOptions(t, "invoices.kinds", SERVICE_KINDS),
            },
            { name: "priceCents", label: f("servicePrice"), type: "money" },
            {
              name: "unit",
              label: f("unit"),
              type: "select",
              options: enumOptions(t, "invoices.units", SERVICE_UNITS),
            },
            {
              name: "vatCode",
              label: f("vat"),
              type: "select",
              options: enumOptions(t, "vatCodes", VAT_CODES),
            },
            { name: "priceIncludesVat", label: t("invoices.servicePriceIncl"), type: "checkbox" },
            { name: "active", label: t("invoices.serviceActive"), type: "checkbox" },
            ...texts("description"),
            ...texts("includes"),
            ...texts("excludes"),
          ],
        },
      ]}
    />
  );
  return (
    <>
      <PageHeader title={t("nav.invoices")} lead={t("invoices.servicesLead")} actions={dialog()} />
      <InvoiceTabs current="/invoices/services" />
      <div className="mb-6">
        <BrandFilter value={brand} />
      </div>
      {rows.length ? (
        <Table>
          <THead>
            <Tr>
              <Th>{t("invoices.fields.service")}</Th>
              <Th className="hidden md:table-cell">{f("vat")}</Th>
              <Th numeric>{f("servicePrice")}</Th>
              <Th className="hidden sm:table-cell">
                <span className="sr-only">{t("common.edit")}</span>
              </Th>
            </Tr>
          </THead>
          <TBody>
            {rows.map(({ service: s, tradeName }) => (
              <Tr key={s.id}>
                <Td>
                  <span className="font-medium text-navy-ink">{localText(s.name, locale)}</span>
                  <span className="block text-sm">
                    {[
                      tradeName,
                      t(`invoices.kinds.${s.kind}`),
                      s.active ? null : t("invoices.notOffered"),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  <span className="-ml-3 flex sm:hidden">{dialog(s)}</span>
                </Td>
                <Td className="hidden md:table-cell">{t(`vatCodes.${s.vatCode}`)}</Td>
                <Td numeric>
                  {formatMoney(s.priceCents)}
                  {s.unit === "fixed" ? "" : ` / ${t(`invoices.perUnit.${s.unit}`)}`}
                  <span className="block text-sm text-muted">
                    {t(s.priceIncludesVat ? "invoices.inclVat" : "invoices.exclVat")}
                  </span>
                </Td>
                <Td className="hidden text-right sm:table-cell">{dialog(s)}</Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      ) : (
        <EmptyState title={t("invoices.noServices")} body={t("invoices.noServicesBody")} />
      )}
    </>
  );
}
