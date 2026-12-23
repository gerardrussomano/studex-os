import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { readFileContent } from "@/lib/files/service";
import { PREVIEWABLE } from "@/lib/files/types";
import { disposition, jsonError } from "@/lib/http";

/** Serves a private file to a signed-in co-founder. The only way to read stored files. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getCurrentUser())) return jsonError("unauthorized", 401);
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return jsonError("not_found", 404);
  const url = new URL(req.url);
  const version = Number(url.searchParams.get("v")) || undefined;
  const res = await readFileContent(id, version);
  if (!res) return jsonError("not_found", 404);
  const inline = PREVIEWABLE.has(res.contentType) && !url.searchParams.has("download");
  return new Response(new Uint8Array(res.data), {
    headers: {
      "Content-Type": res.contentType,
      "Content-Disposition": disposition(inline ? "inline" : "attachment", res.file.originalName),
      "Cache-Control": "private, no-store",
      // A stored file can never run script or load anything.
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'",
      "X-Frame-Options": "SAMEORIGIN",
    },
  });
}
