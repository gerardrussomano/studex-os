import "server-only";
import { desc, inArray } from "drizzle-orm";
import { activities, emailLog, type tradeNames } from "@/db/schema";
import { listTradeNames } from "@/lib/company";
import { db } from "@/lib/db";
import { sendCustomerEmail } from "@/lib/email/customer";
import { openGaps } from "@/lib/email/gaps";
import { mayEmail } from "@/lib/email/limit";
import type { AnyKey } from "@/lib/email/template-keys";
import { readTemplate } from "@/lib/email/templates";
import { UserError } from "@/lib/errors";
import { type DocLanguage, fillTemplate } from "@/lib/i18n/doc-format";
import { requireTarget, type SendTarget } from "./customer";
import type { MessageValues } from "./schemas";

type TradeName = typeof tradeNames.$inferSelect;
export async function requireTradeName(id: string): Promise<TradeName> {
  const found = (await listTradeNames()).find((n) => n.id === id);
  if (!found) throw new UserError("common.notFound", "tradeNameId");
  return found;
}

/** What the app fills in, for this customer. */
export const messageValues = (target: SendTarget, tradeName: Pick<TradeName, "name">) => ({
  name: target.proposed.greeting,
  tradeName: tradeName.name,
});

/** The template with the customer's name in it; what only a person knows stays open. */
export async function messageDraft(
  target: SendTarget,
  template: AnyKey | "",
  language: DocLanguage,
  tradeName: TradeName,
) {
  if (!template) return { subject: "", body: "", language };
  const tpl = await readTemplate(template, language, tradeName.id);
  const values = messageValues(target, tradeName);
  return {
    subject: fillTemplate(tpl.subject, values),
    body: fillTemplate(tpl.body, values),
    language: tpl.language,
  };
}

/** Nobody should get an email that still says "{documents}". */
export function assertNoGaps(...texts: string[]) {
  const gaps = openGaps(...texts);
  if (gaps.length) throw new UserError("send.errors.gaps", "body", { gaps: gaps.join(", ") });
}

/** One email to one customer, and a line on their timeline with what it said. */
export async function sendMessage(v: MessageValues, userId: string): Promise<{ href: string }> {
  const target = await requireTarget(v.customer);
  const tradeName = await requireTradeName(v.tradeNameId);
  const values = messageValues(target, tradeName);
  const subject = fillTemplate(v.subject, values);
  const body = fillTemplate(v.body, values);
  assertNoGaps(subject, body);
  await mayEmail(userId);
  const cc = v.copyPayer ? (target.payer?.email ?? null) : null;
  const logId = await sendCustomerEmail({
    tradeName,
    language: v.language,
    to: v.to,
    cc,
    subject,
    body,
    templateKey: v.template || "message",
    entityType: target.contactId ? "contact" : "organisation",
    entityId: (target.contactId ?? target.organisationId)!,
  });
  await db.insert(activities).values({
    type: "email",
    contactId: target.contactId,
    organisationId: target.organisationId,
    title: subject,
    body: `${[v.to, cc].filter(Boolean).join(", ")}\n\n${body}`,
    refTable: "email_log",
    refId: logId,
    createdBy: userId,
  });
  return { href: target.href };
}

const HREF = {
  invoice: "/invoices/",
  quote: "/invoices/quotes/",
  contact: "/contacts/",
  organisation: "/contacts/organisations/",
  call: "/send/calls/",
} as const;
/** The last emails to customers, whoever sent them. */
export async function recentEmails(limit = 20) {
  const rows = await db
    .select()
    .from(emailLog)
    .where(inArray(emailLog.entityType, Object.keys(HREF)))
    .orderBy(desc(emailLog.createdAt))
    .limit(limit);
  return rows.map((r) => ({
    id: r.id,
    at: r.createdAt,
    to: r.to,
    subject: r.subject,
    status: r.status,
    href: r.entityId ? `${HREF[r.entityType as keyof typeof HREF]}${r.entityId}` : null,
  }));
}
