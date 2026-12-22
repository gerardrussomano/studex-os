import "server-only";
import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { UserError } from "@/lib/errors";

/** RFC 5987 Content-Disposition with an ASCII fallback. */
export function disposition(kind: "inline" | "attachment", name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}
export function download(data: Uint8Array | string, name: string, contentType: string) {
  const body = typeof data === "string" ? data : new Uint8Array(data);
  return new Response(body as BodyInit, {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": disposition("attachment", name),
      "Cache-Control": "private, no-store",
    },
  });
}
/** Mutating route handlers: the browser's Origin must be this app (CSRF defence in depth). */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  return new URL(origin).host === host || origin === new URL(env().APP_URL).origin;
}
export const jsonError = (error: string, status: number) =>
  NextResponse.json({ error }, { status });

/** A document to read in the browser. */
export async function pdfResponse(read: () => Promise<{ name: string; data: Uint8Array }>) {
  try {
    const { name, data } = await read();
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": disposition("inline", name),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof UserError && e.message === "common.notFound")
      return jsonError("not_found", 404);
    throw e;
  }
}
