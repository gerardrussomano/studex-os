import { FeedCard } from "@/components/calendar/feed-card";
import { EntityForm } from "@/components/forms/entity-form";
import { requireUser } from "@/lib/auth/session";
import { currentFeed } from "@/lib/calendar/feeds";
import { FEED_LAYERS } from "@/lib/calendar/layers";
import { db } from "@/lib/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { channelPrefs, NOTIFICATION_TYPES } from "@/lib/notifications/types";
import { savePreferencesAction } from "./actions";
import { ProfileForm } from "./profile-form";

export const generateMetadata = pageTitle("settings.profile.title");

export default async function ProfilePage() {
  const user = await requireUser();
  const [{ t }, feed, [row]] = await Promise.all([
    i18n(),
    currentFeed(user.id),
    db.select().from(users).where(eq(users.id, user.id)),
  ]);
  const key = (n: string) => n.replace(".", "_");
  // Digests exist only as email.
  const digest = (n: string) => n.startsWith("digest.");
  return (
    <div className="grid gap-8">
      <h2 className="type-subtitle text-navy-ink">{t("settings.profile.title")}</h2>
      <ProfileForm
        defaults={{
          name: user.name ?? "",
          initials: user.initials,
          locale: user.locale,
          keyboardShortcuts: user.keyboardShortcuts,
        }}
        email={user.email}
      />
      <EntityForm
        action={savePreferencesAction}
        defaults={{
          hoursTargetOverride:
            row?.hoursTargetOverride === null ? "" : String(row?.hoursTargetOverride ?? ""),
          ...Object.fromEntries(
            NOTIFICATION_TYPES.flatMap((n) => {
              const p = channelPrefs(row?.notificationPrefs ?? null, n);
              return [
                [`${key(n)}_email`, p.email],
                [`${key(n)}_inApp`, p.inApp],
              ];
            }),
          ),
        }}
        sections={[
          {
            title: t("notifications.prefsTitle"),
            description: t("notifications.prefsBody"),
            fields: NOTIFICATION_TYPES.flatMap((n) => [
              {
                name: `${key(n)}_email`,
                label: t(`notifications.prefs.${key(n)}`, { channel: t("notifications.byEmail") }),
                type: "checkbox" as const,
                wide: digest(n),
              },
              ...(digest(n)
                ? []
                : [
                    {
                      name: `${key(n)}_inApp`,
                      label: t(`notifications.prefs.${key(n)}`, {
                        channel: t("notifications.inApp"),
                      }),
                      type: "checkbox" as const,
                    },
                  ]),
            ]),
          },
          {
            title: t("time.criterion"),
            fields: [
              {
                name: "hoursTargetOverride",
                label: t("time.myTarget"),
                type: "decimal",
                optional: true,
                help: t("time.myTargetHelp"),
              },
            ],
          },
        ]}
      />
      <FeedCard active={Boolean(feed)} initial={feed?.layers ?? FEED_LAYERS} />
    </div>
  );
}
