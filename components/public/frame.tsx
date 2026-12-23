import { Familjen_Grotesk, IBM_Plex_Mono } from "next/font/google";
import { StudexLogo } from "@/components/brand/logo";
import { brandAssets } from "@/lib/brand/assets.generated";
import { publicTheme } from "@/lib/brand/public-theme";
import { cn } from "@/lib/utils";

const grotesk = Familjen_Grotesk({
  subsets: ["latin", "latin-ext"],
  variable: "--font-familjen",
  display: "swap",
  preload: false,
});
const mono = IBM_Plex_Mono({
  subsets: ["latin", "latin-ext"],
  weight: ["400"],
  variable: "--font-plex",
  display: "swap",
  preload: false,
});

function FaroLogo() {
  if (brandAssets.faro["faro-logo-day.svg"])
    return (
      // eslint-disable-next-line @next/next/no-img-element -- static SVG logo, no optimisation needed
      <img src="/brand/faro/faro-logo-day.svg" alt="Faro" className="h-10 w-auto" />
    );
  // The name in the brand's typeface until the logo file arrives; the logo itself is never redrawn.
  return (
    <span data-placeholder="faro-logo-day.svg" className="type-title text-navy-ink">
      Faro
    </span>
  );
}

/** What a customer sees behind a link: their trade name's look, in the document's language. */
export function PublicFrame({
  brand,
  lang,
  children,
}: {
  /** Left out when we don't know whose customer it is: no logo then. */
  brand?: "studex" | "faro";
  lang: string;
  children: React.ReactNode;
}) {
  return (
    <div
      lang={lang}
      data-brand={brand ?? "studex"}
      style={publicTheme(brand ?? "studex")}
      className={cn("min-h-dvh", grotesk.variable, mono.variable)}
    >
      <div className="mx-auto w-full max-w-[860px] px-4 py-8 sm:px-8 sm:py-14">
        {brand ? (
          <header className="mb-10">
            {brand === "faro" ? <FaroLogo /> : <StudexLogo variant="navy" />}
          </header>
        ) : null}
        <main>{children}</main>
      </div>
    </div>
  );
}
