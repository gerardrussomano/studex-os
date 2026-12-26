import "server-only";
import { and, desc, eq, like, lt } from "drizzle-orm";
import { z } from "zod";
import { emailLog, guideRequests } from "@/db/schema";
import { addMonths, amsterdamToUtc } from "@/lib/dates";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { translatorFor } from "@/lib/i18n/translator";
import { ENQUIRY_MONTHS } from "@/lib/privacy/retention";
import { sendShell, studexSender } from "@/lib/website/mail";

/** The languages the guides exist in, with their files on the website. */
const GUIDES = {
  es: {
    privacy: "privacidad.html",
    files: {
      school: "studex-de-bachillerato-a-paises-bajos.pdf",
      costs: "studex-cuanto-cuesta-paises-bajos.pdf",
      letter: "studex-carta-de-motivacion.pdf",
    },
  },
} as const;
const TITLES = ["school", "costs", "letter"] as const;

const line = (max: number) =>
  z
    .string()
    .max(max)
    .transform((v) => v.replace(/\s+/g, " ").trim());

/** The form as the website sends it. The box's value is the text next to it. */
export const guideRequest = z.object({
  name: line(100).pipe(z.string().min(1)),
  email: z.string().trim().toLowerCase().email().max(254),
  study: line(200).default(""),
  lang: z.enum(["es"]),
  contacto_servicios: line(400).default(""),
});

/** Keeps the request and emails the guides. False when the email didn't go out. */
export async function giveGuides(v: z.infer<typeof guideRequest>): Promise<boolean> {
  const [row] = await db
    .insert(guideRequests)
    .values({
      name: v.name,
      email: v.email,
      study: v.study || null,
      lang: v.lang,
      servicesConsent: Boolean(v.contacto_servicios),
      consentText: v.contacto_servicios || null,
    })
    .returning({ id: guideRequests.id });
  const sent = await sendGuides(v.email, v.lang).catch((e) => {
    console.error("guides email", e instanceof Error ? e.message : e);
    return false;
  });
  // The website then sends the whole request its other way: don't keep it twice.
  if (!sent) await deleteGuideRequest(row.id);
  return sent;
}

/** Only the guides: no offers, and nothing the visitor typed. */
async function sendGuides(to: string, lang: keyof typeof GUIDES) {
  const t = translatorFor(lang);
  const { name, from, replyTo } = await studexSender();
  const { files, privacy } = GUIDES[lang];
  return sendShell(
    { to, subject: t("email.guides.subject"), from, replyTo, templateKey: "guides.student" },
    {
      brand: "studex",
      lang,
      eyebrow: name,
      heading: t("email.guides.heading"),
      paragraphs: [t("email.guides.intro")],
      sections: [
        {
          title: t("email.guides.list"),
          rows: TITLES.map((key) => ({
            text: t(`email.guides.${key}`),
            url: `${env().SITE_URL}/assets/guias/${files[key]}`,
          })),
        },
      ],
      footnote: [
        t("email.guides.footnote"),
        ...(replyTo ? [] : [t("email.guides.noReply")]),
        `${t("email.guides.privacy")}: ${env().SITE_URL}/${privacy}`,
      ].join(" "),
    },
  );
}

export const listGuideRequests = () =>
  db.select().from(guideRequests).orderBy(desc(guideRequests.createdAt)).limit(200);

export const deleteGuideRequest = (id: string) =>
  db.delete(guideRequests).where(eq(guideRequests.id, id));

/**
 * After 12 months, the requests and the record of their emails go. Who agreed to
 * hear from us stays until they unsubscribe, when a founder deletes the request.
 */
export async function forgetGuideRequests(today: string) {
  const before = amsterdamToUtc(addMonths(today, -ENQUIRY_MONTHS));
  await db
    .delete(guideRequests)
    .where(and(eq(guideRequests.servicesConsent, false), lt(guideRequests.createdAt, before)));
  await db
    .delete(emailLog)
    .where(and(like(emailLog.templateKey, "guides.%"), lt(emailLog.createdAt, before)));
}
