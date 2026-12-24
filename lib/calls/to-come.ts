import "server-only";
import { and, eq, gt, inArray } from "drizzle-orm";
import { calls } from "@/db/schema";
import type { Tx } from "@/lib/db";
import { UserError } from "@/lib/errors";

/** Whoever we still have to call can't be deleted: they were sent a link. */
export async function assertNoCalls(
  tx: Tx,
  who: { contactId: string } | { organisationId: string },
) {
  const n = await tx.$count(
    calls,
    and(
      "contactId" in who
        ? eq(calls.contactId, who.contactId)
        : eq(calls.organisationId, who.organisationId),
      inArray(calls.status, ["pending", "booked"]),
      gt(calls.endsAt, new Date()),
    ),
  );
  if (n) throw new UserError("crm.errors.hasCalls");
}
