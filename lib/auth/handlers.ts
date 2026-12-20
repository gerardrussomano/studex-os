import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handlers } from "./index";
import { rateLimit } from "@/lib/rate-limit";

function clientIp(req: NextRequest): string {
  return (
    req.headers.get("x-real-ip") ??
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"
  );
}

/**
 * The Auth.js endpoints are public, so they get their own per-IP limit: the
 * login page's server actions are not the only way to reach them.
 */
async function limited(req: NextRequest): Promise<NextResponse | null> {
  const { pathname } = req.nextUrl;
  if (!/\/api\/auth\/(signin|callback)\//.test(pathname)) return null;
  const ok = await rateLimit(`auth:endpoint:ip:${clientIp(req)}`, 30, 15 * 60);
  return ok ? null : NextResponse.redirect(new URL("/login?error=RateLimited", req.nextUrl.origin));
}

export async function GET(req: NextRequest) {
  return (await limited(req)) ?? handlers.GET(req);
}

export async function POST(req: NextRequest) {
  return (await limited(req)) ?? handlers.POST(req);
}
