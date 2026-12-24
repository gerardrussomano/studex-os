import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.AUTH_GOOGLE_ID = "client-id";
  process.env.AUTH_GOOGLE_SECRET = "client-secret";
  process.env.APP_URL = "https://os.studex.test";
});

import * as s from "@/db/schema";
import { db } from "@/lib/db";
import {
  connection,
  connectUrl,
  disconnect,
  finishConnect,
  withGoogle,
} from "@/lib/google/connection";
import { FakeGoogle } from "../helpers/fake-google";
import { freshDb } from "./setup";

let ctx: Awaited<ReturnType<typeof freshDb>>;
let ana: string;
let google: FakeGoogle;
beforeAll(async () => {
  ctx = await freshDb();
  [{ id: ana }] = await db.insert(s.users).values({ email: "ana@studex.test" }).returning();
});
afterAll(() => ctx.sql.end());
beforeEach(async () => {
  await db.delete(s.googleCalendar);
  google = new FakeGoogle();
  vi.stubGlobal("fetch", google.fetch);
});
const stored = async () => (await db.select().from(s.googleCalendar))[0];

describe("connecting the shared calendar", () => {
  it("asks Google for its own calendar only, and for access that lasts", () => {
    const u = new URL(connectUrl("abc"));
    expect(u.origin + u.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(u.searchParams)).toEqual({
      client_id: "client-id",
      redirect_uri: "https://os.studex.test/api/google/callback",
      response_type: "code",
      scope: "openid email https://www.googleapis.com/auth/calendar.app.created",
      access_type: "offline",
      prompt: "consent",
      state: "abc",
    });
  });
  it("makes one Studex calendar and keeps the access unreadable", async () => {
    await finishConnect("good-code", ana);
    expect([...google.calendars.values()]).toMatchObject([
      { summary: "Studex", timeZone: "Europe/Amsterdam" },
    ]);
    const row = await stored();
    expect(row).toMatchObject({ email: "studex@gmail.test", connectedBy: ana, meet: true });
    expect(row.refreshToken).not.toContain("refresh-");
    expect(await connection()).toMatchObject({ email: "studex@gmail.test", broken: false });
    expect(JSON.stringify(await db.select().from(s.auditLog))).not.toMatch(/refresh|access-/);
  });
  it("keeps the calendar when the same account connects again", async () => {
    await finishConnect("good-code", ana);
    const { calendarId } = await stored();
    await disconnect(ana);
    expect(await connection()).toBeNull();
    await finishConnect("good-code", ana);
    expect((await stored()).calendarId).toBe(calendarId);
    expect(google.calendars.size).toBe(1);
  });
  it("makes a new one when it was deleted in Google, or for another account", async () => {
    await finishConnect("good-code", ana);
    const first = (await stored()).calendarId;
    google.calendars.clear();
    await finishConnect("good-code", ana);
    const second = (await stored()).calendarId;
    expect(second).not.toBe(first);
    google.account = "other@gmail.test";
    await finishConnect("good-code", ana);
    expect(await stored()).toMatchObject({ email: "other@gmail.test" });
    expect((await stored()).calendarId).not.toBe(second);
  });
  it("gives up the access to the previous account, but not when it is the same one", async () => {
    const revoked = () => google.requests.filter((r) => r.url.endsWith("/revoke"));
    await finishConnect("good-code", ana);
    await finishConnect("good-code", ana);
    expect(revoked()).toHaveLength(0);
    google.account = "other@gmail.test";
    await finishConnect("good-code", ana);
    expect(revoked().map((r) => new URLSearchParams(r.body).get("token"))).toEqual([
      expect.stringContaining("refresh-"),
    ]);
    expect(await connection()).toMatchObject({ email: "other@gmail.test", broken: false });
  });
  it("isn't connected when the calendar box was left unticked, or the code is no good", async () => {
    google.scope = "openid email";
    await expect(finishConnect("good-code", ana)).rejects.toThrow("googleCalendar.errors.scope");
    await expect(finishConnect("bad", ana)).rejects.toThrow("googleCalendar.errors.google");
    expect(await stored()).toBeUndefined();
  });
  it("notices an account without Google Meet", async () => {
    google.meet = false;
    await finishConnect("good-code", ana);
    expect(await connection()).toMatchObject({ meet: false });
  });
});

describe("using it", () => {
  it("says when it isn't connected", async () => {
    await expect(withGoogle(async () => 1)).rejects.toThrow("calls.errors.notConnected");
  });
  it("asks to connect again once Google refuses, and remembers that", async () => {
    await finishConnect("good-code", ana);
    google.revoked = true;
    await expect(withGoogle(async () => 1)).rejects.toThrow("calls.errors.reconnect");
    expect(await connection()).toMatchObject({ broken: true });
    await finishConnect("good-code", ana);
    expect(await connection()).toMatchObject({ broken: false });
    expect(await withGoogle(async () => 1)).toBe(1);
  });
  it("a hiccup at Google is no reason to connect again", async () => {
    await finishConnect("good-code", ana);
    google.failing.add("GET");
    await expect(withGoogle((g) => g.getEvent("cal", "abcde"))).rejects.toThrow(
      "calls.errors.google",
    );
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed");
    });
    await expect(withGoogle(async () => 1)).rejects.toThrow("calls.errors.google");
    expect(await connection()).toMatchObject({ broken: false });
  });
});

describe("disconnecting", () => {
  it("takes the access away at Google too, and leaves the calendar there", async () => {
    await finishConnect("good-code", ana);
    await disconnect(ana);
    expect(google.revoked).toBe(true);
    expect((await stored()).refreshToken).toBeNull();
    expect(google.calendars.size).toBe(1);
  });
  it("works when Google doesn't answer", async () => {
    await finishConnect("good-code", ana);
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed");
    });
    await disconnect(ana);
    expect(await connection()).toBeNull();
  });
});
