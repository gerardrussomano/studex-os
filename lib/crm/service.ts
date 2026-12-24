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
  isNotNull,
  isNull,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, type Tx } from "@/lib/db";
import {
  activities,
  calls,
  contacts,
  contactTags,
  emailLog,
  files,
  invoices,
  languageCertificates,
  leadStageHistory,
  organisations,
  organisationTags,
  projects,
  quotes,
  studentDocuments,
  tags,
  tasks,
  tradeNames,
  users,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { assertNoCalls } from "@/lib/calls/to-come";
import type { BrandFilter } from "@/lib/brand-filter";
import { amsterdamToUtc } from "@/lib/dates";
import { UserError } from "@/lib/errors";
import { assertRecord } from "@/lib/files/service";
import { cancelRemindersOf } from "@/lib/reminders/service";
import { createProject, type Delegated, notifyTemplateTasks } from "@/lib/projects/service";
import type { LeadStage } from "./constants";
import { fullName } from "./name";
import type { ContactValues, OrganisationValues } from "./schemas";

export const PAGE_SIZE = 25;
export { fullName };

/** Escapes % and _ so a search for "50%" is literal. */
export const like = (q: string) => `%${q.trim().replace(/[\\%_]/g, "\\$&")}%`;

/** Rows of one trade name plus rows without one (shared). */
export function brandWhere(
  column: typeof contacts.tradeNameId | typeof organisations.tradeNameId,
  brand: BrandFilter,
) {
  if (brand === "all") return undefined;
  return or(
    isNull(column),
    inArray(
      column,
      db.select({ id: tradeNames.id }).from(tradeNames).where(eq(tradeNames.brand, brand)),
    ),
  );
}

export interface ContactFilters {
  q?: string;
  kind?: string;
  stage?: string;
  source?: string;
  tag?: string;
  owner?: string;
  brand?: BrandFilter;
  page?: number;
}
function contactWhere(f: ContactFilters): SQL | undefined {
  return and(
    isNull(contacts.deletedAt),
    isNull(contacts.anonymisedAt),
    f.q
      ? or(
          ilike(sql`concat_ws(' ', ${contacts.firstName}, ${contacts.lastName})`, like(f.q)),
          ilike(contacts.email, like(f.q)),
          ilike(contacts.phone, like(f.q)),
          ilike(contacts.city, like(f.q)),
          ilike(contacts.school, like(f.q)),
          ilike(contacts.targetField, like(f.q)),
        )
      : undefined,
    f.kind ? eq(contacts.kind, f.kind as "student") : undefined,
    f.stage ? eq(contacts.leadStage, f.stage as LeadStage) : undefined,
    f.source ? eq(contacts.source, f.source as "other") : undefined,
    f.owner ? eq(contacts.ownerUserId, f.owner) : undefined,
    f.tag
      ? exists(
          db
            .select({ x: sql`1` })
            .from(contactTags)
            .innerJoin(tags, eq(tags.id, contactTags.tagId))
            .where(and(eq(contactTags.contactId, contacts.id), eq(tags.name, f.tag))),
        )
      : undefined,
    brandWhere(contacts.tradeNameId, f.brand ?? "all"),
  );
}
export async function listContacts(f: ContactFilters, all = false) {
  const where = contactWhere(f);
  const page = Math.max(1, f.page ?? 1);
  const q = db
    .select()
    .from(contacts)
    .where(where)
    .orderBy(asc(contacts.firstName), asc(contacts.lastName), asc(contacts.id));
  const rows = all ? await q : await q.limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE);
  const [{ n }] = await db.select({ n: count() }).from(contacts).where(where);
  return { rows, total: n, page, pages: Math.max(1, Math.ceil(n / PAGE_SIZE)) };
}
/** What the export adds to the contact row: owner, payer and certificates. */
export async function exportDetails(ids: string[]) {
  const map = new Map<
    string,
    {
      owner: string | null;
      payer: string | null;
      certificates: (typeof languageCertificates.$inferSelect)[];
    }
  >();
  if (!ids.length) return map;
  const payer = alias(contacts, "payer");
  const [rows, certificates] = await Promise.all([
    db
      .select({
        id: contacts.id,
        owner: users.email,
        payer: sql<
          string | null
        >`coalesce(${organisations.name}, nullif(concat_ws(' ', ${payer.firstName}, ${payer.lastName}), ''))`,
      })
      .from(contacts)
      .leftJoin(users, eq(users.id, contacts.ownerUserId))
      .leftJoin(payer, eq(payer.id, contacts.payerContactId))
      .leftJoin(organisations, eq(organisations.id, contacts.payerOrganisationId))
      .where(inArray(contacts.id, ids)),
    db.select().from(languageCertificates).where(inArray(languageCertificates.contactId, ids)),
  ]);
  for (const r of rows)
    map.set(r.id, { ...r, certificates: certificates.filter((c) => c.contactId === r.id) });
  return map;
}
export async function tagsByContact(ids: string[]) {
  const map = new Map<string, string[]>();
  if (!ids.length) return map;
  const rows = await db
    .select({ id: contactTags.contactId, name: tags.name })
    .from(contactTags)
    .innerJoin(tags, eq(tags.id, contactTags.tagId))
    .where(inArray(contactTags.contactId, ids))
    .orderBy(asc(tags.name));
  for (const r of rows) map.set(r.id, [...(map.get(r.id) ?? []), r.name]);
  return map;
}
export const allTags = () => db.select().from(tags).orderBy(asc(tags.name));

export async function getContact(id: string) {
  const [c] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.id, id), isNull(contacts.deletedAt)));
  if (!c) return null;
  const [certificates, tagMap, payerContact, payerOrg, org, dependants] = await Promise.all([
    db
      .select()
      .from(languageCertificates)
      .where(eq(languageCertificates.contactId, id))
      .orderBy(desc(languageCertificates.takenOn)),
    tagsByContact([id]),
    c.payerContactId
      ? db.select().from(contacts).where(eq(contacts.id, c.payerContactId))
      : Promise.resolve([]),
    c.payerOrganisationId
      ? db.select().from(organisations).where(eq(organisations.id, c.payerOrganisationId))
      : Promise.resolve([]),
    c.organisationId
      ? db.select().from(organisations).where(eq(organisations.id, c.organisationId))
      : Promise.resolve([]),
    db
      .select()
      .from(contacts)
      .where(and(eq(contacts.payerContactId, id), isNull(contacts.deletedAt))),
  ]);
  return {
    ...c,
    certificates,
    tags: tagMap.get(id) ?? [],
    payerContact: payerContact[0] ?? null,
    payerOrganisation: payerOrg[0] ?? null,
    organisation: org[0] ?? null,
    paysFor: dependants,
  };
}

async function setTags(tx: Tx, kind: "contact" | "organisation", id: string, names: string[]) {
  if (names.length)
    await tx
      .insert(tags)
      .values(names.map((name) => ({ name })))
      .onConflictDoNothing();
  const rows = names.length ? await tx.select().from(tags).where(inArray(tags.name, names)) : [];
  if (kind === "contact") {
    await tx.delete(contactTags).where(eq(contactTags.contactId, id));
    if (rows.length)
      await tx.insert(contactTags).values(rows.map((t) => ({ contactId: id, tagId: t.id })));
  } else {
    await tx.delete(organisationTags).where(eq(organisationTags.organisationId, id));
    if (rows.length)
      await tx
        .insert(organisationTags)
        .values(rows.map((t) => ({ organisationId: id, tagId: t.id })));
  }
}

export async function saveContact(
  v: ContactValues,
  userId: string,
  within: Pick<Tx, "transaction"> = db,
): Promise<string> {
  const { id, tags: tagNames, certificates, isLead, gdprConsentAt, ...rest } = v;
  return within.transaction(async (tx) => {
    const [before] = id
      ? await tx.select().from(contacts).where(eq(contacts.id, id)).for("update")
      : [];
    if (id && (!before || before.deletedAt || before.anonymisedAt))
      throw new UserError("common.notFound");
    const values = {
      ...rest,
      gdprConsentAt: gdprConsentAt ? amsterdamToUtc(gdprConsentAt, "12:00") : null,
      // The form only puts a contact into or out of the pipeline; stages change on the board.
      leadStage: isLead ? (before?.leadStage ?? ("new" as const)) : null,
      ...(isLead && !before?.leadStage ? { leadStageChangedAt: new Date() } : {}),
      ...(isLead ? {} : { lostReason: null }),
    };
    const [after] = before
      ? await tx.update(contacts).set(values).where(eq(contacts.id, before.id)).returning()
      : await tx
          .insert(contacts)
          .values({ ...values, createdBy: userId })
          .returning();
    await setTags(tx, "contact", after.id, tagNames);
    await tx.delete(languageCertificates).where(eq(languageCertificates.contactId, after.id));
    if (certificates.length)
      await tx
        .insert(languageCertificates)
        .values(certificates.map((c) => ({ ...c, contactId: after.id })));
    if (isLead && !before?.leadStage)
      await tx
        .insert(leadStageHistory)
        .values({ contactId: after.id, toStage: "new", changedBy: userId });
    await recordAudit(
      {
        userId,
        action: before ? "update" : "create",
        entityType: "contact",
        entityId: after.id,
        before,
        after: { ...after, tags: tagNames },
      },
      tx,
    );
    return after.id;
  });
}

/** Changes some fields of a contact on top of what it holds at that moment. */
export async function patchContact(
  id: string,
  userId: string,
  change: (now: {
    contact: typeof contacts.$inferSelect;
    tags: string[];
    certificates: (typeof languageCertificates.$inferSelect)[];
  }) => ContactValues,
) {
  await db.transaction(async (tx) => {
    const [contact] = await tx.select().from(contacts).where(eq(contacts.id, id)).for("update");
    if (!contact || contact.deletedAt || contact.anonymisedAt)
      throw new UserError("common.notFound");
    const names = await tx
      .select({ name: tags.name })
      .from(contactTags)
      .innerJoin(tags, eq(tags.id, contactTags.tagId))
      .where(eq(contactTags.contactId, id));
    const certificates = await tx
      .select()
      .from(languageCertificates)
      .where(eq(languageCertificates.contactId, id));
    const values = change({ contact, tags: names.map((n) => n.name), certificates });
    await saveContact({ ...values, id }, userId, tx);
  });
}

export async function deleteContact(id: string, userId: string) {
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(contacts).where(eq(contacts.id, id)).for("update");
    if (!before || before.deletedAt) throw new UserError("common.notFound");
    const [open] = await tx
      .select({ n: count() })
      .from(projects)
      .where(
        and(
          eq(projects.customerContactId, id),
          isNull(projects.deletedAt),
          inArray(projects.status, ["active", "on_hold"]),
        ),
      );
    if (open.n > 0) throw new UserError("crm.errors.hasProjects");
    const [pays] = await tx
      .select({ n: count() })
      .from(contacts)
      .where(and(eq(contacts.payerContactId, id), isNull(contacts.deletedAt)));
    if (pays.n > 0) throw new UserError("crm.errors.isPayer");
    await assertNoCalls(tx, { contactId: id });
    await cancelRemindersOf(tx, "contact", id);
    await tx.update(contacts).set({ deletedAt: new Date() }).where(eq(contacts.id, id));
    await recordAudit(
      { userId, action: "delete", entityType: "contact", entityId: id, before },
      tx,
    );
  });
}

/**
 * The one lead a customer stands for, if it is at one of these stages: they are
 * it themselves, or pay for it. With several behind one payer we can't tell.
 */
export async function soleLead(
  c: { contactId: string | null; organisationId: string | null },
  stages: LeadStage[],
): Promise<string | null> {
  const leads = await db
    .select({ id: contacts.id })
    .from(contacts)
    .where(
      and(
        c.contactId
          ? or(eq(contacts.id, c.contactId), eq(contacts.payerContactId, c.contactId))
          : or(
              eq(contacts.organisationId, c.organisationId!),
              eq(contacts.payerOrganisationId, c.organisationId!),
            ),
        inArray(contacts.leadStage, stages),
        isNull(contacts.deletedAt),
      ),
    );
  return leads.length === 1 ? leads[0].id : null;
}

/**
 * Moves a lead on the board. "Won" makes the person a customer and opens
 * their project (once); "lost" needs a reason.
 */
export async function moveLead(
  input: { id: string; stage: LeadStage; reason: string | null },
  userId: string,
): Promise<{ projectId?: string; created?: boolean }> {
  let delegated: Delegated | null = null;
  const result = await db.transaction(async (tx) => {
    const [c] = await tx
      .select()
      .from(contacts)
      .where(and(eq(contacts.id, input.id), isNull(contacts.deletedAt)))
      .for("update");
    if (!c || c.anonymisedAt) throw new UserError("common.notFound");
    if (c.leadStage === input.stage) return {};
    const now = new Date();
    const won = input.stage === "won";
    const [after] = await tx
      .update(contacts)
      .set({
        leadStage: input.stage,
        leadStageChangedAt: now,
        lostReason: input.stage === "lost" ? input.reason : null,
        customerSince: won ? (c.customerSince ?? now) : c.customerSince,
      })
      .where(eq(contacts.id, c.id))
      .returning();
    await tx.insert(leadStageHistory).values({
      contactId: c.id,
      fromStage: c.leadStage,
      toStage: input.stage,
      reason: input.reason,
      changedBy: userId,
    });
    await recordAudit(
      { userId, action: "update", entityType: "contact", entityId: c.id, before: c, after },
      tx,
    );
    if (!won) return {};
    // A business contact is won for their company, which is who gets the invoices.
    const customer =
      c.kind === "business" && c.organisationId
        ? { customerOrganisationId: c.organisationId }
        : { customerContactId: c.id };
    const [existing] = await tx
      .select({ id: projects.id })
      .from(projects)
      .where(
        and(
          customer.customerOrganisationId
            ? eq(projects.customerOrganisationId, customer.customerOrganisationId)
            : eq(projects.customerContactId, c.id),
          inArray(projects.status, ["active", "on_hold"]),
          isNull(projects.deletedAt),
        ),
      )
      .orderBy(desc(projects.createdAt))
      .limit(1);
    if (existing) return { projectId: existing.id, created: false };
    const projectId = await createProject(
      tx,
      {
        name: fullName(c),
        tradeNameId: c.tradeNameId,
        ...customer,
        ownerUserId: c.ownerUserId ?? userId,
      },
      userId,
      (d) => {
        delegated = d;
      },
    );
    return { projectId, created: true };
  });
  await notifyTemplateTasks(delegated, userId);
  return result;
}

export async function pipeline(brand: BrandFilter, owner?: string) {
  return db
    .select({
      id: contacts.id,
      firstName: contacts.firstName,
      lastName: contacts.lastName,
      stage: contacts.leadStage,
      stageSince: contacts.leadStageChangedAt,
      targetField: contacts.targetField,
      targetStartYear: contacts.targetStartYear,
      source: contacts.source,
      lostReason: contacts.lostReason,
      ownerUserId: contacts.ownerUserId,
    })
    .from(contacts)
    .where(
      and(
        isNull(contacts.anonymisedAt),
        isNull(contacts.deletedAt),
        isNotNull(contacts.leadStage),
        owner ? eq(contacts.ownerUserId, owner) : undefined,
        brandWhere(contacts.tradeNameId, brand),
      ),
    )
    .orderBy(desc(contacts.leadStageChangedAt));
}

// --- Organisations --------------------------------------------------------
export async function listOrganisations(f: { q?: string; brand?: BrandFilter; page?: number }) {
  const where = and(
    isNull(organisations.deletedAt),
    f.q
      ? or(
          ilike(organisations.name, like(f.q)),
          ilike(organisations.email, like(f.q)),
          ilike(organisations.city, like(f.q)),
          ilike(organisations.kvkNumber, like(f.q)),
        )
      : undefined,
    brandWhere(organisations.tradeNameId, f.brand ?? "all"),
  );
  const page = Math.max(1, f.page ?? 1);
  const rows = await db
    .select()
    .from(organisations)
    .where(where)
    .orderBy(asc(organisations.name))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);
  const [{ n }] = await db.select({ n: count() }).from(organisations).where(where);
  return { rows, total: n, page, pages: Math.max(1, Math.ceil(n / PAGE_SIZE)) };
}
export async function getOrganisation(id: string) {
  const [o] = await db
    .select()
    .from(organisations)
    .where(and(eq(organisations.id, id), isNull(organisations.deletedAt)));
  if (!o) return null;
  const [people, tagRows] = await Promise.all([
    db
      .select()
      .from(contacts)
      .where(and(eq(contacts.organisationId, id), isNull(contacts.deletedAt)))
      .orderBy(asc(contacts.firstName)),
    db
      .select({ name: tags.name })
      .from(organisationTags)
      .innerJoin(tags, eq(tags.id, organisationTags.tagId))
      .where(eq(organisationTags.organisationId, id))
      .orderBy(asc(tags.name)),
  ]);
  return { ...o, people, tags: tagRows.map((t) => t.name) };
}
export async function saveOrganisation(v: OrganisationValues, userId: string) {
  const { id, tags: tagNames, ...values } = v;
  return db.transaction(async (tx) => {
    const [before] = id
      ? await tx.select().from(organisations).where(eq(organisations.id, id)).for("update")
      : [];
    if (id && (!before || before.deletedAt || before.anonymisedAt))
      throw new UserError("common.notFound");
    const [after] = before
      ? await tx
          .update(organisations)
          .set(values)
          .where(eq(organisations.id, before.id))
          .returning()
      : await tx
          .insert(organisations)
          .values({ ...values, createdBy: userId })
          .returning();
    await setTags(tx, "organisation", after.id, tagNames);
    await recordAudit(
      {
        userId,
        action: before ? "update" : "create",
        entityType: "organisation",
        entityId: after.id,
        before,
        after: { ...after, tags: tagNames },
      },
      tx,
    );
    return after.id;
  });
}
export async function deleteOrganisation(id: string, userId: string) {
  await db.transaction(async (tx) => {
    const [before] = await tx
      .select()
      .from(organisations)
      .where(eq(organisations.id, id))
      .for("update");
    if (!before || before.deletedAt) throw new UserError("common.notFound");
    const [open] = await tx
      .select({ n: count() })
      .from(projects)
      .where(
        and(
          eq(projects.customerOrganisationId, id),
          isNull(projects.deletedAt),
          inArray(projects.status, ["active", "on_hold"]),
        ),
      );
    if (open.n > 0) throw new UserError("crm.errors.hasProjects");
    const [pays] = await tx
      .select({ n: count() })
      .from(contacts)
      .where(and(eq(contacts.payerOrganisationId, id), isNull(contacts.deletedAt)));
    if (pays.n > 0) throw new UserError("crm.errors.isPayer");
    await assertNoCalls(tx, { organisationId: id });
    await cancelRemindersOf(tx, "organisation", id);
    await tx.update(organisations).set({ deletedAt: new Date() }).where(eq(organisations.id, id));
    await recordAudit(
      { userId, action: "delete", entityType: "organisation", entityId: id, before },
      tx,
    );
  });
}

/** Everyone who can be a customer or payer, for select fields. */
export async function customerOptions() {
  const [people, orgs] = await Promise.all([
    db
      .select({ id: contacts.id, firstName: contacts.firstName, lastName: contacts.lastName })
      .from(contacts)
      .where(and(isNull(contacts.deletedAt), isNull(contacts.anonymisedAt)))
      .orderBy(asc(contacts.firstName), asc(contacts.lastName)),
    db
      .select({ id: organisations.id, name: organisations.name })
      .from(organisations)
      .where(isNull(organisations.deletedAt))
      .orderBy(asc(organisations.name)),
  ]);
  return {
    contacts: people.map((p) => ({ value: p.id, label: fullName(p) })),
    organisations: orgs.map((o) => ({ value: o.id, label: o.name })),
  };
}

// --- Activity timeline ----------------------------------------------------
export async function addActivity(
  v: {
    contactId: string | null;
    organisationId: string | null;
    projectId: string | null;
    type: "note" | "call" | "meeting" | "email";
    title: string;
    body: string | null;
    occurredOn: string | null;
  },
  userId: string,
) {
  const { occurredOn, ...rest } = v;
  if (!rest.contactId && !rest.organisationId && !rest.projectId)
    throw new UserError("common.invalidField");
  if (rest.contactId) await assertRecord("contact", rest.contactId);
  await db.insert(activities).values({
    ...rest,
    createdBy: userId,
    ...(occurredOn ? { occurredAt: amsterdamToUtc(occurredOn, "12:00") } : {}),
  });
}
export async function deleteActivity(id: string) {
  await db.update(activities).set({ deletedAt: new Date() }).where(eq(activities.id, id));
}

export interface TimelineItem {
  key: string;
  type:
    | "note"
    | "email"
    | "call"
    | "meeting"
    | "task"
    | "file"
    | "invoice"
    | "quote"
    | "payment"
    | "stage_change"
    | "system";
  at: Date;
  title: string;
  body?: string | null;
  href?: string;
  userId?: string | null;
  /** Set on rows a person typed (they can be removed). */
  activityId?: string;
  stages?: { from: string | null; to: string };
  /** A call booked in the app; `at` is when it takes place. */
  call?: { minutes: number; status: "booked" | "cancelled" };
  status?: string;
}

/**
 * Notes plus everything linked to a person, organisation or project (tasks,
 * files, invoices, quotes, emails, stage changes), read from the source tables
 * so the timeline can never disagree with them.
 */
export async function timeline(
  subject: { contactId?: string; organisationId?: string; projectId?: string },
  limit = 100,
): Promise<TimelineItem[]> {
  const { contactId, organisationId, projectId } = subject;
  const projectIds = projectId
    ? [projectId]
    : (
        await db
          .select({ id: projects.id })
          .from(projects)
          .where(
            contactId
              ? eq(projects.customerContactId, contactId)
              : eq(projects.customerOrganisationId, organisationId!),
          )
      ).map((p) => p.id);
  const inProjects = <
    C extends typeof tasks.projectId | typeof invoices.projectId | typeof activities.projectId,
  >(
    c: C,
  ) => (projectIds.length ? inArray(c, projectIds) : undefined);
  const subjectWhere = (cols: {
    contact:
      typeof activities.contactId | typeof tasks.contactId | typeof invoices.customerContactId;
    org:
      | typeof activities.organisationId
      | typeof tasks.organisationId
      | typeof invoices.customerOrganisationId;
    project: typeof activities.projectId | typeof tasks.projectId | typeof invoices.projectId;
  }) =>
    or(
      contactId ? eq(cols.contact, contactId) : undefined,
      organisationId ? eq(cols.org, organisationId) : undefined,
      inProjects(cols.project),
    ) ?? sql`false`;

  const docs = contactId
    ? await db
        .select({ id: studentDocuments.id })
        .from(studentDocuments)
        .where(eq(studentDocuments.contactId, contactId))
    : [];
  const fileOwners = [contactId, organisationId, ...projectIds, ...docs.map((d) => d.id)].filter(
    (x): x is string => Boolean(x),
  );

  const [acts, taskRows, fileRows, invoiceRows, quoteRows, stageRows, booked] = await Promise.all([
    db
      .select()
      .from(activities)
      .where(
        and(
          isNull(activities.deletedAt),
          subjectWhere({
            contact: activities.contactId,
            org: activities.organisationId,
            project: activities.projectId,
          }),
        ),
      )
      .orderBy(desc(activities.occurredAt))
      .limit(limit),
    db
      .select()
      .from(tasks)
      .where(
        and(
          isNull(tasks.deletedAt),
          subjectWhere({
            contact: tasks.contactId,
            org: tasks.organisationId,
            project: tasks.projectId,
          }),
        ),
      )
      .orderBy(desc(tasks.createdAt))
      .limit(limit),
    fileOwners.length
      ? db
          .select()
          .from(files)
          .where(
            and(
              isNull(files.deletedAt),
              inArray(files.entityId, fileOwners),
              inArray(files.entityType, [
                "contact",
                "organisation",
                "project",
                "student_document",
                "contract",
              ]),
            ),
          )
          .orderBy(desc(files.createdAt))
          .limit(limit)
      : [],
    db
      .select()
      .from(invoices)
      .where(
        and(
          isNull(invoices.deletedAt),
          isNotNull(invoices.number),
          subjectWhere({
            contact: invoices.customerContactId,
            org: invoices.customerOrganisationId,
            project: invoices.projectId,
          }),
        ),
      )
      .orderBy(desc(invoices.issuedAt))
      .limit(limit),
    db
      .select()
      .from(quotes)
      .where(
        and(
          isNull(quotes.deletedAt),
          isNotNull(quotes.number),
          or(
            contactId ? eq(quotes.customerContactId, contactId) : undefined,
            organisationId ? eq(quotes.customerOrganisationId, organisationId) : undefined,
            projectIds.length ? inArray(quotes.projectId, projectIds) : undefined,
          ),
        ),
      )
      .limit(limit),
    contactId
      ? db
          .select()
          .from(leadStageHistory)
          .where(eq(leadStageHistory.contactId, contactId))
          .orderBy(desc(leadStageHistory.changedAt))
          .limit(limit)
      : [],
    contactId || organisationId
      ? db
          .select()
          .from(calls)
          .where(
            and(
              contactId
                ? eq(calls.contactId, contactId)
                : eq(calls.organisationId, organisationId!),
              inArray(calls.status, ["booked", "cancelled"]),
            ),
          )
          .orderBy(desc(calls.startsAt))
          .limit(limit)
      : [],
  ]);
  const mailRefs = [invoiceRows, quoteRows, booked]
    .flatMap((rows: { id: string }[]) => rows.map((r) => r.id))
    .concat(fileOwners);
  const mails = mailRefs.length
    ? await db
        .select()
        .from(emailLog)
        .where(
          and(
            inArray(emailLog.entityId, mailRefs),
            // Messages to ourselves are no contact with the customer.
            sql`${emailLog.entityType} is distinct from 'notification'`,
          ),
        )
        .orderBy(desc(emailLog.createdAt))
        .limit(limit)
    : [];

  // An email written in the app has its own line, with the text.
  const written = new Set(acts.filter((a) => a.refTable === "email_log").map((a) => a.refId));
  const items: TimelineItem[] = [
    ...acts.map((a) => ({
      key: `a-${a.id}`,
      type: a.type,
      at: a.occurredAt,
      title: a.title,
      body: a.body,
      userId: a.createdBy,
      activityId: a.id,
    })),
    ...taskRows.map((t) => ({
      key: `t-${t.id}`,
      type: "task" as const,
      at: t.completedAt ?? t.createdAt,
      title: t.title,
      href: `/tasks/${t.id}`,
      userId: t.assigneeId,
      status: t.status,
    })),
    ...fileRows.map((f) => ({
      key: `f-${f.id}`,
      type: "file" as const,
      at: f.createdAt,
      title: f.originalName,
      href: `/api/files/${f.id}`,
      userId: f.uploadedBy,
    })),
    ...invoiceRows.map((i) => ({
      key: `i-${i.id}`,
      type: "invoice" as const,
      at: i.issuedAt ?? i.createdAt,
      title: i.number!,
      href: `/invoices/${i.id}`,
      userId: i.issuedBy,
      status: i.status,
    })),
    ...quoteRows.map((q) => ({
      key: `q-${q.id}`,
      type: "quote" as const,
      at: q.sentAt ?? q.createdAt,
      title: q.number!,
      href: `/invoices/quotes/${q.id}`,
      userId: q.createdBy,
      status: q.status,
    })),
    ...stageRows.map((s) => ({
      key: `s-${s.id}`,
      type: "stage_change" as const,
      at: s.changedAt,
      title: "",
      body: s.reason,
      userId: s.changedBy,
      stages: { from: s.fromStage, to: s.toStage },
    })),
    ...booked.map((c) => ({
      key: `c-${c.id}`,
      type: "call" as const,
      at: c.startsAt,
      title: "",
      href: `/send/calls/${c.id}`,
      userId: c.userId,
      call: {
        minutes: Math.round((c.endsAt.getTime() - c.startsAt.getTime()) / 60_000),
        status: c.status as "booked" | "cancelled",
      },
    })),
    ...mails
      .filter((m) => !written.has(m.id))
      .map((m) => ({
        key: `m-${m.id}`,
        type: "email" as const,
        at: m.createdAt,
        title: m.subject,
        body: m.to,
        status: m.status,
      })),
  ];
  return items.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, limit);
}
