import { publicLink } from "@/lib/agreements/public";
import { agreementPdf } from "@/lib/agreements/service";
import { clientIp } from "@/lib/http-client-ip";
import { jsonError, pdfResponse } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";

/** The document to sign, or the signed one once everybody has. Only with a link that works. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!(await rateLimit(`public:${await clientIp()}`, 60, 600))) return jsonError("busy", 429);
  const found = await publicLink((await params).token);
  return found?.state === "ok" && found.quote.contractSnapshot
    ? pdfResponse(() => agreementPdf(found.quote.id))
    : jsonError("not_found", 404);
}
