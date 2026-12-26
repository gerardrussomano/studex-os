import { like } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as s from "@/db/schema";
import { db } from "@/lib/db";
import { freshDb } from "./setup";

const ip = vi.hoisted(() => {
  process.env.RESEND_API_KEY = "re_test";
  return { now: "203.0.113.1" };
});
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-real-ip": ip.now }) }));

import { POST as guides } from "@/app/api/guides/route";
import { POST as visits } from "@/app/api/visits/route";
import { forgetGuideRequests } from "@/lib/guides/service";
import { addToCounts, deviceOf, siteVisit, weekDetail, weeklyTotals } from "@/lib/website/counts";

const SITE = "https://studexconsulting.eu";
const BOX = "Quiero que Studex me escriba para hablarme de sus servicios (opcional).";
const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Mobile/15E148";

interface Mail {
  to: string;
  subject: string;
  html: string;
  text: string;
}
let sent: Mail[] = [];
let mailUp = true;
vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) => {
  if (String(url) !== "https://api.resend.com/emails") throw new Error(`unexpected: ${url}`);
  if (!mailUp)
    return Response.json({ name: "validation_error", message: "Refused" }, { status: 422 });
  sent.push(JSON.parse(String(init?.body)) as Mail);
  return Response.json({ id: `mail-${sent.length}` });
});

beforeAll(async () => {
  await freshDb();
  await db.insert(s.tradeNames).values({
    slug: "studex",
    name: "Studex Consulting",
    brand: "studex",
    invoicePrefix: "STX",
    creditNotePrefix: "STX-CN",
    quotePrefix: "STX-Q",
    senderEmail: "facturas@studexconsulting.eu",
  });
});
beforeEach(async () => {
  sent = [];
  mailUp = true;
  ip.now = "203.0.113.1";
  await db.delete(s.emailLog);
  await db.delete(s.rateLimits);
  await db.delete(s.guideRequests);
  await db.delete(s.siteCounts);
});

describe("the free guides form", () => {
  const ask = (fields: Record<string, string> = {}, origin: string | null = SITE) => {
    const body = new FormData();
    const all = { name: "Noa", email: "Noa@example.test", study: "", lang: "es", _gotcha: "" };
    for (const [k, v] of Object.entries({ ...all, ...fields })) body.append(k, v);
    return guides(
      new Request("https://studex-os.vercel.app/api/guides", {
        method: "POST",
        body,
        headers: origin ? { origin } : {},
      }),
    );
  };
  const kept = () => db.select().from(s.guideRequests);

  it("emails the three guides, without offers or what the visitor typed", async () => {
    const res = await ask({ name: "Gana dinero en spam.example", study: "Biología" });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe(SITE);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("noa@example.test");
    for (const part of [sent[0].html, sent[0].text]) {
      expect(part).toContain(`${SITE}/assets/guias/studex-de-bachillerato-a-paises-bajos.pdf`);
      expect(part).toContain(`${SITE}/assets/guias/studex-cuanto-cuesta-paises-bajos.pdf`);
      expect(part).toContain(`${SITE}/assets/guias/studex-carta-de-motivacion.pdf`);
      expect(part).toContain(`${SITE}/privacidad.html`);
      expect(part).not.toMatch(/spam|Biología|wa\.me|llamada|consulta|servicio/i);
    }
    expect(await kept()).toMatchObject([
      { email: "noa@example.test", study: "Biología", servicesConsent: false, consentText: null },
    ]);
  });
  it("keeps the accepted text and the date", async () => {
    await ask({ contacto_servicios: BOX });
    const [row] = await kept();
    expect(row).toMatchObject({ servicesConsent: true, consentText: BOX });
    expect(Date.now() - row.createdAt.getTime()).toBeLessThan(60_000);
  });
  it("keeps nothing when the email fails, so the website uses its other way", async () => {
    mailUp = false;
    expect((await ask()).status).toBe(503);
    expect(await kept()).toHaveLength(0);
  });
  it.each([
    ["other websites", {}, "https://example.com", 403],
    ["programs", {}, null, 403],
    ["a wrong address", { email: "noa" }, SITE, 400],
    ["no name", { name: "  " }, SITE, 400],
    ["a language without guides", { lang: "ca" }, SITE, 400],
    ["a long text", { study: "x".repeat(201) }, SITE, 400],
    ["robots, without telling them", { _gotcha: "x" }, SITE, 200],
  ])("refuses %s", async (_what, fields, origin, status) => {
    expect((await ask(fields, origin)).status).toBe(status);
    expect(sent).toHaveLength(0);
    expect(await kept()).toHaveLength(0);
  });
  it("limits one address to three a day and one place to 20 an hour", async () => {
    for (let i = 0; i < 3; i++) expect((await ask()).status).toBe(200);
    expect((await ask()).status).toBe(429);
    for (let i = 0; i < 16; i++) await ask({ email: "wrong" });
    expect((await ask({ email: "pau@example.test" })).status).toBe(429);
    ip.now = "203.0.113.2";
    expect((await ask({ email: "pau@example.test" })).status).toBe(200);
  });
  it("forgets requests and their emails after 12 months", async () => {
    await ask();
    await ask({ email: "pau@example.test", contacto_servicios: BOX });
    await db.update(s.guideRequests).set({ createdAt: new Date("2026-03-10T12:00:00Z") });
    await db.update(s.emailLog).set({ createdAt: new Date("2026-03-10T12:00:00Z") });
    const mails = () =>
      db.select().from(s.emailLog).where(like(s.emailLog.templateKey, "guides.%"));
    await forgetGuideRequests("2027-03-10");
    expect([await kept(), await mails()].map((x) => x.length)).toEqual([2, 2]);
    await forgetGuideRequests("2027-03-11");
    expect([await kept(), await mails()].map((x) => x.length)).toEqual([1, 0]);
    // The privacy policy keeps these until they unsubscribe.
    expect(await kept()).toMatchObject([{ email: "pau@example.test", servicesConsent: true }]);
  });
});

describe("the visit totals", () => {
  const visit = { event: "view", page: "index", lang: "es" };
  const hit = (body: unknown = visit, headers: Record<string, string> = {}) =>
    visits(
      new Request("https://studex-os.vercel.app/api/visits", {
        method: "POST",
        body: typeof body === "string" ? body : JSON.stringify(body),
        headers: { origin: SITE, "user-agent": PHONE, "x-real-ip": "203.0.113.9", ...headers },
      }),
    );
  const rows = () => db.select().from(s.siteCounts);

  it("adds up the same visits in one row and stores nothing about the visitor", async () => {
    const from = { ...visit, source: "www.Google.com", utmSource: "Instagram" };
    expect((await hit(from)).status).toBe(204);
    await hit(from);
    const [row, ...more] = await rows();
    expect(more).toHaveLength(0);
    expect(row).toMatchObject({
      page: "index",
      source: "google.com",
      utmSource: "instagram",
      device: "mobile",
      count: 2,
    });
    const stored = JSON.stringify([row, await db.select().from(s.rateLimits)]);
    expect(stored).not.toContain("203.0.113");
    expect(stored).not.toContain("iPhone");
  });
  it("drops tags that could name somebody, and its own pages as a source", async () => {
    await hit({ ...visit, source: "studexconsulting.eu", utmCampaign: "noa@example.test" });
    expect(await rows()).toMatchObject([{ source: "", utmCampaign: "" }]);
  });
  it.each([
    ["another website", visit, { origin: "https://example.com" }, 403],
    ["an unknown event", { ...visit, event: "x" }, {}, 400],
    ["an address as a page", { ...visit, page: "/a?email=b" }, {}, 400],
    ["something else than JSON", "{", {}, 400],
    ["a long text", "x".repeat(1001), {}, 400],
    ["robots", visit, { "user-agent": "Googlebot/2.1" }, 204],
  ])("doesn't count %s", async (_what, body, headers, status) => {
    expect((await hit(body, headers)).status).toBe(status);
    expect(await rows()).toHaveLength(0);
  });
  it("tells the kind of device", () => {
    expect(deviceOf("Mozilla/5.0 (Linux; Android 16; Pixel 9) Mobile Safari")).toBe("mobile");
    expect(deviceOf("Mozilla/5.0 (Linux; Android 16; SM-X710) Safari")).toBe("tablet");
    expect(deviceOf("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome")).toBe("desktop");
    expect(deviceOf("")).toBeNull();
  });
  it("gives the totals per week and splits a week", async () => {
    const add = (day: string, fields: object = {}) =>
      addToCounts(
        siteVisit.parse({ ...visit, ...fields }),
        "desktop",
        new Date(`${day}T12:00:00Z`),
      );
    await add("2027-01-03"); // Sunday of the week before
    await add("2027-01-04");
    await add("2027-01-06", { page: "ca-blog", lang: "ca", utmSource: "ig", utmMedium: "bio" });
    await add("2027-01-06", { event: "whatsapp" });
    const weeks = await weeklyTotals("2027-01-06");
    expect(weeks.map((w) => [w.week, w.totals.view, w.totals.whatsapp])).toEqual([
      ["2027-01-04", 2, 1],
      ["2026-12-28", 1, 0],
    ]);
    const d = await weekDetail("2027-01-04");
    expect(d.pages).toEqual([
      { name: "ca-blog", view: 1, whatsapp: 0, form: 0, guides: 0 },
      { name: "index", view: 1, whatsapp: 1, form: 0, guides: 0 },
    ]);
    expect(d.campaigns.map((c) => c.name)).toEqual(["ig / bio"]);
    expect(d.langs).toHaveLength(2);
  });
});
