import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { db, type Tx } from "@/lib/db";
import {
  contacts,
  files,
  fileVersions,
  organisations,
  projects,
  studentDocuments,
  tasks,
} from "@/db/schema";
import { UserError } from "@/lib/errors";
import { acceptedType, MAX_UPLOAD_BYTES, safeFileName, UPLOAD_TYPES } from "./types";
import { storage } from "./storage";

export type FileEntity =
  | "expense"
  | "task"
  | "student_document"
  | "invoice"
  | "quote"
  | "contact"
  | "organisation"
  | "project"
  | "bank_import"
  | "contract";

interface SaveInput {
  name: string;
  data: Uint8Array;
  contentType: string;
  entityType?: FileEntity | null;
  entityId?: string | null;
  folderId?: string | null;
  userId: string | null;
  retainUntil?: Date | null;
}

function newPath(contentType: string) {
  const ext = UPLOAD_TYPES[contentType as keyof typeof UPLOAD_TYPES] ?? "bin";
  return `files/${new Date().getUTCFullYear()}/${randomUUID()}.${ext}`;
}

/** Stores bytes the app itself produced or already checked, and its row. */
export async function saveFile(input: SaveInput, tx: Tx | typeof db = db) {
  const blobPathname = newPath(input.contentType);
  await storage().put(blobPathname, input.data, input.contentType);
  const values = {
    blobPathname,
    contentType: input.contentType,
    sizeBytes: input.data.byteLength,
    uploadedBy: input.userId,
  };
  const [row] = await tx
    .insert(files)
    .values({
      ...values,
      originalName: safeFileName(input.name),
      sha256: createHash("sha256").update(input.data).digest("hex"),
      entityType: input.entityType,
      entityId: input.entityId,
      folderId: input.folderId,
      retainUntil: input.retainUntil,
    })
    .returning();
  await tx.insert(fileVersions).values({ fileId: row.id, version: 1, ...values });
  return row;
}

const OWNERS = { contact: contacts, organisation: organisations, project: projects, task: tasks };
/** The record something is added to must exist, and not be deleted or anonymised. */
export async function assertRecord(type: keyof typeof OWNERS | "student_document", id: string) {
  let owner = { type, id };
  if (type === "student_document") {
    const [d] = await db
      .select({ contactId: studentDocuments.contactId })
      .from(studentDocuments)
      .where(eq(studentDocuments.id, id));
    if (!d) throw new UserError("common.notFound");
    owner = { type: "contact", id: d.contactId };
  }
  const table = OWNERS[owner.type as keyof typeof OWNERS];
  const [row] = await db
    .select({ id: table.id })
    .from(table)
    .where(
      and(
        eq(table.id, owner.id),
        isNull(table.deletedAt),
        owner.type === "contact" ? isNull(contacts.anonymisedAt) : undefined,
      ),
    );
  if (!row) throw new UserError("common.notFound");
}

/** Validates an upload from the browser (size, real type), then stores it. */
export async function saveUpload(
  input: Omit<SaveInput, "contentType"> & { declaredType: string; allowed?: readonly string[] },
) {
  const contentType = checkUpload(input);
  return saveFile({ ...input, contentType });
}
function checkUpload(input: {
  data: Uint8Array;
  declaredType: string;
  name: string;
  allowed?: readonly string[];
}) {
  if (input.data.byteLength === 0) throw new UserError("files.empty");
  if (input.data.byteLength > MAX_UPLOAD_BYTES) throw new UserError("files.tooBig");
  const contentType = acceptedType(input.declaredType, input.name, input.data);
  if (!contentType || (input.allowed && !input.allowed.includes(contentType)))
    throw new UserError("files.badType");
  return contentType;
}

/** A new version of an existing file; earlier versions stay readable. */
export async function addVersion(
  fileId: string,
  input: { name: string; data: Uint8Array; declaredType: string; userId: string },
) {
  const contentType = checkUpload(input);
  const blobPathname = newPath(contentType);
  await storage().put(blobPathname, input.data, contentType);
  const saved = db.transaction(async (tx) => {
    const [f] = await tx.select().from(files).where(eq(files.id, fileId)).for("update");
    if (!f || f.deletedAt) throw new UserError("common.notFound");
    if (
      f.retainUntil ||
      ["expense", "invoice", "quote", "bank_import"].includes(f.entityType ?? "")
    )
      throw new UserError("files.locked");
    const version = f.currentVersion + 1;
    const values = {
      blobPathname,
      contentType,
      sizeBytes: input.data.byteLength,
      uploadedBy: input.userId,
    };
    await tx.insert(fileVersions).values({ fileId, version, ...values });
    const [row] = await tx
      .update(files)
      .set({
        blobPathname,
        contentType,
        sizeBytes: values.sizeBytes,
        currentVersion: version,
        originalName: safeFileName(input.name),
        sha256: createHash("sha256").update(input.data).digest("hex"),
      })
      .where(eq(files.id, fileId))
      .returning();
    return row;
  });
  // Refused after all: don't leave a stored file nothing points to.
  await saved.catch(async (e) => {
    if (e instanceof UserError)
      await storage()
        .remove([blobPathname])
        .catch(() => {});
  });
  return saved;
}

export async function readFileContent(fileId: string, version?: number) {
  const [f] = await db.select().from(files).where(eq(files.id, fileId));
  if (!f || f.deletedAt) return null;
  let { blobPathname, contentType } = f;
  if (version && version !== f.currentVersion) {
    const [v] = await db
      .select()
      .from(fileVersions)
      .where(and(eq(fileVersions.fileId, fileId), eq(fileVersions.version, version)));
    if (!v) return null;
    ({ blobPathname, contentType } = v);
  }
  const data = await storage().get(blobPathname);
  return data ? { file: f, data, contentType } : null;
}

export async function listEntityFiles(entityType: FileEntity, entityIds: string | string[]) {
  const ids = Array.isArray(entityIds) ? entityIds : [entityIds];
  if (!ids.length) return [];
  return db
    .select()
    .from(files)
    .where(
      and(eq(files.entityType, entityType), inArray(files.entityId, ids), isNull(files.deletedAt)),
    )
    .orderBy(desc(files.createdAt));
}

/** Soft delete. Receipts, invoices and quotes are kept (archive only). */
export async function removeFile(fileId: string) {
  const [f] = await db.select().from(files).where(eq(files.id, fileId));
  if (!f) throw new UserError("common.notFound");
  // A receipt no expense uses yet may go; a registered one never does.
  const kept =
    ["invoice", "quote", "bank_import"].includes(f.entityType ?? "") ||
    (f.entityType === "expense" && f.entityId);
  if (f.retainUntil || kept) throw new UserError("files.locked");
  // Checked again in the update: the receipt may have been registered in between.
  const gone = await db
    .update(files)
    .set({ deletedAt: new Date() })
    .where(
      and(
        eq(files.id, fileId),
        isNull(files.retainUntil),
        f.entityType === "expense" ? isNull(files.entityId) : undefined,
      ),
    )
    .returning({ id: files.id });
  if (!gone.length) throw new UserError("files.locked");
}
