import { getTranslations } from "next-intl/server";
import { ServiceWorker } from "@/components/layout/service-worker";
import { installable } from "@/lib/ui/installable";
import { StudexLogo } from "@/components/brand/logo";

export const metadata = installable;

/** Sign-in frame: navy-900 editorial panel on desktop, paper ground with the form. */
export default async function LoginLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations();
  return (
    <div className="grid min-h-dvh lg:grid-cols-[5fr_7fr]">
      <ServiceWorker />
      <aside className="hidden flex-col justify-between bg-navy-900 p-12 text-on-dark lg:flex">
        <StudexLogo variant="white" placeholderLabel={t("common.placeholderLogo")} />
        <div>
          <p className="type-eyebrow text-sky">Studex OS</p>
          <p className="mt-4 max-w-[16em] font-serif text-[2.4rem] leading-[1.1] tracking-[-0.018em] text-white">
            {t("meta.tagline")}.
          </p>
        </div>
        <p className="text-sm text-on-dark-muted">Studex Academic Consulting · Faro</p>
      </aside>
      <main className="flex flex-col px-4 py-8 sm:px-8 lg:justify-center lg:px-16">
        <div className="mb-10 lg:hidden">
          <StudexLogo variant="navy" placeholderLabel={t("common.placeholderLogo")} />
        </div>
        <div className="w-full max-w-[440px]">{children}</div>
      </main>
    </div>
  );
}
