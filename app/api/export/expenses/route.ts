import { getCurrentUser } from "@/lib/auth/session";
import { getBrandFilter } from "@/lib/brand-filter";
import { expenseCsv } from "@/lib/book/export";
import { listExpenses } from "@/lib/book/expenses";
import { todayInAmsterdam } from "@/lib/format";
import { download, jsonError } from "@/lib/http";
import { translatorFor } from "@/lib/i18n/translator";
import { resolvePeriod } from "@/lib/period";
import { isUuid } from "@/lib/utils";

/** The expenses as filtered on screen. */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError("unauthorized", 401);
  const p = Object.fromEntries(new URL(req.url).searchParams);
  const period = resolvePeriod(p, todayInAmsterdam(), "quarter");
  const t = translatorFor(user.locale);
  const rows = await listExpenses({
    from: period.from,
    to: period.to,
    brand: await getBrandFilter(),
    q: p.q || undefined,
    categoryId: isUuid(p.category ?? "") ? p.category : undefined,
    owed: p.show === "owed",
    noReceipt: p.show === "noReceipt",
    archived: p.show === "archived",
  });
  return download(
    expenseCsv(t, rows, user.locale),
    `${t("book.export.files.expenses")}-${period.key ?? `${period.from}-${period.to}`}.csv`,
    "text/csv; charset=utf-8",
  );
}
