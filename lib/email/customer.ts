import "server-only";
import type { tradeNames } from "@/db/schema";
import { UserError } from "@/lib/errors";
import type { DocLanguage } from "@/lib/i18n/documents";
import { renderEmailShell } from "./layout";
import { sendEmail } from "./send";
import type { TemplateKey } from "./templates";

export interface CustomerEmail {
  tradeName: typeof tradeNames.$inferSelect;
  language: DocLanguage;
  to: string;
  subject: string;
  body: string;
  cta?: { label: string; url: string };
  attachments?: { filename: string; content: Buffer }[];
  templateKey: TemplateKey;
  entityType: "invoice" | "quote";
  entityId: string;
}
/** An email to a customer in the trade name's design. Returns the log id; throws if it wasn't sent. */
export async function sendCustomerEmail(m: CustomerEmail): Promise<string | undefined> {
  const name = m.tradeName.senderName ?? m.tradeName.name;
  // The subject may hold a customer's text: one line only.
  const subject = m.subject.replace(/\s+/g, " ").trim();
  const res = await sendEmail({
    to: m.to,
    subject,
    from: m.tradeName.senderEmail
      ? `"${name.replace(/["\\\r\n]/g, "")}" <${m.tradeName.senderEmail}>`
      : undefined,
    replyTo: m.tradeName.replyToEmail ?? m.tradeName.senderEmail ?? undefined,
    html: renderEmailShell({
      brand: m.tradeName.brand,
      lang: m.language,
      eyebrow: m.tradeName.name,
      heading: subject,
      paragraphs: m.body.split(/\n{2,}/).filter((p) => p.trim()),
      cta: m.cta,
    }),
    text: m.cta ? `${m.body}\n\n${m.cta.label}: ${m.cta.url}` : m.body,
    templateKey: m.templateKey,
    entityType: m.entityType,
    entityId: m.entityId,
    attachments: m.attachments,
  });
  if (!res.ok)
    throw new UserError(
      res.error === "not_configured" ? "invoices.errors.emailOff" : "invoices.errors.email",
    );
  return res.logId;
}
