import "server-only";
import type { tradeNames } from "@/db/schema";
import { UserError } from "@/lib/errors";
import type { DocLanguage } from "@/lib/i18n/doc-format";
import { customerEmailHtml, oneLine } from "./customer-html";
import { type Attachment, sendEmail } from "./send";

export interface CustomerEmail {
  tradeName: typeof tradeNames.$inferSelect;
  language: DocLanguage;
  to: string;
  cc?: string | null;
  subject: string;
  body: string;
  cta?: { label: string; url: string };
  attachments?: Attachment[];
  templateKey: string;
  entityType: "invoice" | "quote" | "contact" | "organisation" | "call";
  entityId: string;
}
/** An email to a customer in the trade name's design. Returns the log id; throws if it wasn't sent. */
export async function sendCustomerEmail(m: CustomerEmail): Promise<string | undefined> {
  const name = m.tradeName.senderName ?? m.tradeName.name;
  const res = await sendEmail({
    to: m.to,
    cc: m.cc && m.cc.toLowerCase() !== m.to.toLowerCase() ? m.cc : null,
    subject: oneLine(m.subject),
    from: m.tradeName.senderEmail
      ? `"${name.replace(/["\\\r\n]/g, "")}" <${m.tradeName.senderEmail}>`
      : undefined,
    replyTo: m.tradeName.replyToEmail ?? m.tradeName.senderEmail ?? undefined,
    html: customerEmailHtml({ ...m, brand: m.tradeName.brand, tradeName: m.tradeName.name }),
    text: m.cta ? `${m.body}\n\n${m.cta.label}: ${m.cta.url}` : m.body,
    templateKey: m.templateKey,
    entityType: m.entityType,
    entityId: m.entityId,
    attachments: m.attachments,
  });
  if (!res.ok) {
    const document = m.entityType === "invoice" || m.entityType === "quote";
    throw new UserError(
      res.error !== "not_configured"
        ? "invoices.errors.email"
        : document
          ? "invoices.errors.emailOff"
          : "send.errors.emailOff",
    );
  }
  return res.logId;
}
