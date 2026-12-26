import { getTranslations } from "next-intl/server";
import { requireUser, getTeam } from "@/lib/auth/session";
import { getCompany } from "@/lib/company";
import { missingInvoiceFields } from "@/lib/company/completeness";
import { Notice } from "@/components/ui/status";
import { CompanyForm } from "./company-form";

export async function generateMetadata() {
  const t = await getTranslations("settings.company");
  return { title: t("title") };
}

export default async function CompanySettingsPage() {
  await requireUser();
  const [t, company, team] = await Promise.all([
    getTranslations("settings.company"),
    getCompany(),
    getTeam(),
  ]);
  const missing = missingInvoiceFields(company);
  return (
    <div className="grid gap-6">
      <div className="max-w-[44em]">
        <h2 className="type-subtitle text-navy-ink">{t("title")}</h2>
        <p className="mt-2 text-text">{t("intro")}</p>
      </div>
      {missing.length ? (
        <Notice tone="warning">
          {t("missingForInvoices", { fields: missing.map((f) => t(f)).join(", ") })}
        </Notice>
      ) : (
        <Notice tone="ok">{t("complete")}</Notice>
      )}
      <CompanyForm
        team={team.map((m) => ({ id: m.id, label: m.name ?? m.email }))}
        defaults={{
          legalName: company?.legalName ?? "",
          legalForm: company?.legalForm ?? "eenmanszaak",
          soleProprietorUserId: company?.soleProprietorUserId ?? "",
          kvkNumber: company?.kvkNumber ?? "",
          vatNumber: company?.vatNumber ?? "",
          vatNumberPending: Boolean(company?.vatNumberPendingBy),
          addressLine1: company?.addressLine1 ?? "",
          addressLine2: company?.addressLine2 ?? "",
          postalCode: company?.postalCode ?? "",
          city: company?.city ?? "",
          country: company?.country ?? "NL",
          iban: company?.iban ?? "",
          bic: company?.bic ?? "",
          email: company?.email ?? "",
          phone: company?.phone ?? "",
          website: company?.website ?? "",
          startDate: company?.startDate ?? "",
        }}
      />
    </div>
  );
}
