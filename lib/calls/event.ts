import "server-only";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { UserError } from "@/lib/errors";
import type { CalendarApi, EventInput, GoogleEvent } from "@/lib/google/client";

/** Ours, so we can find the event again whatever happened to Google's answer (a-v and 0-9 only). */
export const newEventId = () => randomUUID().replace(/-/g, "");

const TIME_ZONE = "Europe/Amsterdam";
export const eventTimes = (c: { startsAt: Date; endsAt: Date }) => ({
  start: { dateTime: c.startsAt.toISOString(), timeZone: TIME_ZONE },
  end: { dateTime: c.endsAt.toISOString(), timeZone: TIME_ZONE },
});

/** Makes the event and waits for its Meet link, which Google prepares in the background. */
export async function insertWithMeet(
  api: CalendarApi,
  calendarId: string,
  eventId: string,
  e: EventInput,
): Promise<string> {
  let event: GoogleEvent = await api.insertEvent(calendarId, eventId, e);
  for (let pause = 200; !event.hangoutLink && pause < 5000; pause *= 2) {
    const state = event.conferenceData?.createRequest?.status?.statusCode;
    if (state !== "pending") break;
    await wait(pause);
    event = await api.getEvent(calendarId, eventId);
  }
  if (!event.hangoutLink) throw new UserError("calls.errors.noMeet");
  return event.hangoutLink;
}
