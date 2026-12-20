import {
  type AnyPgColumn,
  bigint,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, deletedAt, id } from "./_shared";
import { users } from "./auth";
import { contacts, organisations, tags } from "./crm";
import { projects } from "./projects";

export const folders = pgTable("folders", {
  id: id(),
  parentId: uuid("parent_id").references((): AnyPgColumn => folders.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "cascade" }),
  organisationId: uuid("organisation_id").references(() => organisations.id, {
    onDelete: "cascade",
  }),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: createdAt(),
});

/**
 * Every uploaded file (private Vercel Blob). Served only through
 * authenticated routes (/api/files/[id]); the blob pathname is never sent
 * to the browser. Receipts are never deleted, only archived.
 */
export const files = pgTable(
  "files",
  {
    id: id(),
    blobPathname: text("blob_pathname").notNull(),
    originalName: text("original_name").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    sha256: text("sha256"),
    folderId: uuid("folder_id").references(() => folders.id, { onDelete: "set null" }),
    /** Owner entity, e.g. "expense", "task", "student_document", "invoice", "contact". */
    entityType: text("entity_type"),
    entityId: uuid("entity_id"),
    currentVersion: integer("current_version").notNull().default(1),
    uploadedBy: uuid("uploaded_by").references(() => users.id),
    createdAt: createdAt(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    /** Do not purge before this date (receipts: retention years setting). */
    retainUntil: timestamp("retain_until", { withTimezone: true }),
    deletedAt: deletedAt(),
  },
  (t) => [index("files_entity_idx").on(t.entityType, t.entityId)],
);

export const fileVersions = pgTable(
  "file_versions",
  {
    id: id(),
    fileId: uuid("file_id")
      .notNull()
      .references(() => files.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    blobPathname: text("blob_pathname").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    contentType: text("content_type").notNull(),
    uploadedBy: uuid("uploaded_by").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [unique("file_versions_unique").on(t.fileId, t.version)],
);

export const fileTags = pgTable(
  "file_tags",
  {
    fileId: uuid("file_id")
      .notNull()
      .references(() => files.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.fileId, t.tagId] })],
);
