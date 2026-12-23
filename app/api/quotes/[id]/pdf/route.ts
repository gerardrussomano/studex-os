import { getCurrentUser } from "@/lib/auth/session";
import { pdfResponse, jsonError } from "@/lib/http";
import { quotePdf } from "@/lib/quotes/service";
import { isUuid } from "@/lib/utils";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getCurrentUser())) return jsonError("unauthorized", 401);
  const { id } = await params;
  return isUuid(id) ? pdfResponse(() => quotePdf(id)) : jsonError("not_found", 404);
}
