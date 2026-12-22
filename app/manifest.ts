import type { MetadataRoute } from "next";
import { brandThemes } from "@/lib/brand/tokens.generated";

const colors = brandThemes.studex.colors;

export default function manifest(): MetadataRoute.Manifest {
  return {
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
}
