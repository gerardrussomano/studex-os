"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { UserError } from "@/lib/errors";
import { clientIp } from "@/lib/http-client-ip";
import { acceptQuote, quoteByToken } from "@/lib/quotes/service";
import { rateLimit } from "@/lib/rate-limit";

const schema = z.object({
  token: z.string().max(100),
  name: z.string().trim().min(3).max(120),
  confirm: z.literal(true),
});
export type PublicError = "name" | "confirm" | "busy" | "unexpected";

/** Public: whoever holds the link may accept the quote once. */
export async function acceptQuoteAction(input: unknown): Promise<PublicError | null> {
  const ip = await clientIp();
  if (!(await rateLimit(`accept:${ip}`, 10, 600))) return "busy";
  const v = schema.safeParse(input);
  if (!v.success) {
    const field = v.error.issues[0]?.path[0];
    return field === "name" || field === "confirm" ? field : "unexpected";
  }
  const quote = await quoteByToken(v.data.token);
  if (!quote) return "unexpected";
  try {
    await acceptQuote(quote.id, { name: v.data.name, ip, userId: null });
  } catch (e) {
    // Expired or withdrawn meanwhile: the page says so once it reloads.
    if (!(e instanceof UserError)) throw e;
  }
  revalidatePath(`/q/${v.data.token}`);
  return null;
}
