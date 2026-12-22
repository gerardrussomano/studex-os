import type { MetadataRoute } from "next";
import { NextResponse } from "next/server";
import { brandThemes } from "@/lib/brand/tokens.generated";

const colors = brandThemes.studex.colors;

export const dynamic = "force-static";

/** Not `app/manifest.ts`: that one is linked from every page, also the ones customers see. */
export function GET() {
  const manifest: MetadataRoute.Manifest = {
    id: "/",
    name: "Studex OS",
    short_name: "Studex OS",
    description: "Studex Academic Consulting",
    lang: "es",
    start_url: "/",
    display: "standalone",
    background_color: colors.paper,
    theme_color: colors["navy-900"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Horas", url: "/time" },
      { name: "Nuevo gasto", url: "/book/expenses/new" },
    ],
  };
  return NextResponse.json(manifest, { headers: { "Content-Type": "application/manifest+json" } });
}
