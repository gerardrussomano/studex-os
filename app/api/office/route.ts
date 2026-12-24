import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { jsonError } from "@/lib/http";
import { officeView } from "@/lib/office/service";

/** Who is working on what, and the signed-in founder's own chat. The office asks every few seconds. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return jsonError("unauthorized", 401);
  return NextResponse.json(await officeView(user.id), {
    headers: { "Cache-Control": "private, no-store" },
  });
}
