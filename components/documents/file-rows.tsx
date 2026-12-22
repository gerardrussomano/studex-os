import { FileText, ImageIcon } from "lucide-react";
import Link from "next/link";
import type { FileRow } from "@/lib/documents/service";
import { formatDateShort, formatNumber } from "@/lib/format";

/** Files as open rows; each opens its own page with preview, versions and tags. */
export function FileRows({ files }: { files: FileRow[] }) {
  return (
    <ul className="border-t border-line">
      {files.map((f) => {
        const Icon = f.contentType.startsWith("image/") ? ImageIcon : FileText;
        return (
          <li key={f.id} className="flex items-start gap-3 border-b border-line py-3.5">
            <Icon className="mt-1 size-4 shrink-0 text-sky-ink" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <Link
                href={`/documents/files/${f.id}`}
                className="block truncate font-medium text-navy-ink underline-offset-4 hover:underline"
              >
                {f.originalName}
              </Link>
              {f.tags.length ? <p className="text-sm text-text">{f.tags.join(", ")}</p> : null}
            </div>
            <p className="num shrink-0 text-right text-sm text-text">
              {formatDateShort(f.createdAt)}
              <span className="block">
                {formatNumber(Math.max(1, Math.round(f.sizeBytes / 1000)))} kB
              </span>
            </p>
          </li>
        );
      })}
    </ul>
  );
}
