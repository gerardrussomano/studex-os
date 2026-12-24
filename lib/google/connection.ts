import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { googleCalendar } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { UserError } from "@/lib/errors";
import { seal, unseal } from "@/lib/secrets";
import { type CalendarApi, calendarApi, GoogleError, googleFetch, googleUrls } from "./client";

/** Only the calendars this app makes itself: it can't see anything else in the account. */
const SCOPE = "https://www.googleapis.com/auth/calendar.app.created";
const NAME = "Studex";
const SECRET = "google_calendar";
const TIME_ZONE = "Europe/Amsterdam";

const client = () => ({
  client_id: env().AUTH_GOOGLE_ID ?? "",
  client_secret: env().AUTH_GOOGLE_SECRET ?? "",
});
const redirectUri = () => new URL("/api/google/callback", env().APP_URL).toString();
const post = (url: string, body: Record<string, string>) =>
  googleFetch(url, { method: "POST", body: new URLSearchParams(body) });

export function connectUrl(state: string): string {
  return `${googleUrls().auth}?${new URLSearchParams({
    client_id: client().client_id,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: `openid email ${SCOPE}`,
    access_type: "offline",
    // Google only gives lasting access after asking.
    prompt: "consent",
    state,
  })}`;
}

const row = async () =>
  (await db.select().from(googleCalendar).where(eq(googleCalendar.id, 1)))[0] ?? null;

/** The shared calendar as Settings shows it, or null when nothing is connected. */
export async function connection() {
  const r = await row();
  return r?.refreshToken
    ? {
        email: r.email,
        calendarId: r.calendarId,
        meet: r.meet,
        broken: r.brokenAt !== null,
        connectedAt: r.connectedAt,
      }
    : null;
}

const tokens = z.object({
  access_token: z.string(),
  refresh_token: z.string(),
  scope: z.string(),
  id_token: z.string(),
});
const meetIn = (c: Awaited<ReturnType<CalendarApi["getCalendar"]>>) =>
  c.conferenceProperties?.allowedConferenceSolutionTypes?.includes("hangoutsMeet") ?? true;

/** Google sent the person back with a code: keep the access and find or make the calendar. */
export async function finishConnect(code: string, userId: string) {
  try {
    const raw = await post(googleUrls().token, {
      ...client(),
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri(),
    });
    // Google lets people untick the calendar, and then gives a token that is of no use.
    if (!z.object({ scope: z.string() }).parse(raw).scope.split(" ").includes(SCOPE))
      throw new UserError("googleCalendar.errors.scope");
    const t = tokens.parse(raw);
    // Straight from Google over TLS, so the signature needn't be checked again.
    const { email } = z
      .object({ email: z.string() })
      .parse(JSON.parse(Buffer.from(t.id_token.split(".")[1], "base64url").toString("utf8")));
    const api = calendarApi(t.access_token);
    const before = await row();
    const known =
      before?.email === email
        ? await api.getCalendar(before.calendarId).catch((e: unknown) => {
            if (e instanceof GoogleError && e.status === 404) return null;
            throw e;
          })
        : null;
    const calendar = known ?? (await api.createCalendar(NAME, TIME_ZONE));
    const values = {
      email,
      calendarId: calendar.id,
      meet: meetIn(calendar),
      connectedBy: userId,
      connectedAt: new Date(),
      brokenAt: null,
      refreshToken: seal(t.refresh_token, SECRET),
    };
    await db.transaction(async (tx) => {
      await tx
        .insert(googleCalendar)
        .values({ id: 1, ...values })
        .onConflictDoUpdate({ target: googleCalendar.id, set: values });
      await recordAudit(
        {
          userId,
          action: before?.refreshToken ? "update" : "create",
          entityType: "google_calendar",
          entityId: 1,
          before: before && { email: before.email, calendarId: before.calendarId },
          after: { email, calendarId: calendar.id },
        },
        tx,
      );
    });
    // Only for another account: revoking one access ends every one of the same account.
    if (before?.refreshToken && before.email !== email) await revoke(before.refreshToken);
  } catch (e) {
    if (!(e instanceof GoogleError)) throw e;
    console.error(`[google] connect: ${e.message}`);
    throw new UserError("googleCalendar.errors.google");
  }
}

/** Forgets the access, here and at Google. The calendar stays in the account. */
export async function disconnect(userId: string) {
  const before = await row();
  if (!before?.refreshToken) return;
  await db.transaction(async (tx) => {
    await tx.update(googleCalendar).set({ refreshToken: null }).where(eq(googleCalendar.id, 1));
    await recordAudit(
      {
        userId,
        action: "delete",
        entityType: "google_calendar",
        entityId: 1,
        before: { email: before.email, calendarId: before.calendarId },
      },
      tx,
    );
  });
  await revoke(before.refreshToken);
}
/** Google forgets it too. If it doesn't answer, we no longer have it anyway. */
async function revoke(sealed: string) {
  const token = unseal(sealed, SECRET);
  if (token)
    await post(googleUrls().revoke, { token }).catch((e: unknown) =>
      console.error(`[google] revoke: ${e instanceof Error ? e.message : "?"}`),
    );
}

/**
 * Runs something against the shared calendar. What goes wrong at Google comes
 * back as a message for the person; `run` handles the cases it knows about.
 */
export async function withGoogle<T>(
  run: (api: CalendarApi, calendarId: string) => Promise<T>,
): Promise<T> {
  const r = await row();
  if (!r?.refreshToken) throw new UserError("calls.errors.notConnected");
  const refused = async () => {
    // Only this access: somebody may have connected again in the meantime.
    await db
      .update(googleCalendar)
      .set({ brokenAt: new Date() })
      .where(eq(googleCalendar.refreshToken, r.refreshToken!));
    return new UserError("calls.errors.reconnect");
  };
  const refreshToken = unseal(r.refreshToken, SECRET);
  if (!refreshToken) throw await refused();
  try {
    const t = z.object({ access_token: z.string() }).parse(
      await post(googleUrls().token, {
        ...client(),
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
    );
    return await run(calendarApi(t.access_token), r.calendarId);
  } catch (e) {
    if (!(e instanceof GoogleError)) throw e;
    console.error(`[google] ${e.message}`);
    if (e.reason === "invalid_grant" || e.status === 401) throw await refused();
    throw new UserError("calls.errors.google");
  }
}
