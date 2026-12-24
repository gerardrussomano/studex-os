import "server-only";
import { UserError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";

/** Emails to customers: a mistake in a loop shouldn't empty the address book. */
export async function mayEmail(userId: string) {
  if (!(await rateLimit(`mail:${userId}`, 60, 3600)))
    throw new UserError("invoices.errors.tooMany");
}
