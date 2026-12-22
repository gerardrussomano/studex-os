import { NextResponse } from "next/server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth/session";
import { assertFolder, parsePlace } from "@/lib/documents/service";
import { UserError } from "@/lib/errors";
import { addVersion, assertRecord, saveUpload } from "@/lib/files/service";
import { MAX_UPLOAD_BYTES, RECEIPT_TYPES } from "@/lib/files/types";
import { jsonError, sameOrigin } from "@/lib/http";
import { afterUpload } from "@/lib/files/after-upload";

const meta = z.object({
  /** Receipts are uploaded before their expense exists and linked when it is saved. */
  purpose: z.enum(["attach", "receipt", "version"]),
  entityType: z.enum(["task", "student_document", "contact", "organisation", "project"]).optional(),
  entityId: z.string().uuid().optional(),
  folderId: z.string().uuid().optional(),
  fileId: z.string().uuid().optional(),
});

/** Uploads one private file (multipart: file + where it belongs). */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError("unauthorized", 401);
  if (!sameOrigin(req)) return jsonError("forbidden", 403);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES + 100_000)
    return jsonError("files.tooBig", 413);
  const form = await req.formData();
  const file = form.get("file");
  const parsed = meta.safeParse(
    Object.fromEntries([...form].filter(([k, v]) => k !== "file" && v !== "")),
  );
  if (!(file instanceof File) || !parsed.success) return jsonError("common.invalidField", 400);
  const m = parsed.data;
  const data = new Uint8Array(await file.arrayBuffer());
  const base = { name: file.name, data, declaredType: file.type, userId: user.id };
  try {
    if (m.purpose === "version") {
      if (!m.fileId) return jsonError("common.invalidField", 400);
      const row = await addVersion(m.fileId, base);
      revalidatePath("/", "layout");
      return NextResponse.json({ id: row.id, name: row.originalName });
    }
    if (m.purpose === "attach") {
      if (!m.entityType || !m.entityId) return jsonError("common.invalidField", 400);
      await assertRecord(m.entityType, m.entityId);
      if (m.folderId) {
        const place = parsePlace(`${m.entityType}:${m.entityId}`);
        if (!place) return jsonError("common.invalidField", 400);
        await assertFolder(place, m.folderId);
      }
    }
    const row = await saveUpload({
      ...base,
      entityType: m.purpose === "receipt" ? "expense" : m.entityType,
      entityId: m.purpose === "receipt" ? undefined : m.entityId,
      folderId: m.purpose === "receipt" ? undefined : m.folderId,
      allowed: m.purpose === "receipt" ? RECEIPT_TYPES : undefined,
    });
    await afterUpload(row, user.id);
    revalidatePath("/", "layout");
    return NextResponse.json({ id: row.id, name: row.originalName, contentType: row.contentType });
  } catch (e) {
    if (e instanceof UserError) return jsonError(e.message, 422);
    throw e;
  }
}
