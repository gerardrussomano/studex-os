import { eq, like } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as s from "@/db/schema";
import { db } from "@/lib/db";
import { freshDb } from "./setup";

const ip = vi.hoisted(() => {
  process.env.RESEND_API_KEY = "re_test";
  return { now: "203.0.113.1" };
});
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-real-ip": ip.now }) }));

import { POST } from "@/app/api/quiz/route";
import { forgetQuizEmails } from "@/lib/privacy/quiz-emails";

const SITE = "https://studexconsulting.eu";
const all = (es: string, ca: string, en: string) => ({ es, ca, en });
const quiz = {
  questions: [
    {
      id: "school",
      max: 3,
      ...all("¿Qué asignaturas te gustan más?", "Quines assignatures t'agraden més?", "Subjects?"),
      options: [
        { ...all("Química", "Química", "Chemistry"), points: { pharmacy: 3 } },
        { ...all("Biología", "Biologia", "Biology"), points: { medicine: 2 } },
      ],
    },
    {
      id: "language",
      max: 1,
      ...all("¿En qué idioma?", "En quina llengua?", "Which language?"),
      options: [{ ...all("En inglés", "En anglès", "In English"), only: "en" }],
    },
  ],
  areas: {
    pharmacy: {
      es: ["Farmacia", "Cómo actúan los medicamentos."],
      ca: ["Farmàcia", "Com actuen els medicaments."],
      en: ["Pharmacy", "How medicines work."],
      studies: [],
    },
    medicine: {
      es: ["Medicina", "El cuerpo humano."],
      ca: ["Medicina", "El cos humà."],
      en: ["Medicine", "The human body."],
      studies: [],
    },
  },
};

interface Mail {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  reply_to?: string;
}
let sent: Mail[] = [];
let refuse: (to: string) => boolean;
let siteUp: boolean;
/** The website and Resend, as the app reaches them. */
vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) => {
  if (String(url) === `${SITE}/data/quiz.json`)
    return siteUp ? Response.json(quiz) : new Response("", { status: 503 });
  if (String(url) !== "https://api.resend.com/emails") throw new Error(`unexpected: ${url}`);
  const mail = JSON.parse(String(init?.body)) as Mail;
  if (refuse(mail.to))
    return Response.json({ name: "validation_error", message: "Refused" }, { status: 422 });
  sent.push(mail);
  return Response.json({ id: `mail-${sent.length}` });
});

const result = {
  email: "Noa@example.test",
  lang: "es",
  areas: "pharmacy",
  dutch: "medicine",
  answers: "school-1 school-2 language-1",
  _gotcha: "",
};
const post = (fields: Partial<typeof result> = {}, origin: string | null = SITE) => {
  const body = new FormData();
  for (const [k, v] of Object.entries({ ...result, ...fields })) body.append(k, v);
  return POST(
    new Request("https://studex-os.vercel.app/api/quiz", {
      method: "POST",
      body,
      headers: origin ? { origin } : {},
    }),
  );
};
const to = (address: string) => sent.filter((m) => m.to === address);
const student = () => to("noa@example.test")[0];

beforeAll(async () => {
  await freshDb();
  await db
    .insert(s.users)
    .values([
      { email: "ana@studex.test", locale: "es" },
      { email: "marc@studex.test", locale: "en" },
      { email: "claude@assistant.invalid" },
    ]);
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
  refuse = () => false;
  siteUp = true;
  ip.now = "203.0.113.1";
  await db.delete(s.emailLog);
  await db.delete(s.rateLimits);
  await db.update(s.tradeNames).set({ replyToEmail: null });
});

describe("the result of the quiz on the website", () => {
  it("goes to the student with an invitation to the free call", async () => {
    const res = await post();
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe(SITE);
    const mail = student();
    expect(mail.from).toBe('"Studex Consulting" <no-reply@studexconsulting.eu>');
    expect(mail.subject).toBe("Tu resultado del test y tu llamada gratuita");
    for (const part of [mail.html, mail.text]) {
      expect(part).toContain("Farmacia");
      expect(part).toContain("Cómo actúan los medicamentos.");
      expect(part).toContain("Medicina");
      expect(part).toContain("https://wa.me/message/XNS5ZW5F5BIFM1");
      expect(part).toContain("30 minutos");
      // The call is what this email is for: its button comes before the areas.
      expect(part.indexOf("https://wa.me")).toBeLessThan(part.indexOf("Farmacia"));
      expect(part).toContain(`${SITE}/privacidad.html`);
    }
    expect(mail.html).toContain(`${SITE}/test-que-estudiar-holanda.html#pharmacy`);
  });
  it("is in the student's language", async () => {
    await post({ lang: "ca" });
    expect(student().html).toContain("Farmàcia");
    expect(student().html).toContain('lang="ca"');
    expect(student().html).toContain(`${SITE}/ca-test-que-estudiar-holanda.html#pharmacy`);
    sent = [];
    await post({ lang: "en" });
    expect(student().subject).toBe("Your quiz result and your free call");
    expect(student().html).toContain(`${SITE}/en-quiz-what-to-study-netherlands.html#pharmacy`);
  });
  it("only offers to reply when somebody reads the answers", async () => {
    await post();
    expect(student().reply_to).toBeUndefined();
    expect(student().text).toContain("No respondas a este correo");
    sent = [];
    await db.update(s.tradeNames).set({ replyToEmail: "hola@studexconsulting.eu" });
    await post();
    expect(student().reply_to).toBe("hola@studexconsulting.eu");
    expect(student().text).toContain("responde a este correo");
    expect(student().text).not.toContain("No respondas");
  });
  it("goes to both founders, in their language, with the answers", async () => {
    await post();
    const [ana] = to("ana@studex.test");
    expect(ana.subject).toBe("Test de estudios: Farmacia");
    expect(ana.reply_to).toBe("noa@example.test");
    for (const part of [ana.html, ana.text]) {
      expect(part).toContain("noa@example.test");
      expect(part).toContain("¿Qué asignaturas te gustan más?");
      expect(part).toContain("Química, Biología");
      expect(part).toContain("En inglés");
      expect(part).toContain("Medicina");
      expect(part).toContain("Ya tiene en su correo");
    }
    expect(ana.text).toContain("- ¿Qué asignaturas te gustan más? Química, Biología");
    expect(ana.text).toContain("- Farmacia: Cómo actúan los medicamentos.");
    const [marc] = to("marc@studex.test");
    expect(marc.text).toContain("Chemistry, Biology");
    expect(sent).toHaveLength(3);
  });
  it("tells the founders when the invitation could not be sent", async () => {
    refuse = (address) => address === "noa@example.test";
    expect((await post()).status).toBe(200);
    expect(to("ana@studex.test")[0].text).toContain("escríbele tú");
    expect(to("ana@studex.test")[0].text).not.toContain("Ya tiene en su correo");
  });
  it("counts as not received when it reaches no founder, so the website uses its other way", async () => {
    refuse = (address) => address.endsWith("@studex.test");
    expect((await post()).status).toBe(503);
    refuse = (address) => address === "marc@studex.test";
    expect((await post()).status).toBe(200);
  });
  it("is not received while the website's own data can't be read", async () => {
    siteUp = false;
    expect((await post()).status).toBe(503);
    expect(sent).toHaveLength(0);
  });
});

describe("what the public address refuses", () => {
  it("other websites and programs", async () => {
    expect((await post({}, "https://example.com")).status).toBe(403);
    expect((await post({}, null)).status).toBe(403);
    expect(sent).toHaveLength(0);
  });
  it.each([
    ["an address that isn't one", { email: "noa" }],
    ["two addresses", { email: "noa@example.test,ana@example.test" }],
    ["another language", { lang: "fr" }],
    ["no area", { areas: "" }],
    ["text in place of an area", { areas: "pharmacy Visit-my-shop" }],
    ["text in place of a Dutch area", { dutch: "toString" }],
    ["an answer that isn't in the quiz", { answers: "school-1 school-9" }],
    ["a question that isn't in the quiz", { answers: "constructor-1" }],
  ])("%s", async (_what, fields) => {
    expect((await post(fields)).status).toBe(400);
    expect(sent).toHaveLength(0);
  });
  it("a form without the fields", async () => {
    const res = await POST(
      new Request("https://studex-os.vercel.app/api/quiz", {
        method: "POST",
        body: "{}",
        headers: { origin: SITE, "content-type": "application/json" },
      }),
    );
    expect(res.status).toBe(400);
  });
  it("robots that fill in the hidden field, without telling them", async () => {
    expect((await post({ _gotcha: "x" })).status).toBe(200);
    expect(sent).toHaveLength(0);
  });
  it("more than three results a day for one address", async () => {
    for (let i = 0; i < 3; i++) expect((await post()).status).toBe(200);
    expect((await post({ email: "NOA@example.test " })).status).toBe(429);
    expect(to("noa@example.test")).toHaveLength(3);
    expect((await post({ email: "pau@example.test" })).status).toBe(200);
    // The limit is kept without writing the address down.
    const keys = (await db.select().from(s.rateLimits)).map((r) => r.key);
    expect(keys.join()).not.toContain("example.test");
  });
  it("more than 20 results an hour from one place", async () => {
    for (let i = 0; i < 20; i++) await post({ email: "wrong" });
    expect((await post()).status).toBe(429);
    ip.now = "203.0.113.2";
    expect((await post()).status).toBe(200);
  });
  it("anything once the day's emails are nearly used up: sign-in links need the rest", async () => {
    const log = (n: number, createdAt: Date) =>
      db
        .insert(s.emailLog)
        .values(
          Array.from({ length: n }, () => ({ to: "x@example.test", subject: "x", createdAt })),
        );
    await log(200, new Date(Date.now() - 86_400_000));
    await log(72, new Date());
    expect((await post()).status).toBe(200); // 75 now
    expect((await post({ email: "pau@example.test" })).status).toBe(429);
    expect(to("pau@example.test")).toHaveLength(0);
  });
});

it("keeps the record of these emails for 12 months at most", async () => {
  await post();
  await db
    .insert(s.emailLog)
    .values({ to: "a@example.test", subject: "x", templateKey: "quote_sent" });
  await db.update(s.emailLog).set({ createdAt: new Date("2026-03-10T12:00:00Z") });
  await forgetQuizEmails("2027-03-10");
  expect(
    await db.select().from(s.emailLog).where(like(s.emailLog.templateKey, "quiz.%")),
  ).toHaveLength(3);
  await forgetQuizEmails("2027-03-11");
  expect(
    await db.select().from(s.emailLog).where(like(s.emailLog.templateKey, "quiz.%")),
  ).toHaveLength(0);
  expect(
    await db.select().from(s.emailLog).where(eq(s.emailLog.templateKey, "quote_sent")),
  ).toHaveLength(1);
});
