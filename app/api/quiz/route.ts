import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { clientIp } from "@/lib/http-client-ip";
import { jsonError } from "@/lib/http";
import { sha256 } from "@/lib/links";
import { isFromQuiz, quizResult, readQuiz, sendQuizResult } from "@/lib/quiz/service";
import { rateLimit } from "@/lib/rate-limit";
import { emailsLeft } from "@/lib/website/mail";

export const maxDuration = 30;

/**
 * The quiz on studexconsulting.eu hands in its result here, from the student's
 * browser. Anything but a 200 makes the website send it through its contact
 * form instead, so no result is lost.
 */
export async function POST(req: Request) {
  const site = new URL(env().SITE_URL).origin;
  if (req.headers.get("origin") !== site) return jsonError("forbidden", 403);
  const res = await receive(req);
  res.headers.set("Access-Control-Allow-Origin", site);
  return res;
}

async function receive(req: Request) {
  if (!(await rateLimit(`quiz:${await clientIp()}`, 20, 3600))) return jsonError("busy", 429);
  const form = await req.formData().catch(() => null);
  const parsed = quizResult.safeParse(form ? Object.fromEntries(form) : {});
  if (!parsed.success) return jsonError("invalid", 400);
  // People don't see this field; only robots fill it in.
  if (form?.get("_gotcha")) return NextResponse.json({ ok: true });
  try {
    const quiz = await readQuiz();
    if (!isFromQuiz(parsed.data, quiz)) return jsonError("invalid", 400);
    if (!(await rateLimit(`quiz:${sha256(parsed.data.email)}`, 3, 86_400)) || !(await emailsLeft()))
      return jsonError("busy", 429);
    if (await sendQuizResult(parsed.data, quiz)) return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("quiz result", e instanceof Error ? e.message : e);
  }
  return jsonError("not_sent", 503);
}
