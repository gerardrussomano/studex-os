import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { UserError } from "@/lib/errors";

/**
 * Private file storage. On Vercel: a private Blob store (read-write token, or
 * the store id with Vercel's own OIDC identity). Locally: a folder outside
 * git. Pathnames never leave the server; see /api/files/[id].
 */
export interface FileStorage {
  put(pathname: string, data: Uint8Array, contentType: string): Promise<void>;
  get(pathname: string): Promise<Buffer | null>;
  /** For good. Only for personal data that has to go; everything else is a soft delete. */
  remove(pathnames: string[]): Promise<void>;
}

const blobStorage: FileStorage = {
  async put(pathname, data, contentType) {
    const { put } = await import("@vercel/blob");
    await put(pathname, Buffer.from(data), {
      access: "private",
      contentType,
      addRandomSuffix: false,
      allowOverwrite: false,
    });
  },
  async get(pathname) {
    const { get } = await import("@vercel/blob");
    const res = await get(pathname, { access: "private" });
    if (!res || !res.stream) return null;
    return Buffer.from(await new Response(res.stream).arrayBuffer());
  },
  async remove(pathnames) {
    const { del } = await import("@vercel/blob");
    if (pathnames.length) await del(pathnames);
  },
};

function localStorage(root: string): FileStorage {
  const base = resolve(root);
  const full = (p: string) => {
    const f = join(base, p);
    if (!f.startsWith(`${base}/`)) throw new Error("Invalid file path");
    return f;
  };
  return {
    async put(pathname, data) {
      await mkdir(dirname(full(pathname)), { recursive: true });
      await writeFile(full(pathname), data, { flag: "wx" });
    },
    async get(pathname) {
      try {
        return await readFile(full(pathname));
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw e;
      }
    },
    async remove(pathnames) {
      for (const p of pathnames) await rm(full(p), { force: true });
    },
  };
}

export function storageConfigured(): boolean {
  return (
    !process.env.VERCEL || Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID)
  );
}

export function storage(): FileStorage {
  if (process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID) return blobStorage;
  // Serverless disks are wiped: never pretend a receipt was stored.
  if (process.env.VERCEL) throw new UserError("files.notConfigured");
  return localStorage(process.env.FILES_DIR ?? ".data/files");
}
