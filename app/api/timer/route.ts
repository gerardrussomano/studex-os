import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { jsonError } from "@/lib/http";
import { getTimer } from "@/lib/time/service";

/** When the signed-in user's timer started, so open pages notice other devices. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return jsonError("unauthorized", 401);
  const timer = await getTimer(user.id);
  return NextResponse.json(
    { startedAt: timer?.startedAt.getTime() ?? null },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
