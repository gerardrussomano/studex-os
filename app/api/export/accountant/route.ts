import { getCurrentUser } from "@/lib/auth/session";
import { accountantZip } from "@/lib/book/export";
import { todayInAmsterdam } from "@/lib/format";
import { disposition, jsonError } from "@/lib/http";
import { translatorFor } from "@/lib/i18n/translator";
import { resolvePeriod } from "@/lib/period";

export const maxDuration = 300;

/** Everything the accountant needs for a period, in one ZIP. */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError("unauthorized", 401);
  const p = Object.fromEntries(new URL(req.url).searchParams);
  const period = resolvePeriod(p, todayInAmsterdam(), "quarter");
  const t = translatorFor(user.locale);
  const name = `${t("book.export.file")}-${period.key ?? `${period.from}-${period.to}`}.zip`;
  return new Response(await accountantZip(t, period, user.locale), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": disposition("attachment", name),
      "Cache-Control": "private, no-store",
    },
  });
}
