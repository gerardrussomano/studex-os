import { getCurrentUser } from "@/lib/auth/session";
import { bookTables, reportPdf } from "@/lib/book/export";
import { toCsv } from "@/lib/csv";
import { todayInAmsterdam } from "@/lib/format";
import { download, jsonError } from "@/lib/http";
import { translatorFor } from "@/lib/i18n/translator";
import { resolvePeriod } from "@/lib/period";
import { periodTitle } from "@/lib/period-title";

/** Profit and loss (default) or ?report=vat, as ?format=csv or pdf. */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError("unauthorized", 401);
  const p = Object.fromEntries(new URL(req.url).searchParams);
  const today = todayInAmsterdam();
  const period = resolvePeriod(p, today, "quarter");
  const t = translatorFor(user.locale);
  const kind = p.report === "vat" ? "vat" : "pnl";
  const name = `${t(`book.export.files.${kind}`)}-${period.key ?? `${period.from}-${period.to}`}`;
  if (p.format !== "pdf") {
    const { tables } = await bookTables(t, period, user.locale);
    return download(toCsv(tables[kind]), `${name}.csv`, "text/csv; charset=utf-8");
  }
  const pdf = await reportPdf(t, kind, period, {
    locale: user.locale,
    today,
    period: periodTitle(t, period, user.locale),
  });
  return download(pdf, `${name}.pdf`, "application/pdf");
}
