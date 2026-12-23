import es from "@/messages/documents/es.json";
import ca from "@/messages/documents/ca.json";
import en from "@/messages/documents/en.json";
import nl from "@/messages/documents/nl.json";

/**
 * Texts of what customers read: PDFs, their emails and the public pages. They
 * exist in Dutch too, unlike the app itself, so they have their own files.
 */
const MESSAGES = { es, ca, en, nl } as const;
export type DocLanguage = keyof typeof MESSAGES;
export const documentLanguages = ["es", "ca", "en", "nl"] as const;

/** Replaces {name} with its value, once: a value with braces in it stays as typed. */
export const fillTemplate = (text: string, values: Record<string, string | number> = {}) =>
  text.replace(/\{(\w+)\}/g, (hole, k: string) => (k in values ? String(values[k]) : hole));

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

const INTL = { es: "es-ES", ca: "ca-ES", en: "en-GB", nl: "nl-NL" } as const;
/** "5 de marzo de 2027", "5 maart 2027". Takes a calendar date or a moment (Amsterdam). */
export const formatDocDate = (d: string | Date, lang: DocLanguage) =>
  new Intl.DateTimeFormat(INTL[lang], {
    timeZone: "Europe/Amsterdam",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(typeof d === "string" ? new Date(`${d}T12:00:00Z`) : d);
