import "server-only";
import { asc, count, eq, gte } from "drizzle-orm";
import { emailLog, tradeNames } from "@/db/schema";
import { db } from "@/lib/db";
import { type EmailShellInput, renderEmailShell } from "@/lib/email/layout";
import { type OutgoingEmail, sendEmail } from "@/lib/email/send";
import { env } from "@/lib/env";

/** The website's own WhatsApp link: it doesn't show the number. */
export const WHATSAPP = "https://wa.me/message/XNS5ZW5F5BIFM1";

/**
 * Resend's free plan sends 100 emails a day and a quiz result takes three. Sign-in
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

/** Who the website's automatic emails come from. */
export async function studexSender() {
  const [studex] = await db
    .select()
    .from(tradeNames)
    .where(eq(tradeNames.brand, "studex"))
    .orderBy(asc(tradeNames.sortOrder))
    .limit(1);
  const name = (studex?.senderName ?? studex?.name ?? "Studex").replace(/["\\\r\n]/g, "");
  const address = /<(.+)>/.exec(env().EMAIL_FROM)?.[1] ?? env().EMAIL_FROM;
  const replyTo = studex?.replyToEmail ?? undefined;
  return { name, from: `"${name}" <${address}>`, replyTo };
}

/** The same message as a designed and as a plain email. Whether it was sent. */
export async function sendShell(
  envelope: Omit<OutgoingEmail, "html" | "text">,
  m: EmailShellInput,
) {
  const sections = (m.sections ?? []).filter((s) => s.rows.length);
  const line = (r: { text: string; detail?: string; url?: string }) =>
    `- ${r.text}${r.detail ? `${r.text.endsWith("?") ? "" : ":"} ${r.detail}` : ""}${r.url ? ` ${r.url}` : ""}`;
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
    console.error("website email failed", e instanceof Error ? e.message : e);
    return false;
  }
}
