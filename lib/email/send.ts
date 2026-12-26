import "server-only";
import { Resend } from "resend";
import { eq } from "drizzle-orm";
import { env } from "@/lib/env";
import { db } from "@/lib/db";
import { emailLog } from "@/db/schema";

export interface Attachment {
  filename: string;
  content: Buffer;
  contentType?: string;
}
export interface OutgoingEmail {
  to: string;
  /** Somebody who gets a copy, such as the parent who pays. */
  cc?: string | null;
  subject: string;
  html: string;
  text: string;
  from?: string;
  replyTo?: string;
  templateKey?: string;
  entityType?: string;
  entityId?: string;
  attachments?: Attachment[];
}

/**
 * Sends through Resend and records it in email_log. Without RESEND_API_KEY
 * the email is printed to the server console, but only locally: on Vercel
 * sending returns ok: false instead (and the magic-link sign-in is off).
 */
export async function sendEmail(
  msg: OutgoingEmail,
): Promise<{ ok: boolean; id?: string; logId?: string; error?: string }> {
  const { RESEND_API_KEY, EMAIL_FROM } = env();
  const [log] = await db
    .insert(emailLog)
    .values({
      to: msg.to,
      cc: msg.cc,
      subject: msg.subject,
      templateKey: msg.templateKey,
      entityType: msg.entityType,
      entityId: msg.entityId,
    })
    .returning({ id: emailLog.id });

  // A preview behaves as on a founder's computer: nothing goes out, and it goes on.
  if (!RESEND_API_KEY && process.env.VERCEL && process.env.VERCEL_ENV !== "preview") {
    // Never print emails (they may hold sign-in links) to deployment logs.
    await db
      .update(emailLog)
      .set({ status: "failed", error: "RESEND_API_KEY is not set" })
      .where(eqId(log.id));
    return { ok: false, error: "not_configured" };
  }
  if (!RESEND_API_KEY) {
    console.info(
      `[email:dev] to=${msg.to}${msg.cc ? ` cc=${msg.cc}` : ""} subject="${msg.subject}"\n${msg.text}`,
    );
    await db.update(emailLog).set({ status: "sent" }).where(eqId(log.id));
    return { ok: true, logId: log.id };
  }
  const resend = new Resend(RESEND_API_KEY);
  const { data, error } = await resend.emails.send({
    from: msg.from ?? EMAIL_FROM,
    to: msg.to,
    cc: msg.cc ?? undefined,
    subject: msg.subject,
    html: msg.html,
    text: msg.text,
    replyTo: msg.replyTo,
    attachments: msg.attachments,
  });
  await db
    .update(emailLog)
    .set(
      error
        ? { status: "failed", error: error.message }
        : { status: "sent", providerMessageId: data?.id },
    )
    .where(eqId(log.id));
  return { ok: !error, id: data?.id, logId: log.id, error: error?.message };
}

function eqId(id: string) {
  return eq(emailLog.id, id);
}
