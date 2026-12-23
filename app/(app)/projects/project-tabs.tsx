import { LinkTabs } from "@/components/ui/link-tabs";
import { i18n } from "@/lib/i18n/server";

export async function ProjectsNav({ current }: { current: "/projects" | "/projects/templates" }) {
  const { t } = await i18n();
  return (
    <LinkTabs
      label={t("nav.projects")}
      current={current}
      items={[
        { href: "/projects", label: t("nav.projects") },
        { href: "/projects/templates", label: t("projects.templates.title") },
      ]}
    />
  );
}
