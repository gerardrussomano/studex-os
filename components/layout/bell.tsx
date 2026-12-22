import { Bell } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

/** Link to the notifications page with the unread count. */
export function NotificationBell({
  label,
  unread,
  dark,
}: {
  label: string;
  unread: number;
  dark?: boolean;
}) {
  return (
    <Link
      href="/notifications"
      aria-label={label}
      className={cn(
        "relative grid size-10 shrink-0 place-items-center rounded-md",
        dark
          ? "text-on-dark hover:bg-navy hover:text-white focus-visible:outline-sky"
          : "text-navy-ink",
      )}
    >
      <Bell className="size-5" aria-hidden="true" />
      {unread ? (
        <span
          aria-hidden="true"
          className={cn(
            "num absolute top-0.5 right-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[0.68rem] font-semibold",
            dark ? "bg-white text-navy-ink" : "bg-navy text-white",
          )}
        >
          {unread > 99 ? "99+" : unread}
        </span>
      ) : null}
    </Link>
  );
}
