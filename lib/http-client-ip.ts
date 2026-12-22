import "server-only";
import { headers } from "next/headers";

/** The caller's address, for rate limits and the record of who accepted a quote. */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}
