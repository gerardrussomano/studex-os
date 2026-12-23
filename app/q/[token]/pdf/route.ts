import { clientIp } from "@/lib/http-client-ip";
import { jsonError, pdfResponse } from "@/lib/http";
import { quoteByToken, quotePdf } from "@/lib/quotes/service";
import { rateLimit } from "@/lib/rate-limit";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!(await rateLimit(`public:${await clientIp()}`, 60, 600))) return jsonError("busy", 429);
  const quote = await quoteByToken((await params).token);
  return quote ? pdfResponse(() => quotePdf(quote.id)) : jsonError("not_found", 404);
}
