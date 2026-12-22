import { getCurrentUser } from "@/lib/auth/session";
import { pdfResponse, jsonError } from "@/lib/http";
import { invoicePdf } from "@/lib/invoices/issue";
import { isUuid } from "@/lib/utils";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getCurrentUser())) return jsonError("unauthorized", 401);
  const { id } = await params;
  return isUuid(id) ? pdfResponse(() => invoicePdf(id)) : jsonError("not_found", 404);
}
