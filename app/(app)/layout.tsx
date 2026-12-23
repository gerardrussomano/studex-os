import { getTranslations } from "next-intl/server";
import { getTeam, requireUser } from "@/lib/auth/session";
import { Sidebar } from "@/components/layout/sidebar";
import { MobileNav } from "@/components/layout/mobile-nav";
import { NotificationBell } from "@/components/layout/bell";
import { unreadCount } from "@/lib/notifications/service";
import { projectOptions } from "@/lib/projects/service";
import { teamOptions } from "@/lib/ui/options";
import { TimerBar, TimerProvider } from "@/components/time/timer";
import { getTimer } from "@/lib/time/service";
import { QuickAdd } from "@/components/layout/quick-add";
import { ServiceWorker } from "@/components/layout/service-worker";
import { installable } from "@/lib/ui/installable";
import { StudexLogo } from "@/components/brand/logo";
import Link from "next/link";

export const metadata = installable;

/** Authenticated shell: navy-900 sidebar on desktop, top bar + bottom nav on phones. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const [t, unread, team, projects, timer] = await Promise.all([
    getTranslations(),
    unreadCount(user.id),
    getTeam(),
    projectOptions(),
    getTimer(user.id),
  ]);
  const running = timer
    ? {
        startedAt: timer.startedAt.getTime(),
        label:
          timer.notes ||
          timer.taskTitle ||
          timer.projectName ||
          t(`time.activities.${timer.activity}`),
      }
    : null;
  return (
    <TimerProvider timer={running}>
      <div className="flex min-h-dvh">
        <a
          href="#main"
          className="sr-only z-50 rounded-md bg-navy px-4 py-2 text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          {t("common.skipToContent")}
        </a>
        <Sidebar
          user={{ name: user.name, email: user.email, initials: user.initials }}
          shortcutEnabled={user.keyboardShortcuts}
          unread={unread}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-16 items-center justify-between border-b border-line bg-paper px-4 lg:hidden">
            <Link href="/" className="inline-flex" aria-label="Studex OS">
              <StudexLogo
                variant="navy"
                className="origin-left scale-90"
                placeholderLabel={t("common.placeholderLogo")}
              />
            </Link>
            <span className="flex items-center gap-2">
              <NotificationBell
                unread={unread}
                label={t("notifications.bell", { count: unread })}
              />
              <span
                role="img"
                aria-label={user.name ?? user.email}
                className="grid size-9 place-items-center rounded-full bg-navy text-[0.8rem] font-semibold text-white"
              >
                {user.initials}
              </span>
            </span>
          </header>
          <TimerBar />
          <main
            id="main"
            tabIndex={-1}
            className="mx-auto w-full max-w-[1200px] flex-1 px-4 pt-6 pb-32 outline-none sm:px-6 lg:px-10 lg:pt-10 lg:pb-16"
          >
            {children}
          </main>
        </div>
        <MobileNav />
        <ServiceWorker />
        <QuickAdd
          shortcutEnabled={user.keyboardShortcuts}
          userId={user.id}
          team={teamOptions(team)}
          projects={projects}
        />
      </div>
    </TimerProvider>
  );
}
