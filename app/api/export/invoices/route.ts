import { zipSync } from "fflate";
import { and, asc, gte, isNull, lte, ne } from "drizzle-orm";
import { invoices } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { todayInAmsterdam } from "@/lib/format";
import { disposition, jsonError } from "@/lib/http";
import { translatorFor } from "@/lib/i18n/translator";
import { invoicePdf } from "@/lib/invoices/issue";
import { resolvePeriod } from "@/lib/period";

export const maxDuration = 300;

/** The PDFs of every invoice and credit note issued in a period, in one ZIP. */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError("unauthorized", 401);
  const { year, ...p } = Object.fromEntries(new URL(req.url).searchParams);
  const period = resolvePeriod(year ? { period: year } : p, todayInAmsterdam(), "year");
  const rows = await db
    .select({ id: invoices.id })
    .from(invoices)
    .where(
      and(
        ne(invoices.status, "draft"),
        isNull(invoices.deletedAt),
        gte(invoices.issueDate, period.from),
        lte(invoices.issueDate, period.to),
      ),
    )
    .orderBy(asc(invoices.number));
  const files: Record<string, Uint8Array> = {};
  for (const { id } of rows) {
    const { name, data } = await invoicePdf(id);
    files[name] = data;
  }
  const t = translatorFor(user.locale);
  const name = `${t("invoices.zipName")}-${period.key ?? `${period.from}-${period.to}`}.zip`;
  return new Response(new Uint8Array(zipSync(files, { level: 0 })), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": disposition("attachment", name),
      "Cache-Control": "private, no-store",
    },
  });
}
