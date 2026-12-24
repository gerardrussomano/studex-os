import "server-only";
import { z } from "zod";
import { env } from "@/lib/env";

/**
 * The few Google addresses we use, with plain fetch: sign-in, tokens and
 * Calendar API v3. The browser tests put their own server in Google's place.
 */
export const googleUrls = () => {
  const test = env().E2E_GOOGLE_URL;
  return {
    auth: test ? `${test}/o/oauth2/v2/auth` : "https://accounts.google.com/o/oauth2/v2/auth",
    token: `${test ?? "https://oauth2.googleapis.com"}/token`,
    revoke: `${test ?? "https://oauth2.googleapis.com"}/revoke`,
    calendar: `${test ?? "https://www.googleapis.com"}/calendar/v3`,
  };
};

/** Google said no, or nothing at all (status 0). Holds no personal data, so it can be logged. */
export class GoogleError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
  ) {
    super(`Google ${status} ${reason}`);
    this.name = "GoogleError";
  }
}

const failure = z.object({
  error: z.union([
    z.string(),
    z.object({ errors: z.array(z.object({ reason: z.string() })).default([]) }),
  ]),
});
export async function googleFetch(url: string, init: RequestInit = {}): Promise<unknown> {
  let res: Response;
  let body: unknown;
  try {
    res = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(15_000) });
    const text = await res.text();
    body = text ? JSON.parse(text) : null;
  } catch {
    throw new GoogleError(0, "no answer");
  }
  if (res.ok) return body;
  const e = failure.safeParse(body).data?.error;
  throw new GoogleError(res.status, typeof e === "string" ? e : (e?.errors[0]?.reason ?? "?"));
}

const calendar = z.object({
  id: z.string(),
  conferenceProperties: z
    .object({ allowedConferenceSolutionTypes: z.array(z.string()).optional() })
    .optional(),
});
const event = z.object({
  id: z.string(),
  status: z.string().optional(),
  hangoutLink: z.string().optional(),
  conferenceData: z
    .object({
      createRequest: z
        .object({ status: z.object({ statusCode: z.string() }).optional() })
        .optional(),
    })
    .optional(),
});
export type GoogleEvent = z.output<typeof event>;
export interface EventInput {
  summary: string;
  description: string;
  start: { dateTime: string; timeZone: string };
  end: { dateTime: string; timeZone: string };
  attendees: { email: string; responseStatus: "accepted" }[];
}

/** Google never writes to anybody about our events: the customer gets our own email. */
const QUIET = "sendUpdates=none&conferenceDataVersion=1";

export function calendarApi(accessToken: string) {
  const call = (method: string, path: string, body?: object) =>
    googleFetch(`${googleUrls().calendar}/${path}`, {
      method,
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    });
  const at = (cal: string, id?: string) =>
    `calendars/${encodeURIComponent(cal)}/events${id ? `/${encodeURIComponent(id)}` : ""}`;
  return {
    createCalendar: async (summary: string, timeZone: string) =>
      calendar.parse(await call("POST", "calendars", { summary, timeZone })),
    getCalendar: async (id: string) =>
      calendar.parse(await call("GET", `calendars/${encodeURIComponent(id)}`)),
    getEvent: async (cal: string, id: string) => event.parse(await call("GET", at(cal, id))),
    /** With a Google Meet link, which may take a moment: read the event again until it is there. */
    insertEvent: async (cal: string, id: string, e: EventInput) =>
      event.parse(
        await call("POST", `${at(cal)}?${QUIET}`, {
          ...e,
          id,
          conferenceData: {
            createRequest: { requestId: id, conferenceSolutionKey: { type: "hangoutsMeet" } },
          },
        }),
      ),
    patchEvent: async (cal: string, id: string, e: Partial<EventInput>) =>
      event.parse(
        await call("PATCH", `${at(cal, id)}?${QUIET}`, {
          ...e,
          // Somebody may have deleted it by hand: this brings it back.
          status: "confirmed",
        }),
      ),
    /** Already gone is fine too. */
    deleteEvent: async (cal: string, id: string) => {
      try {
        await call("DELETE", `${at(cal, id)}?sendUpdates=none`);
      } catch (e) {
        if (!(e instanceof GoogleError && (e.status === 404 || e.status === 410))) throw e;
      }
    },
  };
}
export type CalendarApi = ReturnType<typeof calendarApi>;
