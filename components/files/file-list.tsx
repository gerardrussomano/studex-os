import { FileText, ImageIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { files } from "@/db/schema";
import { ActionButton } from "@/components/forms/action-button";
import { removeFileAction } from "@/app/(app)/documents/actions";
import { formatDateShort, formatNumber } from "@/lib/format";

/** Attachments of a record: open, download and (where allowed) remove. */
export async function FileList({
  items,
  removable = true,
}: {
  items: (typeof files.$inferSelect)[];
  removable?: boolean;
}) {
  const t = await getTranslations("files");
  if (!items.length) return <p className="text-[0.95rem] text-muted">{t("none")}</p>;
  return (
    <ul className="border-t border-line">
      {items.map((f) => {
        const Icon = f.contentType.startsWith("image/") ? ImageIcon : FileText;
        return (
          <li key={f.id} className="flex items-center gap-3 border-b border-line py-3">
            <Icon className="size-4 text-sky-ink" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <a
                href={`/api/files/${f.id}`}
                target="_blank"
                rel="noopener"
                className="block truncate font-medium text-navy-ink underline-offset-4 hover:underline"
              >
                {f.originalName}
              </a>
              <span className="num block text-sm text-muted">
                {formatDateShort(f.createdAt)} ·{" "}
                {formatNumber(Math.max(1, Math.round(f.sizeBytes / 1000)))} kB
                {f.currentVersion > 1 ? ` · ${t("version", { n: f.currentVersion })}` : ""}
              </span>
            </span>
            {removable ? (
              <ActionButton
                action={removeFileAction}
                input={{ id: f.id }}
                variant="quiet"
                confirm={t("removeConfirm", { name: f.originalName })}
              >
                {t("remove")}
              </ActionButton>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
