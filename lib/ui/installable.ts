import type { Metadata } from "next";

/** Only our own screens can be installed as an app, not the pages customers open. */
export const installable: Metadata = {
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Studex OS", statusBarStyle: "default" },
};
