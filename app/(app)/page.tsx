import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth/session";
import { getCompany } from "@/lib/company";
import { missingInvoiceFields } from "@/lib/company/completeness";
import { getBrandFilter } from "@/lib/brand-filter";
import { PageHeader } from "@/components/brand/page-header";
import { EmptyState } from "@/components/brand/empty-state";
import { Eyebrow } from "@/components/brand/eyebrow";
import { ArrowIcon } from "@/components/brand/arrow-icon";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/status";
import { BrandFilter } from "@/components/layout/brand-filter";
import Link from "next/link";

export default async function DashboardPage() {
  const user = await requireUser();
  const [t, company, brand] = await Promise.all([
    getTranslations("dashboard"),
    getCompany(),
    getBrandFilter(),
  ]);
  const missing = missingInvoiceFields(company);
  const firstName = user.name?.split(" ")[0];

  return (
    <>
      <PageHeader
        eyebrow={t("eyebrow")}
        title={firstName ? t("title", { name: firstName }) : t("titleNoName")}
      />
      <div className="mb-8">
        <BrandFilter value={brand} />
      </div>

      {missing.length ? (
        <Notice tone="warning" title={t("setupTitle")} className="mb-8">
          <p>{t("setupBody")}</p>
          <div className="mt-3">
            <Button asChild size="sm">
              <Link href="/settings/company">
                {t("setupAction")} <ArrowIcon />
              </Link>
            </Button>
          </div>
        </Notice>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section aria-labelledby="next-deadline">
          <Eyebrow id="next-deadline" className="mb-3">
            {t("nextDeadline")}
          </Eyebrow>
          <EmptyState title={t("noDeadlineTitle")} body={t("noDeadlineBody")} />
        </section>
        <div className="grid gap-6 sm:grid-cols-2">
          {(["tasks", "money", "hours", "pipeline"] as const).map((k) => (
            <Card key={k}>
              <CardHeader className="mb-2">
                <CardTitle>{t(`sections.${k}`)}</CardTitle>
              </CardHeader>
              <p className="text-[0.95rem] text-muted">{t(`empty.${k}`)}</p>
            </Card>
          ))}
        </div>
      </div>
    </>
  );
}
