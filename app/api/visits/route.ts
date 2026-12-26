import { env } from "@/lib/env";
import { rateLimit } from "@/lib/rate-limit";
import { addToCounts, deviceOf, siteVisit } from "@/lib/website/counts";

const done = () => new Response(null, { status: 204 });

/**
 * Adds one to the day's totals of studexconsulting.eu. The website doesn't read
 * the answer. The visitor's address isn't read or stored here, so the limit is
 * one for everybody together.
 */
export async function POST(req: Request) {
  if (req.headers.get("origin") !== new URL(env().SITE_URL).origin)
    return new Response(null, { status: 403 });
  const device = deviceOf(req.headers.get("user-agent") ?? "");
  if (!device) return done(); // a robot
  try {
    const body = await req.text();
    if (body.length > 1000) return new Response(null, { status: 400 });
    const parsed = siteVisit.safeParse(JSON.parse(body));
    if (!parsed.success) return new Response(null, { status: 400 });
    if (await rateLimit("visits", 3000, 3600)) await addToCounts(parsed.data, device);
  } catch (e) {
    if (e instanceof SyntaxError) return new Response(null, { status: 400 });
    console.error("visit", e instanceof Error ? e.message : e);
  }
  return done();
}
