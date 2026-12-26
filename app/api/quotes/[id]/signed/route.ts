import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { signOnPaper } from "@/lib/agreements/service";
import { getCurrentUser } from "@/lib/auth/session";
import { UserError } from "@/lib/errors";
import { MAX_UPLOAD_BYTES } from "@/lib/files/types";
import { jsonError, sameOrigin } from "@/lib/http";
import { reqDate } from "@/lib/validation/fields";

const schema = z.object({
  quoteId: z.string().uuid(),
  signerIds: z.array(z.string().uuid()).min(1, "agreements.errors.whoSigned"),
  signedOn: reqDate,
  early: z.boolean(),
});

/** The scan of a contract signed by hand (multipart). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return jsonError("unauthorized", 401);
  if (!sameOrigin(req)) return jsonError("forbidden", 403);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES + 100_000)
    return jsonError("files.tooBig", 413);
  const form = await req.formData();
  const file = form.get("file");
  const parsed = schema.safeParse({
    quoteId: (await params).id,
    signerIds: form.getAll("signer"),
    signedOn: form.get("signedOn"),
    early: form.get("early") === "on",
  });
  if (!(file instanceof File) || !file.size) return jsonError("agreements.errors.noScan", 400);
  if (!parsed.success) return jsonError(parsed.error.issues[0].message, 400);
  try {
    const data = new Uint8Array(await file.arrayBuffer());
    await signOnPaper(
      { ...parsed.data, file: { name: file.name, type: file.type, data } },
      user.id,
    );
  } catch (e) {
    if (e instanceof UserError) return jsonError(e.message, 422);
    throw e;
  }
  revalidatePath("/", "layout");
  return NextResponse.json({ ok: true });
}
