/** The light part of the document texts, without the texts themselves: also for the browser. */
export type DocLanguage = "es" | "ca" | "en" | "nl";

/** Replaces {name} with its value, once: a value with braces in it stays as typed. */
export const fillTemplate = (text: string, values: Record<string, string | number> = {}) =>
  text.replace(/\{(\w+)\}/g, (hole, k: string) => (k in values ? String(values[k]) : hole));

const INTL = { es: "es-ES", ca: "ca-ES", en: "en-GB", nl: "nl-NL" } as const;
const format = (d: string | Date, lang: DocLanguage, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(INTL[lang], {
    timeZone: "Europe/Amsterdam",
    day: "numeric",
    month: "long",
    year: "numeric",
    ...o,
  }).format(typeof d === "string" ? new Date(`${d}T12:00:00Z`) : d);

/** "5 de marzo de 2027", "5 maart 2027". Takes a calendar date or a moment (Amsterdam). */
export const formatDocDate = (d: string | Date, lang: DocLanguage) => format(d, lang, {});
/** The same with its weekday, for an appointment. */
export const formatDocDay = (d: string | Date, lang: DocLanguage) =>
  // Newer engines leave out the comma that English has always had here.
  format(d, lang, { weekday: "long" }).replace(/^(\w+day) (?=\d)/, "$1, ");
