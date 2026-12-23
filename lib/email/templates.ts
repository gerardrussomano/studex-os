import "server-only";
import { and, eq, isNull, or } from "drizzle-orm";
import { emailTemplates } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { docTranslator, type DocLanguage, fillTemplate } from "@/lib/i18n/documents";
import type { TemplateKey } from "./template-keys";

export { TEMPLATE_KEYS, type TemplateKey, TEMPLATE_VALUES } from "./template-keys";

/** The text to use: the trade name's own, else the general one, else the original. */
export async function readTemplate(
  key: TemplateKey,
  language: DocLanguage,
  tradeNameId: string | null,
) {
  const rows = await db
    .select()
    .from(emailTemplates)
    .where(
      and(
        eq(emailTemplates.key, key),
        eq(emailTemplates.language, language),
        tradeNameId
          ? or(isNull(emailTemplates.tradeNameId), eq(emailTemplates.tradeNameId, tradeNameId))
          : isNull(emailTemplates.tradeNameId),
      ),
    );
  const own = rows.find((r) => r.tradeNameId === tradeNameId) ?? rows[0];
  if (own) return { subject: own.subject, body: own.body, custom: own.tradeNameId === tradeNameId };
  const t = docTranslator(language);
  return {
    subject: t.raw(`emails.${key}.subject`),
    body: t.raw(`emails.${key}.body`),
    custom: false,
  };
}
export async function fillEmail(
  key: TemplateKey,
  language: DocLanguage,
  tradeNameId: string,
  values: Record<string, string>,
) {
  const tpl = await readTemplate(key, language, tradeNameId);
  return { subject: fillTemplate(tpl.subject, values), body: fillTemplate(tpl.body, values) };
}

export async function saveTemplateText(
  v: { key: TemplateKey; tradeNameId: string | null; language: DocLanguage } & (
    { subject: string; body: string } | { reset: true }
  ),
  userId: string,
) {
  const where = and(
    eq(emailTemplates.key, v.key),
    eq(emailTemplates.language, v.language),
    v.tradeNameId
      ? eq(emailTemplates.tradeNameId, v.tradeNameId)
      : isNull(emailTemplates.tradeNameId),
  );
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(emailTemplates).where(where).for("update");
    if ("reset" in v) await tx.delete(emailTemplates).where(where);
    else if (before)
      await tx
        .update(emailTemplates)
        .set({ subject: v.subject, body: v.body, updatedBy: userId })
        .where(where);
    else
      await tx.insert(emailTemplates).values({
        key: v.key,
        tradeNameId: v.tradeNameId,
        language: v.language,
        subject: v.subject,
        body: v.body,
        updatedBy: userId,
      });
    await recordAudit(
      {
        userId,
        action: "reset" in v ? "delete" : before ? "update" : "create",
        entityType: "email_template",
        entityId: `${v.key}:${v.language}`,
        before,
        after: "reset" in v ? null : { subject: v.subject, body: v.body },
      },
      tx,
    );
  });
}
