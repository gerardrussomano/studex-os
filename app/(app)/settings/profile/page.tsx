import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth/session";
import { ProfileForm } from "./profile-form";

export async function generateMetadata() {
  const t = await getTranslations("settings.profile");
  return { title: t("title") };
}

export default async function ProfilePage() {
  const user = await requireUser();
  const t = await getTranslations("settings.profile");
  return (
    <div className="grid gap-6">
      <h2 className="type-subtitle text-navy-ink">{t("title")}</h2>
      <ProfileForm
        defaults={{
          name: user.name ?? "",
          initials: user.initials,
          locale: user.locale,
          keyboardShortcuts: user.keyboardShortcuts,
        }}
        email={user.email}
      />
    </div>
  );
}
