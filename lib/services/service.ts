import "server-only";
import { and, asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { services, tradeNames } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { VAT_CODES } from "@/lib/vat";
import {
  bool,
  optText,
  optUuid,
  reqMoneyPositive,
  reqText,
  reqUuid,
} from "@/lib/validation/fields";
import { SERVICE_KINDS, SERVICE_UNITS } from "./constants";

const LANGS = ["es", "ca", "en", "nl"] as const;
export const serviceSchema = z
  .object({
    id: optUuid,
    tradeNameId: reqUuid,
    kind: z.enum(SERVICE_KINDS),
    unit: z.enum(SERVICE_UNITS),
    priceCents: reqMoneyPositive,
    vatCode: z.enum(VAT_CODES),
    active: bool,
    name_es: reqText(200),
    name_ca: optText(200),
    name_en: optText(200),
    name_nl: optText(200),
    description_es: optText(1000),
    description_ca: optText(1000),
    description_en: optText(1000),
    description_nl: optText(1000),
  })
  .transform((v) => {
    const local = (p: "name" | "description") =>
      Object.fromEntries(LANGS.flatMap((l) => (v[`${p}_${l}`] ? [[l, v[`${p}_${l}`]]] : [])));
    const { id, tradeNameId, kind, unit, priceCents, vatCode, active } = v;
    return {
      id,
      values: {
        tradeNameId,
        kind,
        unit,
        priceCents,
        vatCode,
        active,
        name: local("name"),
        description: local("description"),
      },
    };
  });

export const listServices = () =>
  db
    .select({ service: services, tradeName: tradeNames.name, brand: tradeNames.brand })
    .from(services)
    .innerJoin(tradeNames, eq(tradeNames.id, services.tradeNameId))
    .where(isNull(services.deletedAt))
    .orderBy(asc(tradeNames.sortOrder), asc(services.sortOrder), asc(services.createdAt));

/** Invoices keep their own copy of names and prices, so a change here only affects new ones. */
export async function saveService({ id, values }: z.output<typeof serviceSchema>, userId: string) {
  await db.transaction(async (tx) => {
    const [before] = id
      ? await tx
          .select()
          .from(services)
          .where(and(eq(services.id, id), isNull(services.deletedAt)))
          .for("update")
      : [];
    if (id && !before) throw new UserError("common.notFound");
    const [after] = before
      ? await tx.update(services).set(values).where(eq(services.id, before.id)).returning()
      : await tx
          .insert(services)
          .values({ ...values, sortOrder: 100 })
          .returning();
    await recordAudit(
      {
        userId,
        action: before ? "update" : "create",
        entityType: "service",
        entityId: after.id,
        before,
        after,
      },
      tx,
    );
  });
}
