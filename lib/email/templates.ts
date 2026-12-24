import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { emailTemplates, messageTemplates } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { docTranslator, type DocLanguage, fillTemplate } from "@/lib/i18n/documents";
import { type AnyKey, isOwnKey } from "./template-keys";

export { TEMPLATE_KEYS, type TemplateKey, TEMPLATE_VALUES } from "./template-keys";

/**
 * The text to use: the trade name's own, else the general one, else the original.
 * A template the founders added may not exist in this language yet; then `language`
 * says which one this is.
 */
export async function readTemplate(
  key: AnyKey,
  language: DocLanguage,
  tradeNameId: string | null,
): Promise<{ subject: string; body: string; custom: boolean; language: DocLanguage }> {
  const rows = (
    await db
      .select()
      .from(emailTemplates)
      .where(eq(emailTemplates.key, key))
      .orderBy(emailTemplates.updatedAt)
  ).filter((r) => !r.tradeNameId || r.tradeNameId === tradeNameId);
  const pick = (lang: DocLanguage) => {
    const here = rows.filter((r) => r.language === lang);
    return here.find((r) => r.tradeNameId === tradeNameId) ?? here[0];
  };
  const found = pick(language) ?? (isOwnKey(key) && rows[0] ? pick(rows[0].language) : undefined);
  if (found)
    return {
      subject: found.subject,
      body: found.body,
      custom: found.tradeNameId === tradeNameId && found.language === language,
      language: found.language,
    };
  if (isOwnKey(key)) throw new UserError("common.notFound");
  const t = docTranslator(language);
  return {
    subject: t.raw(`emails.${key}.subject`),
    body: t.raw(`emails.${key}.body`),
    custom: false,
    language,
  };
}
export async function fillEmail(
  key: AnyKey,
  language: DocLanguage,
  tradeNameId: string,
  values: Record<string, string>,
) {
  const tpl = await readTemplate(key, language, tradeNameId);
  return { subject: fillTemplate(tpl.subject, values), body: fillTemplate(tpl.body, values) };
}

export async function saveTemplateText(
  v: { key: AnyKey; tradeNameId: string | null; language: DocLanguage } & (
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
    if (isOwnKey(v.key)) {
      const [own] = await tx
        .select()
        .from(messageTemplates)
        .where(eq(messageTemplates.id, v.key.slice(4)))
        .for("update");
      if (!own) throw new UserError("common.notFound");
      if ("reset" in v && !v.tradeNameId) {
        // The other languages and brands fall back on these.
        const general = await tx
          .select({ language: emailTemplates.language })
          .from(emailTemplates)
          .where(and(eq(emailTemplates.key, v.key), isNull(emailTemplates.tradeNameId)));
        if (!general.some((g) => g.language !== v.language))
          throw new UserError("emailTexts.errors.lastText");
      }
    }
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
