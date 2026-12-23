import { MAX_UPLOAD_BYTES } from "@/lib/files/types";

/**
 * Phone photos are often over the 4 MB limit: shrink large images in the
 * browser (longest side 2400 px, JPEG), which keeps receipts readable.
 */
async function shrinkImage(file: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)) return file;
  if (file.size <= 1_500_000 && !/hei[cf]/.test(file.type)) return file;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    if (!blob || (blob.size >= file.size && !/hei[cf]/.test(file.type))) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

export interface UploadedFile {
  id: string;
  name: string;
  contentType?: string;
}
/** Uploads one file; throws an Error whose message is an i18n key. */
export async function uploadFile(file: File, meta: Record<string, string>): Promise<UploadedFile> {
  const f = await shrinkImage(file);
  if (f.size > MAX_UPLOAD_BYTES) throw new Error("files.tooBig");
  const body = new FormData();
  body.set("file", f);
  for (const [k, v] of Object.entries(meta)) body.set(k, v);
  const res = await fetch("/api/files", { method: "POST", body });
  const json = (await res.json().catch(() => ({}))) as UploadedFile & { error?: string };
  if (!res.ok) throw new Error(json.error ?? "common.unexpected");
  return json;
}
