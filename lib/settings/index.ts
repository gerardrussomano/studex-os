import "server-only";
import { eq } from "drizzle-orm";
import { db, type Tx } from "@/lib/db";
import { settings } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { parseSetting, settingsDefaults, type SettingKey, type SettingValue } from "./schema";

/** Inside a transaction pass `tx`: on Vercel there is a single connection, and it is taken. */
export async function getSetting<K extends SettingKey>(
  key: K,
  reader: Tx | typeof db = db,
): Promise<SettingValue<K>> {
  const [row] = await reader.select().from(settings).where(eq(settings.key, key));
  if (!row) return settingsDefaults[key];
  return parseSetting(key, row.value);
}

/** Validated, audited write. */
export async function setSetting<K extends SettingKey>(
  key: K,
  value: SettingValue<K>,
  userId: string,
) {
  const parsed = parseSetting(key, value);
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(settings).where(eq(settings.key, key));
    await tx
      .insert(settings)
      .values({ key, value: parsed, updatedBy: userId })
      .onConflictDoUpdate({ target: settings.key, set: { value: parsed, updatedBy: userId } });
    await recordAudit(
      {
        userId,
        action: before ? "update" : "create",
        entityType: "setting",
        entityId: key,
        before: before ? { value: before.value } : null,
        after: { value: parsed },
      },
      tx,
    );
  });
}
