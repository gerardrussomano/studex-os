import type { LocalizedText } from "@/db/schema";

/** A text stored per language, falling back to Spanish and then to any language. */
export function localText(v: LocalizedText | null | undefined, locale: string): string {
  if (!v) return "";
  return v[locale as keyof LocalizedText] || v.es || Object.values(v).find(Boolean) || "";
}
