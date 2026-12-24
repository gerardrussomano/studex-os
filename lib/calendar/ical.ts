import { addDays } from "@/lib/dates";
import type { CalendarItem } from "./service";

/** RFC 5545 text escaping and 75-octet line folding. */
export const escapeText = (s: string) =>
  s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
export function foldLine(line: string): string {
  const out: string[] = [];
  let current = "";
  let bytes = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (bytes + n > (out.length ? 74 : 75)) {
      out.push(current);
      current = "";
      bytes = 0;
    }
    current += ch;
    bytes += n;
  }
  out.push(current);
  return out.join("\r\n ");
}
export const stamp = (d: Date) =>
  d
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
const day = (d: string) => d.replace(/-/g, "");

/** Builds the feed. Untimed items are all-day events; timed ones last 30 minutes unless they say so. */
export function buildIcal(
  items: (CalendarItem & { startsAt?: Date; layerLabel: string; note?: string })[],
  o: { name: string; appUrl: string; now: Date },
): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Studex OS//Calendar//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(o.name)}`,
    "X-WR-TIMEZONE:Europe/Amsterdam",
    "REFRESH-INTERVAL;VALUE=DURATION:PT4H",
    "X-PUBLISHED-TTL:PT4H",
  ];
  for (const i of items) {
    lines.push("BEGIN:VEVENT", `UID:${i.id}@studex-os`, `DTSTAMP:${stamp(o.now)}`);
    if (i.startsAt)
      lines.push(
        `DTSTART:${stamp(i.startsAt)}`,
        `DTEND:${stamp(new Date(i.startsAt.getTime() + (i.minutes ?? 30) * 60_000))}`,
      );
    else
      lines.push(
        `DTSTART;VALUE=DATE:${day(i.date)}`,
        `DTEND;VALUE=DATE:${day(addDays(i.date, 1))}`,
        "TRANSP:TRANSPARENT",
      );
    lines.push(`SUMMARY:${escapeText(i.title)}`, `CATEGORIES:${escapeText(i.layerLabel)}`);
    const description = [i.detail, i.note].filter(Boolean).join("\n");
    if (description) lines.push(`DESCRIPTION:${escapeText(description)}`);
    if (i.href) lines.push(`URL:${o.appUrl}${i.href}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
