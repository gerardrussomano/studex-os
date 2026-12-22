import "server-only";
import { and, desc, eq, gte, isNull, lte } from "drizzle-orm";
import { mileageEntries, projects, users } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { getSetting } from "@/lib/settings";
import type { MileageValues } from "./schemas";

export async function saveMileage(v: MileageValues, userId: string) {
  const { centsPerKm } = await getSetting("mileage.rate");
  await db.transaction(async (tx) => {
    const [before] = v.id
      ? await tx.select().from(mileageEntries).where(eq(mileageEntries.id, v.id)).for("update")
      : [];
    if (v.id && (!before || before.deletedAt)) throw new UserError("common.notFound");
    // A trip keeps the rate of the day it was logged.
    const rate = before?.rateCentsPerKm ?? centsPerKm;
    if (rate === null) throw new UserError("book.errors.noMileageRate");
    const km = Math.round(v.km * (v.roundTrip ? 2 : 1) * 10) / 10;
    const values = {
      userId: v.userId,
      date: v.date,
      fromLocation: v.fromLocation,
      toLocation: v.toLocation,
      km: String(km),
      purpose: v.purpose,
      projectId: v.projectId,
      rateCentsPerKm: rate,
      amountCents: Math.round((Math.round(km * 10) * rate) / 10),
    };
    const [after] = before
      ? await tx
          .update(mileageEntries)
          .set(values)
          .where(eq(mileageEntries.id, before.id))
          .returning()
      : await tx.insert(mileageEntries).values(values).returning();
    await recordAudit(
      {
        userId,
        action: before ? "update" : "create",
        entityType: "mileage",
        entityId: after.id,
        before,
        after,
      },
      tx,
    );
  });
}
export async function deleteMileage(id: string, userId: string) {
  await db.transaction(async (tx) => {
    const [before] = await tx
      .select()
      .from(mileageEntries)
      .where(eq(mileageEntries.id, id))
      .for("update");
    if (!before || before.deletedAt) throw new UserError("common.notFound");
    await tx.update(mileageEntries).set({ deletedAt: new Date() }).where(eq(mileageEntries.id, id));
    await recordAudit(
      { userId, action: "delete", entityType: "mileage", entityId: id, before },
      tx,
    );
  });
}
export const listMileage = async (f: { from: string; to: string; userId?: string }) =>
  (
    await db
      .select({
        trip: mileageEntries,
        projectName: projects.name,
        tradeNameId: projects.tradeNameId,
        userName: users.name,
        userEmail: users.email,
      })
      .from(mileageEntries)
      .innerJoin(users, eq(users.id, mileageEntries.userId))
      .leftJoin(projects, eq(projects.id, mileageEntries.projectId))
      .where(
        and(
          isNull(mileageEntries.deletedAt),
          gte(mileageEntries.date, f.from),
          lte(mileageEntries.date, f.to),
          f.userId ? eq(mileageEntries.userId, f.userId) : undefined,
        ),
      )
      .orderBy(desc(mileageEntries.date), desc(mileageEntries.createdAt))
  ).map(({ trip, userName, userEmail, ...r }) => ({
    ...trip,
    ...r,
    userName: userName ?? userEmail,
  }));
