/** Upload rules, shared by the browser (early feedback) and the server (enforced). */
export const MAX_UPLOAD_BYTES = 4_000_000; // Vercel functions accept request bodies up to 4.5 MB
export const UPLOAD_TYPES = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "text/plain": "txt",
  "text/csv": "csv",
} as const;
export const RECEIPT_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
export const PREVIEWABLE = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

/** The type according to the first bytes; the browser's claim is not trusted. */
export function sniffType(b: Uint8Array): string | null {
  const has = (sig: number[], at = 0) => sig.every((x, i) => b[at + i] === x);
  if (has([0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf";
  if (has([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (has([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (has([0x52, 0x49, 0x46, 0x46]) && has([0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  if (has([0x50, 0x4b, 0x03, 0x04])) return "application/zip";
  if (!b.subarray(0, 4096).includes(0)) return "text/plain";
  return null;
}

/** The content type to store, or null when the file isn't accepted. */
export function acceptedType(declared: string, name: string, b: Uint8Array): string | null {
  const sniffed = sniffType(b);
  if (!sniffed) return null;
  if (sniffed === "application/zip") {
    if (/\.docx$/i.test(name))
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    if (/\.xlsx$/i.test(name))
      return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    return null;
  }
  if (sniffed === "text/plain") {
    if (/\.csv$/i.test(name)) return "text/csv";
    return /\.txt$/i.test(name) || declared === "text/plain" ? "text/plain" : null;
  }
  return sniffed;
}
/** The same for a name somebody typed: "2026/2027" becomes "2026-2027". */
export const typedFileName = (name: string) => safeFileName(name.replace(/\s*[\\/]+\s*/g, "-"));
/** A safe display/download name: no paths, no control characters. */
export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";

  const clean = base.replace(/[\u0000-\u001f\u007f"<>|:*?]/g, "").trim();
  return clean.slice(0, 160) || "archivo";
}
