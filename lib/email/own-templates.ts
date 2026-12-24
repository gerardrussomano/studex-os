import "server-only";
import { asc, eq } from "drizzle-orm";
import { emailTemplates, messageTemplates } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import type { DocLanguage } from "@/lib/i18n/doc-format";
import { type OwnKey, ownKey } from "./template-keys";

/** The founders' own templates, by name. */
export async function listOwnTemplates() {
  const rows = await db.select().from(messageTemplates).orderBy(asc(messageTemplates.name));
  return rows.map((r) => ({ id: r.id, name: r.name, key: ownKey(r.id) }));
}

/** Adds one with its first text, for both trade names. Other languages are added in Settings. */
export async function createOwnTemplate(
  v: { name: string; language: DocLanguage; subject: string; body: string },
  userId: string,
): Promise<OwnKey> {
  return db.transaction(async (tx) => {
    const [after] = await tx
      .insert(messageTemplates)
      .values({ name: v.name, createdBy: userId })
      .returning();
    const key = ownKey(after.id);
    await tx.insert(emailTemplates).values({
      key,
      language: v.language,
      subject: v.subject,
      body: v.body,
      updatedBy: userId,
    });
    await recordAudit(
      { userId, action: "create", entityType: "message_template", entityId: after.id, after },
      tx,
    );
    return key;
  });
}
export async function renameOwnTemplate(id: string, name: string, userId: string) {
  await db.transaction(async (tx) => {
    const [before] = await tx
      .select()
      .from(messageTemplates)
      .where(eq(messageTemplates.id, id))
      .for("update");
    if (!before) throw new UserError("common.notFound");
    const [after] = await tx
      .update(messageTemplates)
      .set({ name })
      .where(eq(messageTemplates.id, id))
      .returning();
    await recordAudit(
      { userId, action: "update", entityType: "message_template", entityId: id, before, after },
      tx,
    );
  });
}
/** The template and its texts in every language. Emails already sent stay as they were. */
export async function deleteOwnTemplate(id: string, userId: string) {
  await db.transaction(async (tx) => {
    const [before] = await tx
      .delete(messageTemplates)
      .where(eq(messageTemplates.id, id))
      .returning();
    if (!before) throw new UserError("common.notFound");
    const texts = await tx
      .delete(emailTemplates)
      .where(eq(emailTemplates.key, ownKey(id)))
      .returning();
    await recordAudit(
      {
        userId,
        action: "delete",
        entityType: "message_template",
        entityId: id,
        before: { ...before, texts },
      },
      tx,
    );
  });
}
