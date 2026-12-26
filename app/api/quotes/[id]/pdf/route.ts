import { agreementPdf } from "@/lib/agreements/service";
import { getCurrentUser } from "@/lib/auth/session";
import { pdfResponse, jsonError } from "@/lib/http";
import { quoteFlow, quotePdf } from "@/lib/quotes/service";
import { isUuid } from "@/lib/utils";

/** `?version=sent`: the contract as it was sent, also when there is a signed one. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getCurrentUser())) return jsonError("unauthorized", 401);
  const { id } = await params;
  if (!isUuid(id)) return jsonError("not_found", 404);
  const sent = new URL(req.url).searchParams.get("version") === "sent";
  return pdfResponse(async () =>
    (await quoteFlow(id)) === "contract"
      ? agreementPdf(id, sent ? "sent" : "current")
      : quotePdf(id),
  );
}
