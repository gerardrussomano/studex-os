import es from "@/messages/documents/es.json";
import ca from "@/messages/documents/ca.json";
import en from "@/messages/documents/en.json";
import nl from "@/messages/documents/nl.json";
import { type DocLanguage, fillTemplate } from "./doc-format";

export { type DocLanguage, fillTemplate, formatDocDate, formatDocDay } from "./doc-format";

/**
 * Texts of what customers read: PDFs, their emails and the public pages. They
 * exist in Dutch too, unlike the app itself, so they have their own files.
 */
const MESSAGES: Record<DocLanguage, object> = { es, ca, en, nl };
export const documentLanguages = ["es", "ca", "en", "nl"] as const;

export function docTranslator(lang: DocLanguage) {
  const raw = (key: string): string => {
    let node: unknown = MESSAGES[lang];
    for (const k of key.split(".")) node = (node as Record<string, unknown> | undefined)?.[k];
    if (typeof node !== "string") throw new Error(`Missing document text ${lang}:${key}`);
    return node;
  };
  const t = (key: string, values?: Record<string, string | number>) =>
    fillTemplate(raw(key), values);
  return Object.assign(t, { raw, messages: MESSAGES[lang] as object });
}
export type DocTranslator = ReturnType<typeof docTranslator>;
