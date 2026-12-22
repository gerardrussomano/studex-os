import { clientIp } from "@/lib/http-client-ip";
import { jsonError, pdfResponse } from "@/lib/http";
import { publicInvoice } from "@/lib/invoices/public";
import { invoicePdf } from "@/lib/invoices/issue";
import { rateLimit } from "@/lib/rate-limit";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!(await rateLimit(`public:${await clientIp()}`, 60, 600))) return jsonError("busy", 429);
  const invoice = await publicInvoice((await params).token);
  return invoice ? pdfResponse(() => invoicePdf(invoice.id)) : jsonError("not_found", 404);
}
