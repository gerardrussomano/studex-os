import "server-only";
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  ilike,
  inArray,
  isNull,
  type SQL,
  sql,
} from "drizzle-orm";
import {
  contacts,
  files,
  fileTags,
  fileVersions,
  folders,
  invoices,
  organisations,
  projects,
  quotes,
  studentDocuments,
  tags,
  users,
} from "@/db/schema";
import { fullName } from "@/lib/crm/name";
import { like } from "@/lib/crm/service";
import { db, type Tx } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { typedFileName } from "@/lib/files/types";
import { isUuid } from "@/lib/utils";

export const PLACE_KINDS = ["contact", "organisation", "project"] as const;
export interface Place {
  kind: (typeof PLACE_KINDS)[number];
  id: string;
}
export const PAGE_SIZE = 25;
/** The page asked for, or the last one there is. */
export const pageOf = (asked: number, total: number) => {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return { page: Math.min(Math.max(1, asked), pages), pages };
};

/** "contact:<uuid>" as used in the address bar. */
export function parsePlace(ref: string | undefined): Place | null {
  const m = /^(contact|organisation|project):(.+)$/.exec(ref ?? "");
  return m && isUuid(m[2]) ? { kind: m[1] as Place["kind"], id: m[2] } : null;
}
export const placeRef = (p: Place) => `${p.kind}:${p.id}`;

const folderOwner = (p: Place) =>
  ({
    contact: { contactId: p.id },
    organisation: { organisationId: p.id },
    project: { projectId: p.id },
  })[p.kind];
const folderWhere = (p: Place) =>
  ({
    contact: eq(folders.contactId, p.id),
    organisation: eq(folders.organisationId, p.id),
    project: eq(folders.projectId, p.id),
  })[p.kind];

/** Files somebody may rename and move: the ones uploaded or made for the customer or project. */
const MOVABLE = ["contact", "organisation", "project", "contract"] as const;
export const isMovable = (f: { entityType: string | null }) =>
  (MOVABLE as readonly (string | null)[]).includes(f.entityType);

/** Where each stored file is shown: with its project, or else with its customer. */
const shelf = sql`(
  select f.id as file_id, f.created_at, 'contact' as kind, f.entity_id as place_id
    from ${files} f where f.entity_type = 'contact' and f.deleted_at is null
  union all
  select f.id, f.created_at, 'organisation', f.entity_id
    from ${files} f where f.entity_type = 'organisation' and f.deleted_at is null
  union all
  select f.id, f.created_at, 'project', f.entity_id
    from ${files} f where f.entity_type in ('project', 'contract') and f.deleted_at is null
  union all
  select f.id, f.created_at,
         case when d.project_id is null then 'contact' else 'project' end,
         coalesce(d.project_id, d.contact_id)
    from ${files} f join ${studentDocuments} d on d.id = f.entity_id
    where f.entity_type = 'student_document' and f.deleted_at is null
  union all
  select f.id, f.created_at,
         case when i.project_id is not null then 'project'
              when i.customer_contact_id is not null then 'contact' else 'organisation' end,
         coalesce(i.project_id, i.customer_contact_id, i.customer_organisation_id)
    from ${files} f join ${invoices} i on i.id = f.entity_id
    where f.entity_type = 'invoice' and f.deleted_at is null
  union all
  select f.id, f.created_at,
         case when q.project_id is not null then 'project'
              when q.customer_contact_id is not null then 'contact' else 'organisation' end,
         coalesce(q.project_id, q.customer_contact_id, q.customer_organisation_id)
    from ${files} f join ${quotes} q on q.id = f.entity_id
    where f.entity_type = 'quote' and f.deleted_at is null
)`;

export interface PlaceRow extends Place {
  name: string;
  files: number;
  last: string | null;
  [key: string]: unknown;
}
/** Customers and projects with files; a search also finds the ones without. */
export async function listPlaces(f: { q?: string; page?: number }) {
  const q = f.q?.trim();
  const list = sql`(
    select p.kind, p.id, p.name, count(s.file_id)::int as files, max(s.created_at)::text as last
    from (
      select 'contact' as kind, c.id, concat_ws(' ', c.first_name, c.last_name) as name
        from ${contacts} c where c.deleted_at is null and c.anonymised_at is null
      union all
      select 'organisation', o.id, o.name from ${organisations} o where o.deleted_at is null
      union all
      select 'project', p.id, p.name from ${projects} p where p.deleted_at is null
    ) p left join ${shelf} s on s.kind = p.kind and s.place_id = p.id
    ${q ? sql`where p.name ilike ${like(q)}` : sql``}
    group by p.kind, p.id, p.name
    ${q ? sql`` : sql`having count(s.file_id) > 0`}
  )`;
  const [{ total }] = await db.execute<{ total: number }>(
    sql`select count(*)::int as total from ${list} l`,
  );
  const at = pageOf(f.page ?? 1, total);
  const rows = await db.execute<PlaceRow>(sql`
    select * from ${list} l order by last desc nulls last, name
    limit ${PAGE_SIZE} offset ${(at.page - 1) * PAGE_SIZE}`);
  return { rows: [...rows], total, ...at };
}

export async function placeName(p: Place): Promise<string | null> {
  if (p.kind === "contact") {
    const [c] = await db
      .select()
      .from(contacts)
      .where(and(eq(contacts.id, p.id), isNull(contacts.deletedAt)));
    return c ? fullName(c) : null;
  }
  const table = p.kind === "project" ? projects : organisations;
  const [r] = await db
    .select({ name: table.name })
    .from(table)
    .where(and(eq(table.id, p.id), isNull(table.deletedAt)));
  return r?.name ?? null;
}

export type FileRow = typeof files.$inferSelect & { tags: string[] };
async function withTags(rows: (typeof files.$inferSelect)[]): Promise<FileRow[]> {
  const pairs = rows.length
    ? await db
        .select({ id: fileTags.fileId, name: tags.name })
        .from(fileTags)
        .innerJoin(tags, eq(tags.id, fileTags.tagId))
        .where(
          inArray(
            fileTags.fileId,
            rows.map((r) => r.id),
          ),
        )
        .orderBy(asc(sql`lower(${tags.name})`))
    : [];
  return rows.map((r) => ({ ...r, tags: pairs.filter((p) => p.id === r.id).map((p) => p.name) }));
}

/** One folder of a customer or project: its subfolders and its files. */
export async function openFolder(place: Place, folderId: string | null, page = 1) {
  const all = await db
    .select()
    .from(folders)
    .where(folderWhere(place))
    .orderBy(asc(sql`lower(${folders.name})`));
  const path: typeof all = [];
  for (let at = folderId; at;) {
    const f = all.find((x) => x.id === at);
    if (!f || path.includes(f)) return null;
    path.unshift(f);
    at = f.parentId;
  }
  const here: SQL[] = [
    folderId ? eq(files.folderId, folderId) : isNull(files.folderId),
    isNull(files.deletedAt),
    sql`exists (select 1 from ${shelf} s where s.file_id = ${files.id}
      and s.kind = ${place.kind} and s.place_id = ${place.id}::uuid)`,
  ];
  const [{ n }] = await db
    .select({ n: count() })
    .from(files)
    .where(and(...here));
  const at = pageOf(page, n);
  const rows = await db
    .select()
    .from(files)
    .where(and(...here))
    .orderBy(desc(files.createdAt))
    .limit(PAGE_SIZE)
    .offset((at.page - 1) * PAGE_SIZE);
  const linked =
    place.kind === "project" || folderId
      ? []
      : await db
          .select({ id: projects.id, name: projects.name })
          .from(projects)
          .where(
            and(
              place.kind === "contact"
                ? eq(projects.customerContactId, place.id)
                : eq(projects.customerOrganisationId, place.id),
              isNull(projects.deletedAt),
            ),
          )
          .orderBy(asc(projects.name));
  return {
    path,
    folders: all.filter((f) => f.parentId === folderId),
    /** For the "move to" list, with the whole path as its name. */
    tree: all
      .map((f) => ({ id: f.id, label: label(f.id, all) }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    projects: linked,
    files: await withTags(rows),
    ...at,
  };
}
function label(id: string, all: { id: string; name: string; parentId: string | null }[]): string {
  const names: string[] = [];
  const seen = new Set<string>();
  for (let at: string | null = id; at && !seen.has(at);) {
    seen.add(at);
    const f = all.find((x) => x.id === at);
    if (!f) break;
    names.unshift(f.name);
    at = f.parentId;
  }
  return names.join(" / ");
}

/** Files by name or tag, wherever they are. */
export async function searchFiles(f: { q?: string; tag?: string; page?: number }) {
  const where = and(
    isNull(files.deletedAt),
    f.q?.trim() ? ilike(files.originalName, like(f.q)) : undefined,
    f.tag
      ? exists(
          db
            .select({ x: sql`1` })
            .from(fileTags)
            .innerJoin(tags, eq(tags.id, fileTags.tagId))
            .where(and(eq(fileTags.fileId, files.id), eq(tags.name, f.tag))),
        )
      : undefined,
  );
  const [{ n }] = await db.select({ n: count() }).from(files).where(where);
  const at = pageOf(f.page ?? 1, n);
  const rows = await db
    .select()
    .from(files)
    .where(where)
    .orderBy(desc(files.createdAt))
    .limit(PAGE_SIZE)
    .offset((at.page - 1) * PAGE_SIZE);
  return { rows: await withTags(rows), total: n, ...at };
}
export const usedFileTags = () =>
  db
    .selectDistinct({ name: tags.name })
    .from(fileTags)
    .innerJoin(tags, eq(tags.id, fileTags.tagId))
    .innerJoin(files, eq(files.id, fileTags.fileId))
    .where(isNull(files.deletedAt))
    .orderBy(asc(tags.name));

/** A file with its versions, tags and the place it belongs to. */
export async function getFileDetail(id: string) {
  const [f] = await db
    .select()
    .from(files)
    .where(and(eq(files.id, id), isNull(files.deletedAt)));
  if (!f) return null;
  const [versions, [row], where] = await Promise.all([
    db
      .select({ version: fileVersions, by: users.name, email: users.email })
      .from(fileVersions)
      .leftJoin(users, eq(users.id, fileVersions.uploadedBy))
      .where(eq(fileVersions.fileId, id))
      .orderBy(desc(fileVersions.version)),
    withTags([f]),
    db.execute<{ kind: Place["kind"]; place_id: string }>(
      sql`select s.kind, s.place_id from ${shelf} s where s.file_id = ${id}::uuid`,
    ),
  ]);
  const place = where[0] ? { kind: where[0].kind, id: where[0].place_id } : null;
  const name = place ? await placeName(place) : null;
  const tree =
    place && isMovable(f)
      ? await db
          .select()
          .from(folders)
          .where(folderWhere(place))
          .then((all) => all.map((x) => ({ id: x.id, label: label(x.id, all) })))
      : [];
  return { file: row, versions, place: place && name ? { ...place, name } : null, tree };
}

// --- Folders -----------------------------------------------------------------
/** The folder, if it is one of this customer or project. */
export async function assertFolder(place: Place, folderId: string, tx: Tx | typeof db = db) {
  const [f] = await tx
    .select()
    .from(folders)
    .where(and(eq(folders.id, folderId), folderWhere(place)));
  if (!f) throw new UserError("common.notFound", "folderId");
  return f;
}
export async function saveFolder(
  v: { id: string | null; place: Place; parentId: string | null; name: string },
  userId: string,
) {
  if (!(await placeName(v.place))) throw new UserError("common.notFound");
  if (v.parentId) await assertFolder(v.place, v.parentId);
  const siblings = await db
    .select()
    .from(folders)
    .where(
      and(
        folderWhere(v.place),
        v.parentId ? eq(folders.parentId, v.parentId) : isNull(folders.parentId),
      ),
    );
  if (siblings.some((s) => s.id !== v.id && s.name.toLowerCase() === v.name.toLowerCase()))
    throw new UserError("documents.errors.folderExists", "name");
  if (v.id) {
    await assertFolder(v.place, v.id);
    await db.update(folders).set({ name: v.name }).where(eq(folders.id, v.id));
    return v.id;
  }
  const [row] = await db
    .insert(folders)
    .values({ name: v.name, parentId: v.parentId, createdBy: userId, ...folderOwner(v.place) })
    .returning();
  return row.id;
}
/** Only empty folders: what is inside would be hard to find back. */
export async function deleteFolder(id: string) {
  await db.transaction(async (tx) => {
    const [f] = await tx.select().from(folders).where(eq(folders.id, id)).for("update");
    if (!f) throw new UserError("common.notFound");
    const [[inside], [below]] = [
      await tx
        .select({ n: count() })
        .from(files)
        .where(and(eq(files.folderId, id), isNull(files.deletedAt))),
      await tx.select({ n: count() }).from(folders).where(eq(folders.parentId, id)),
    ];
    if (inside.n || below.n) throw new UserError("documents.errors.notEmpty");
    await tx.delete(folders).where(eq(folders.id, id));
  });
}

// --- Files -------------------------------------------------------------------
const placeOf = (f: typeof files.$inferSelect): Place | null =>
  f.entityId && isMovable(f)
    ? {
        kind: f.entityType === "contract" ? "project" : (f.entityType as Place["kind"]),
        id: f.entityId,
      }
    : null;

export async function updateFile(v: {
  id: string;
  name: string | null;
  folderId: string | null;
  tags: string[];
}) {
  await db.transaction(async (tx) => {
    const [f] = await tx.select().from(files).where(eq(files.id, v.id)).for("update");
    if (!f || f.deletedAt) throw new UserError("common.notFound");
    const place = placeOf(f);
    if (place) {
      if (v.folderId) await assertFolder(place, v.folderId, tx);
      const ext = /\.[a-z0-9]{2,5}$/i.exec(f.originalName)?.[0] ?? "";
      const typed = v.name ? typedFileName(v.name) : f.originalName;
      await tx
        .update(files)
        .set({
          folderId: v.folderId,
          // The type of the file doesn't change with its name.
          originalName:
            ext && !typed.toLowerCase().endsWith(ext.toLowerCase()) ? `${typed}${ext}` : typed,
        })
        .where(eq(files.id, f.id));
    }
    if (v.tags.length)
      await tx
        .insert(tags)
        .values(v.tags.map((name) => ({ name })))
        .onConflictDoNothing();
    const rows = v.tags.length
      ? await tx.select().from(tags).where(inArray(tags.name, v.tags))
      : [];
    await tx.delete(fileTags).where(eq(fileTags.fileId, f.id));
    if (rows.length)
      await tx.insert(fileTags).values(rows.map((r) => ({ fileId: f.id, tagId: r.id })));
  });
}
