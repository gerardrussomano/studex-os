import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { giveGuides, guideRequest } from "@/lib/guides/service";
import { jsonError } from "@/lib/http";
import { clientIp } from "@/lib/http-client-ip";
import { sha256 } from "@/lib/links";
import { rateLimit } from "@/lib/rate-limit";
import { emailsLeft } from "@/lib/website/mail";

export const maxDuration = 15;

/**
 * The free guides form on studexconsulting.eu, from the visitor's browser.
 * Anything but a 200 makes the website use its contact form service instead.
 */
export async function POST(req: Request) {
  const site = new URL(env().SITE_URL).origin;
  if (req.headers.get("origin") !== site) return jsonError("forbidden", 403);
  const res = await receive(req);
  res.headers.set("Access-Control-Allow-Origin", site);
  return res;
}

async function receive(req: Request) {
  if (!(await rateLimit(`guides:${await clientIp()}`, 20, 3600))) return jsonError("busy", 429);
  const form = await req.formData().catch(() => null);
  const parsed = guideRequest.safeParse(form ? Object.fromEntries(form) : {});
  if (!parsed.success) return jsonError("invalid", 400);
  // People don't see this field; only robots fill it in.
  if (form?.get("_gotcha")) return NextResponse.json({ ok: true });
  try {
    if (
      !(await rateLimit(`guides:${sha256(parsed.data.email)}`, 3, 86_400)) ||
      !(await emailsLeft())
    )
      return jsonError("busy", 429);
    if (await giveGuides(parsed.data)) return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("guide request", e instanceof Error ? e.message : e);
  }
  return jsonError("not_sent", 503);
}
