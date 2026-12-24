import { escapeText, foldLine, stamp } from "@/lib/calendar/ical";

/**
 * The appointment attached to the email, for the customer's own calendar. The
 * same UID with a higher sequence replaces the earlier one when a call moves.
 */
export function callIcs(c: {
  id: string;
  sequence: number;
  startsAt: Date;
  endsAt: Date;
  title: string;
  meetUrl: string | null;
  organiser: { name: string; email: string } | null;
  cancelled?: boolean;
  now: Date;
}): string {
  return (
    [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Studex OS//Calls//ES",
      "CALSCALE:GREGORIAN",
      `METHOD:${c.cancelled ? "CANCEL" : "PUBLISH"}`,
      "BEGIN:VEVENT",
      `UID:call-${c.id}@studex-os`,
      `SEQUENCE:${c.sequence}`,
      `DTSTAMP:${stamp(c.now)}`,
      `DTSTART:${stamp(c.startsAt)}`,
      `DTEND:${stamp(c.endsAt)}`,
      `SUMMARY:${escapeText(c.title)}`,
      ...(c.meetUrl ? [`LOCATION:${escapeText(c.meetUrl)}`, `URL:${c.meetUrl}`] : []),
      ...(c.organiser
        ? [`ORGANIZER;CN="${c.organiser.name.replace(/["\r\n]/g, "")}":mailto:${c.organiser.email}`]
        : []),
      `STATUS:${c.cancelled ? "CANCELLED" : "CONFIRMED"}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ]
      .map(foldLine)
      .join("\r\n") + "\r\n"
  );
}
