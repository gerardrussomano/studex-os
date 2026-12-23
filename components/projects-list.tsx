import Link from "next/link";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { i18n } from "@/lib/i18n/server";
import { listProjects } from "@/lib/projects/service";

/** The projects of one customer, on its page. */
export async function CustomerProjects(filter: {
  customerContactId?: string;
  customerOrganisationId?: string;
}) {
  const [{ t }, projects] = await Promise.all([i18n(), listProjects(filter)]);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("nav.projects")}</CardTitle>
      </CardHeader>
      {projects.rows.length ? (
        <ul className="border-t border-line">
          {projects.rows.map((p) => (
            <li
              key={p.id}
              className="flex items-center justify-between gap-4 border-b border-line py-3"
            >
              <Link
                href={`/projects/${p.id}`}
                className="font-medium text-navy-ink underline-offset-4 hover:underline"
              >
                {p.name}
              </Link>
              <span className="text-sm text-text">{t(`projects.statuses.${p.status}`)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[0.95rem] text-muted">{t("crm.noProjects")}</p>
      )}
    </Card>
  );
}
