import { ActionButton } from "@/components/forms/action-button";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { i18n } from "@/lib/i18n/server";
import { anonymiseAction } from "../../settings/data/actions";

/** The person's rights under the GDPR: a copy of their data, and removing it. */
export async function PrivacyCard({ id, name }: { id: string; name: string }) {
  const { t } = await i18n();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("privacy.title")}</CardTitle>
      </CardHeader>
      <p className="mb-5">{t("privacy.body")}</p>
      <div className="flex flex-wrap gap-3">
        <Button asChild variant="ghost" size="sm">
          <a href={`/api/export/person/${id}`}>{t("privacy.export")}</a>
        </Button>
        <ActionButton
          action={anonymiseAction}
          input={{ id }}
          variant="danger"
          confirmTitle={t("privacy.confirmTitle", { name })}
          confirm={t("privacy.confirm")}
        >
          {t("privacy.anonymise")}
        </ActionButton>
      </div>
    </Card>
  );
}
