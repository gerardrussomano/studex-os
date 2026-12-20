import { getTranslations } from "next-intl/server";
import { ModulePlaceholder } from "@/components/layout/module-placeholder";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("documents") };
}

export default function Page() {
  return <ModulePlaceholder module="documents" />;
}
