import "server-only";
import { asc, count, eq, gte } from "drizzle-orm";
import { z } from "zod";
import { emailLog, tradeNames, users } from "@/db/schema";
import { isAllowedEmail } from "@/lib/auth/allow-list";
import { db } from "@/lib/db";
import { type EmailShellInput, renderEmailShell } from "@/lib/email/layout";
import { type OutgoingEmail, sendEmail } from "@/lib/email/send";
import { env } from "@/lib/env";
import { translatorFor } from "@/lib/i18n/translator";

const words = z
  .string()
  .max(400)
  .transform((v) => v.split(" ").filter(Boolean));

/** What the quiz on studexconsulting.eu sends: names from its own data, no free text. */
export const quizResult = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  lang: z.enum(["es", "ca", "en"]),
  /** The areas that suit the student, best first. */
  areas: words.pipe(z.array(z.string()).min(1).max(3)),
  /** Areas that suit them even more but aren't taught in the language they chose. */
  dutch: words.pipe(z.array(z.string()).max(5)),
  /** The question and the number of each answer: "school-3". */
  answers: words.pipe(z.array(z.string()).min(1).max(20)),
});
export type QuizResult = z.infer<typeof quizResult>;

const text = z.object({ es: z.string(), ca: z.string(), en: z.string() });
/** Name and description. */
const area = z.tuple([z.string(), z.string()]);
const quizData = z.object({
  questions: z.array(text.extend({ id: z.string(), options: z.array(text) })),
  areas: z.record(z.string(), z.object({ es: area, ca: area, en: area })),
});
export type QuizData = z.infer<typeof quizData>;

/** The quiz as the website publishes it, so changing it there needs no change here. */
export async function readQuiz(): Promise<QuizData> {
  const res = await fetch(`${env().SITE_URL}/data/quiz.json`, {
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`quiz.json answered ${res.status}`);
  return quizData.parse(await res.json());
}

/** The questions this student answered, each with the chosen options. */
const answered = (v: QuizResult, quiz: QuizData) =>
  quiz.questions
    .map((q) => ({
      ...q,
      options: q.options.filter((_, i) => v.answers.includes(`${q.id}-${i + 1}`)),
    }))
    .filter((q) => q.options.length);
/** Whether every name in it exists in the quiz. */
export const isFromQuiz = (v: QuizResult, quiz: QuizData) =>
  [...v.areas, ...v.dutch].every((key) => Object.hasOwn(quiz.areas, key)) &&
  answered(v, quiz).flatMap((q) => q.options).length === new Set(v.answers).size;

/**
 * Resend's free plan sends 100 emails a day and a result takes three. Sign-in
 * links and reminders need the rest, so from here on the website uses its own form.
 */
const DAILY_EMAILS = 75;
export async function emailsLeft() {
  const [{ n }] = await db
    .select({ n: count() })
    .from(emailLog)
    .where(gte(emailLog.createdAt, new Date(new Date().setUTCHours(0, 0, 0, 0))));
  return n < DAILY_EMAILS;
}

const PAGES = {
  es: { quiz: "test-que-estudiar-holanda.html", privacy: "privacidad.html" },
  ca: { quiz: "ca-test-que-estudiar-holanda.html", privacy: "ca-privacitat.html" },
  en: { quiz: "en-quiz-what-to-study-netherlands.html", privacy: "en-privacy.html" },
} as const;
/** The website's own WhatsApp link: it doesn't show the number. */
const WHATSAPP = "https://wa.me/message/XNS5ZW5F5BIFM1";

/** Tells the founders, and invites the student to the free call. False when no founder got it. */
export async function sendQuizResult(v: QuizResult, quiz: QuizData): Promise<boolean> {
  const invited = await inviteStudent(v, quiz);
  const team = (await db.select().from(users)).filter((u) =>
    isAllowedEmail(u.email, env().ALLOWED_EMAILS),
  );
  const told = await Promise.all(team.map((u) => tellFounder(u, v, quiz, invited)));
  return told.some(Boolean);
}

async function inviteStudent(v: QuizResult, quiz: QuizData) {
  const t = translatorFor(v.lang);
  const [studex] = await db
    .select()
    .from(tradeNames)
    .where(eq(tradeNames.brand, "studex"))
    .orderBy(asc(tradeNames.sortOrder))
    .limit(1);
  const name = (studex?.senderName ?? studex?.name ?? "Studex").replace(/["\\\r\n]/g, "");
  const address = /<(.+)>/.exec(env().EMAIL_FROM)?.[1] ?? env().EMAIL_FROM;
  const replyTo = studex?.replyToEmail ?? undefined;
  const page = (file: string) => `${env().SITE_URL}/${file}`;
  const link = (key: string) => `${page(PAGES[v.lang].quiz)}#${key}`;
  return send(
    {
      to: v.email,
      subject: t("email.quizStudent.subject"),
      from: `"${name}" <${address}>`,
      replyTo,
      templateKey: "quiz.student",
    },
    {
      brand: "studex",
      lang: v.lang,
      eyebrow: name,
      heading: t("email.quizStudent.heading"),
      paragraphs: [
        t("email.quizStudent.intro"),
        `${t("email.quizStudent.call")}${replyTo ? ` ${t("email.quizStudent.reply")}` : ""}`,
      ],
      sections: [
        {
          title: t("email.quizStudent.areas"),
          rows: v.areas.map((key) => {
            const [title, detail] = quiz.areas[key][v.lang];
            return { text: title, detail, url: link(key) };
          }),
        },
        {
          title: t("email.quizStudent.dutch"),
          rows: v.dutch.map((key) => ({
            text: quiz.areas[key][v.lang][0],
            detail: t("email.quizStudent.dutchOnly"),
            url: link(key),
          })),
        },
      ],
      cta: { label: t("email.quizStudent.book"), url: WHATSAPP },
      footnote: [
        t("email.quizStudent.footnote"),
        ...(replyTo ? [] : [t("email.quizStudent.noReply")]),
        `${t("email.quizStudent.privacy")}: ${page(PAGES[v.lang].privacy)}`,
      ].join(" "),
    },
  );
}

async function tellFounder(
  user: typeof users.$inferSelect,
  v: QuizResult,
  quiz: QuizData,
  invited: boolean,
) {
  const t = translatorFor(user.locale);
  const names = (keys: string[]) =>
    keys.map((key) => ({
      text: quiz.areas[key][user.locale][0],
      detail: quiz.areas[key][user.locale][1],
    }));
  const areas = names(v.areas);
  return send(
    {
      to: user.email,
      subject: t("email.quizTeam.subject", { areas: areas.map((a) => a.text).join(", ") }),
      replyTo: v.email,
      templateKey: "quiz.team",
    },
    {
      brand: "studex",
      lang: user.locale,
      eyebrow: "Studex OS",
      heading: t("email.quizTeam.heading"),
      paragraphs: [
        t("email.quizTeam.intro", { email: v.email, language: t(`languages.${v.lang}`) }),
        t(invited ? "email.quizTeam.invited" : "email.quizTeam.notInvited"),
        t("email.quizTeam.reply"),
      ],
      sections: [
        { title: t("email.quizTeam.areas"), rows: areas },
        { title: t("email.quizTeam.dutch"), rows: names(v.dutch) },
        {
          title: t("email.quizTeam.answers"),
          rows: answered(v, quiz).map((q) => ({
            text: q[user.locale],
            detail: q.options.map((o) => o[user.locale]).join(", "),
          })),
        },
      ],
    },
  );
}

/** The same message as a designed and as a plain email. Whether it was sent. */
async function send(envelope: Omit<OutgoingEmail, "html" | "text">, m: EmailShellInput) {
  const sections = (m.sections ?? []).filter((s) => s.rows.length);
  const line = (r: { text: string; detail?: string }) =>
    `- ${r.text}${r.detail ? `${r.text.endsWith("?") ? "" : ":"} ${r.detail}` : ""}`;
  const plain = [
    m.heading,
    ...m.paragraphs,
    ...(m.cta ? [`${m.cta.label}: ${m.cta.url}`] : []),
    ...sections.map((s) => [s.title, ...s.rows.map(line)].join("\n")),
    ...(m.footnote ? [m.footnote] : []),
  ];
  try {
    const res = await sendEmail({
      ...envelope,
      html: renderEmailShell({ ...m, sections, ctaFirst: true }),
      text: plain.join("\n\n"),
    });
    return res.ok;
  } catch (e) {
    console.error("quiz email failed", e instanceof Error ? e.message : e);
    return false;
  }
}
