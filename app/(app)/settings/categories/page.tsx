import { saveCategoryAction } from "@/app/(app)/book/actions";
import { FormDialog } from "@/components/forms/form-dialog";
import { CardHeader, CardTitle } from "@/components/ui/card";
import { Card } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/session";
import { listCategories } from "@/lib/book/expenses";
import { localText } from "@/lib/i18n/local-text";
import { i18n, pageTitle } from "@/lib/i18n/server";

export const generateMetadata = pageTitle("settings.nav.categories");

export default async function CategoriesPage() {
  await requireUser();
  const [{ t, locale }, categories] = await Promise.all([i18n(), listCategories()]);
  const dialog = (c?: (typeof categories)[number]) => (
    <FormDialog
      trigger={t(c ? "common.edit" : "book.newCategory")}
      triggerVariant={c ? "quiet" : "ghost"}
      title={t(c ? "book.editCategory" : "book.newCategory")}
      action={saveCategoryAction}
      hidden={{ id: c?.id }}
      resetOnSuccess={!c}
      defaults={{
        es: c?.name.es ?? "",
        ca: c?.name.ca ?? "",
        en: c?.name.en ?? "",
        active: c?.active ?? true,
      }}
      sections={[
        {
          fields: [
            { name: "es", label: t("languages.es") },
            { name: "ca", label: t("languages.ca"), optional: true },
            { name: "en", label: t("languages.en"), optional: true },
            { name: "active", label: t("book.categoryActive"), type: "checkbox", wide: true },
          ],
        },
      ]}
    />
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("settings.nav.categories")}</CardTitle>
        {dialog()}
      </CardHeader>
      <p className="mb-4 max-w-[44em] text-[0.95rem] text-text">{t("book.categoriesHelp")}</p>
      <ul className="border-t border-line">
        {categories.map((c) => (
          <li key={c.id} className="flex items-center gap-3 border-b border-line py-2">
            <span className="flex-1 text-navy-ink">
              {localText(c.name, locale)}
              {c.active ? "" : <span className="text-text"> · {t("common.inactive")}</span>}
            </span>
            {dialog(c)}
          </li>
        ))}
      </ul>
    </Card>
  );
}
