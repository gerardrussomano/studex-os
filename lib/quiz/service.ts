import "server-only";
import { z } from "zod";
import { users } from "@/db/schema";
import { isAllowedEmail } from "@/lib/auth/allow-list";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { translatorFor } from "@/lib/i18n/translator";
import { sendShell, studexSender, WHATSAPP } from "@/lib/website/mail";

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

const PAGES = {
  es: { quiz: "test-que-estudiar-holanda.html", privacy: "privacidad.html" },
  ca: { quiz: "ca-test-que-estudiar-holanda.html", privacy: "ca-privacitat.html" },
  en: { quiz: "en-quiz-what-to-study-netherlands.html", privacy: "en-privacy.html" },
} as const;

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
  const { name, from, replyTo } = await studexSender();
  const page = (file: string) => `${env().SITE_URL}/${file}`;
  const link = (key: string) => `${page(PAGES[v.lang].quiz)}#${key}`;
  return sendShell(
    {
      to: v.email,
      subject: t("email.quizStudent.subject"),
      from,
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
  return sendShell(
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
