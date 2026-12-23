import { clientIp } from "@/lib/http-client-ip";
import { jsonError } from "@/lib/http";
import { handleWebhook, provider } from "@/lib/payments/service";
import { rateLimit } from "@/lib/rate-limit";

/**
 * Mollie says "something changed on payment tr_…". It isn't signed, so nothing
 * in it is believed: the payment is read back from Mollie with our own key.
 * An error answer makes Mollie try again later.
 */
export async function POST(req: Request) {
  if (!provider()) return jsonError("not_configured", 404);
  if (!(await rateLimit(`webhook:${await clientIp()}`, 300, 60))) return jsonError("busy", 429);
  const id = new URLSearchParams((await req.text()).slice(0, 2000)).get("id") ?? "";
  if (!/^tr_\w{1,60}$/.test(id)) return new Response(null, { status: 200 });
  try {
    await handleWebhook(id);
    return new Response(null, { status: 200 });
  } catch (e) {
    console.error("mollie webhook", e instanceof Error ? e.message : e);
    return jsonError("retry", 500);
  }
}
