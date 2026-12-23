import { NextResponse } from "next/server";
import { runDaily } from "@/lib/cron/daily";
import { validCronAuth } from "@/lib/cron/run";
import { env } from "@/lib/env";

export const maxDuration = 300;

/** Vercel Cron calls this with "Authorization: Bearer CRON_SECRET". */
export async function GET(req: Request) {
  if (!validCronAuth(req.headers.get("authorization"), env().CRON_SECRET))
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const r = await runDaily();
  const failed = Object.values("results" in r ? (r.results ?? {}) : {}).includes("error");
  return NextResponse.json({ status: r.status }, { status: failed ? 500 : 200 });
}
