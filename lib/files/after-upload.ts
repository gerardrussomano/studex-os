import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { type files, studentDocuments } from "@/db/schema";

/** Follow-ups of an upload: a checklist document becomes "received" with its new file. */
export async function afterUpload(file: typeof files.$inferSelect, _userId: string) {
  if (file.entityType === "student_document" && file.entityId)
    await db
      .update(studentDocuments)
      .set({ currentFileId: file.id, status: "received" })
      .where(eq(studentDocuments.id, file.entityId));
}
