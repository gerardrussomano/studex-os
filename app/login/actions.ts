"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import { z } from "zod";
import { signIn } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { authMethods, env } from "@/lib/env";
import { isAllowedEmail, normaliseEmail } from "@/lib/auth/allow-list";

function safeNext(next: unknown): string {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}

export async function signInWithGoogleAction(formData: FormData) {
  if (!authMethods(env()).google) redirect("/login?error=Default");
  const ip = await clientIp();
  if (!(await rateLimit(`auth:google:${ip}`, 20, 15 * 60))) redirect("/login?error=RateLimited");
  await signIn("google", { redirectTo: safeNext(formData.get("next")) });
}

/**
 * Magic link. Rate-limited per IP and per address. The response is the same
 * whether or not the address is allowed, so the allow-list can't be probed;
 * Auth.js's signIn callback refuses non-allowed addresses before any email.
 */
export async function signInWithEmailAction(formData: FormData) {
  if (!authMethods(env()).magicLink) redirect("/login?error=Default");
  const parsed = z.string().trim().email().max(254).safeParse(formData.get("email"));
  if (!parsed.success) redirect("/login?error=InvalidEmail");
  const email = normaliseEmail(parsed.data)!;
  const ip = await clientIp();
  const okIp = await rateLimit(`auth:email:ip:${ip}`, 10, 15 * 60);
  const okEmail = await rateLimit(`auth:email:addr:${email}`, 5, 60 * 60);
  if (!okIp || !okEmail) redirect("/login?error=RateLimited");
  if (!isAllowedEmail(email, env().ALLOWED_EMAILS)) redirect("/login/check-email");
  try {
    await signIn("resend", { email, redirectTo: safeNext(formData.get("next")) });
  } catch (e) {
    if (e instanceof AuthError) redirect("/login/check-email");
    throw e;
  }
}
