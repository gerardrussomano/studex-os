import { amsterdamToUtc, isIsoDate } from "@/lib/dates";
import { type DocLanguage, formatDocDay } from "@/lib/i18n/doc-format";

/**
 * What an email about a call fills in. Date and time stay between braces while
 * the text is being written, so they follow what is chosen in the form; what
 * isn't chosen yet is left out and still shows as a gap.
 */
export function callValues(
  c: {
    date: string;
    time: string;
    minutes: string | number;
    person: string;
    name: string;
    tradeName: string;
  },
  language: DocLanguage,
): Record<string, string> {
  const values: Record<string, string> = {
    name: c.name,
    tradeName: c.tradeName,
    person: c.person,
  };
  if (isIsoDate(c.date)) values.date = formatDocDay(amsterdamToUtc(c.date, "12:00"), language);
  if (/^([01]\d|2[0-3]):[0-5]\d$/.test(c.time)) values.time = c.time;
  if (Number(c.minutes) > 0) values.minutes = String(c.minutes);
  return values;
}
