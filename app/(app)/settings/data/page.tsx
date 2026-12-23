import { ArrowLink } from "@/components/brand/arrow-link";
import { ActionButton } from "@/components/forms/action-button";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Pagination } from "@/components/ui/param-controls";
import { requireUser } from "@/lib/auth/session";
import { fullName } from "@/lib/crm/name";
import { formatDateLong } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { deletedContacts } from "@/lib/privacy/anonymise";
import { erasuresDue } from "@/lib/privacy/retention";
import { pageParam, type Params, readParams } from "@/lib/ui/options";
import { anonymiseAction } from "./actions";

export const generateMetadata = pageTitle("settings.nav.data");

export default async function DataPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireUser();
  const p = await readParams(searchParams);
  const [{ t, locale }, deleted, due] = await Promise.all([
    i18n(),
    deletedContacts(pageParam(p.page)),
    erasuresDue(),
  ]);
  return (
    <div className="grid max-w-[52rem] gap-6">
      <Card>
        <CardHeader>
          <CardTitle>{t("settings.data.exportTitle")}</CardTitle>
        </CardHeader>
        <p className="mb-5">{t("settings.data.exportBody")}</p>
        <Button asChild>
          <a href="/api/export/all">{t("settings.data.export")}</a>
        </Button>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("settings.data.dueTitle")}</CardTitle>
        </CardHeader>
        <p className="mb-5">{t("settings.data.dueBody")}</p>
        {due.length ? (
          <ul className="border-t border-line">
            {due.map((c) => (
              <li key={c.id} className="border-b border-line py-3">
                {c.deletedAt ? (
                  <p className="font-medium text-navy-ink">{fullName(c)}</p>
                ) : (
                  <ArrowLink href={`/contacts/${c.id}`}>{fullName(c)}</ArrowLink>
                )}
                <p className="text-sm">
                  {t("settings.data.dueOn", { date: formatDateLong(c.eraseOn, locale) })}
                </p>
                {c.held ? <p className="text-sm">{t("settings.data.dueHeld")}</p> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="font-medium text-navy-ink">{t("settings.data.dueNone")}</p>
        )}
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("settings.data.deletedTitle")}</CardTitle>
        </CardHeader>
        <p className="mb-5">{t("settings.data.deletedBody")}</p>
        {deleted.rows.length ? (
          <>
            <ul className="border-t border-line">
              {deleted.rows.map((c) => (
                <li
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3"
                >
                  <div>
                    <p className="font-medium text-navy-ink">{fullName(c)}</p>
                    <p className="text-sm">
                      {t("settings.data.deletedOn", { date: formatDateLong(c.deletedAt!, locale) })}
                    </p>
                  </div>
                  <div className="flex gap-3">
                    <Button asChild variant="ghost" size="sm">
                      <a href={`/api/export/person/${c.id}`}>{t("privacy.export")}</a>
                    </Button>
                    <ActionButton
                      action={anonymiseAction}
                      input={{ id: c.id }}
                      variant="danger"
                      confirmTitle={t("privacy.confirmTitle", { name: fullName(c) })}
                      confirm={t("privacy.confirm")}
                    >
                      {t("privacy.anonymise")}
                    </ActionButton>
                  </div>
                </li>
              ))}
            </ul>
            <Pagination page={deleted.page} pages={deleted.pages} />
          </>
        ) : (
          <p className="font-medium text-navy-ink">{t("settings.data.noneDeleted")}</p>
        )}
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("subprocessors.title")}</CardTitle>
        </CardHeader>
        <p className="mb-5">{t("settings.data.processorsBody")}</p>
        <ArrowLink href="/legal/subprocessors">{t("settings.data.processorsLink")}</ArrowLink>
      </Card>
    </div>
  );
}
