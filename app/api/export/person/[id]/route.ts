import { getCurrentUser } from "@/lib/auth/session";
import { UserError } from "@/lib/errors";
import { todayInAmsterdam } from "@/lib/format";
import { disposition, jsonError } from "@/lib/http";
import { translatorFor } from "@/lib/i18n/translator";
import { personExport } from "@/lib/privacy/person";
import { rateLimit } from "@/lib/rate-limit";
import { isUuid } from "@/lib/utils";

export const maxDuration = 300;

/** A copy of everything we hold about one person, as a ZIP. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return jsonError("unauthorized", 401);
  const { id } = await params;
  if (!isUuid(id)) return jsonError("not_found", 404);
  if (!(await rateLimit(`export-person:${user.id}`, 30, 3600))) return jsonError("busy", 429);
  const t = translatorFor(user.locale);
  try {
    const body = await personExport(t, id, user.id);
    return new Response(body, {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": disposition(
          "attachment",
          `${t("privacy.files.data")}-${id.slice(0, 8)}-${todayInAmsterdam()}.zip`,
        ),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof UserError) return jsonError("not_found", 404);
    throw e;
  }
}
