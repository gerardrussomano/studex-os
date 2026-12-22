import Link from "next/link";
import { EmptyState } from "@/components/brand/empty-state";
import { PageHeader } from "@/components/brand/page-header";
import { ActionButton } from "@/components/forms/action-button";
import { requireUser } from "@/lib/auth/session";
import { formatDateShort, formatTime } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { listNotifications } from "@/lib/notifications/service";
import { cn } from "@/lib/utils";
import { markReadAction } from "./actions";

export const generateMetadata = pageTitle("notifications.title");

export default async function NotificationsPage() {
  const user = await requireUser();
  const [{ t, locale }, rows] = await Promise.all([i18n(), listNotifications(user.id)]);
  const unread = rows.some((r) => !r.readAt);
  return (
    <>
      <PageHeader
        title={t("notifications.title")}
        actions={
          unread ? (
            <ActionButton action={markReadAction} input={{}}>
              {t("notifications.markAll")}
            </ActionButton>
          ) : null
        }
      />
      {rows.length ? (
        <ul className="border-t border-line">
          {rows.map((n) => (
            <li key={n.id} className="flex items-start gap-3 border-b border-line py-4">
              <span
                aria-hidden="true"
                className={cn(
                  "mt-2 size-[7px] shrink-0 rounded-full",
                  n.readAt ? "bg-line-strong" : "bg-sky",
                )}
              />
              <div className="min-w-0 flex-1">
                <Link
                  href={n.href ?? "/"}
                  className={cn(
                    "text-navy-ink underline-offset-4 hover:underline",
                    !n.readAt && "font-semibold",
                  )}
                >
                  {n.title}
                </Link>
                {n.readAt ? null : <span className="sr-only"> ({t("notifications.unread")})</span>}
                {n.body ? <p className="text-[0.95rem] text-text">{n.body}</p> : null}
                <p className="num text-sm text-muted">
                  {formatDateShort(n.createdAt, locale)}, {formatTime(n.createdAt)}
                </p>
              </div>
              {n.readAt ? null : (
                <ActionButton
                  action={markReadAction}
                  input={{ id: n.id }}
                  variant="quiet"
                  aria-label={`${t("notifications.markOne")}: ${n.title}`}
                >
                  {t("notifications.markOne")}
                </ActionButton>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title={t("notifications.emptyTitle")} body={t("notifications.emptyBody")} />
      )}
    </>
  );
}
