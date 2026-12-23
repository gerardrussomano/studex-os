import { getCurrentUser } from "@/lib/auth/session";
import { todayInAmsterdam } from "@/lib/format";
import { disposition, jsonError } from "@/lib/http";
import { fullExport } from "@/lib/privacy/full-export";
import { rateLimit } from "@/lib/rate-limit";

export const maxDuration = 300;

/** The whole administration: every table and every file, as a ZIP. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return jsonError("unauthorized", 401);
  if (!(await rateLimit(`export-all:${user.id}`, 6, 3600))) return jsonError("busy", 429);
  return new Response(await fullExport(user.id), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": disposition("attachment", `studex-os-${todayInAmsterdam()}.zip`),
      "Cache-Control": "private, no-store",
    },
  });
}
