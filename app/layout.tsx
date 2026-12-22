import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk, Newsreader } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import { ServiceWorker } from "@/components/layout/service-worker";
import { Toaster } from "@/components/ui/toaster";
import { brandThemes } from "@/lib/brand/tokens.generated";
import "./globals.css";

const newsreader = Newsreader({
  subsets: ["latin", "latin-ext"],
  style: ["normal", "italic"],
  axes: ["opsz"],
  variable: "--font-newsreader",
  display: "swap",
});
const hanken = Hanken_Grotesk({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600"],
  variable: "--font-hanken",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Studex OS", template: "%s · Studex OS" },
  description: "Studex Academic Consulting · sistema interno",
  robots: { index: false, follow: false },
  icons: { icon: "/brand/studex/icon.svg", apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Studex OS", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // meta theme-color can't read CSS variables: take the value from the generated tokens
  themeColor: brandThemes.studex.colors["navy-900"],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} className={`${newsreader.variable} ${hanken.variable}`}>
      <body className="min-h-dvh">
        <NextIntlClientProvider>
          {children}
          <Toaster />
          <ServiceWorker />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
