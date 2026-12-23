import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as s from "@/db/schema";
import {
  createContract,
  fillContract,
  requestSignature,
  saveContractTemplate,
  setSignatureStatus,
} from "@/lib/contracts/service";
import { useSignatureProvider } from "@/lib/contracts/signing";
import { db } from "@/lib/db";
import {
  deleteFolder,
  getFileDetail,
  listPlaces,
  openFolder,
  parsePlace,
  type Place,
  saveFolder,
  searchFiles,
  updateFile,
} from "@/lib/documents/service";
import { addVersion, readFileContent, removeFile, saveFile } from "@/lib/files/service";
import { pageParam, readParams } from "@/lib/ui/options";
import { freshDb } from "./setup";

let ctx: Awaited<ReturnType<typeof freshDb>>;
let ana: string, contact: Place, project: Place;
const pdf = (text: string) => new TextEncoder().encode(`%PDF-${text}`);
const upload = (place: Place, name: string, folderId: string | null = null) =>
  saveFile({
    name,
    data: pdf(name),
    contentType: "application/pdf",
    entityType: place.kind,
    entityId: place.id,
    folderId,
    userId: ana,
  });

beforeAll(async () => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  ctx = await freshDb();
  [{ id: ana }] = await db.insert(s.users).values({ email: "ana@studex.test" }).returning();
  const [tn] = await db
    .insert(s.tradeNames)
    .values({
      slug: "studex",
      name: "Studex",
      brand: "studex",
      invoicePrefix: "STX",
      creditNotePrefix: "STX-CN",
      quotePrefix: "STX-Q",
    })
    .returning();
  await db.insert(s.company).values({ id: 1, legalName: "Studex vof", legalForm: "vof" });
  const [rosa] = await db
    .insert(s.contacts)
    .values({ kind: "parent", firstName: "Rosa", lastName: "Puig", addressLine1: "Carrer 1" })
    .returning();
  const [pau] = await db
    .insert(s.contacts)
    .values({ firstName: "Pau", payerContactId: rosa.id, dateOfBirth: "2008-03-05" })
    .returning();
  contact = { kind: "contact", id: pau.id };
  const [p] = await db
    .insert(s.projects)
    .values({
      name: "Plan de Pau",
      tradeNameId: tn.id,
      ownerUserId: ana,
      customerContactId: pau.id,
      fixedPriceCents: 100_000,
    })
    .returning();
  project = { kind: "project", id: p.id };
});
afterAll(() => ctx.sql.end());

describe("the file browser", () => {
  it("lists the customers and projects with files, and finds the others by name", async () => {
    expect((await listPlaces({})).rows).toEqual([]);
    await upload(contact, "dni.pdf");
    expect((await listPlaces({})).rows).toMatchObject([{ kind: "contact", name: "Pau", files: 1 }]);
    const found = await listPlaces({ q: "pau" });
    expect(found.rows.map((r) => [r.kind, r.files])).toEqual([
      ["contact", 1],
      ["project", 0],
    ]);
  });

  it("keeps folders with their owner and refuses to delete a full one", async () => {
    const outer = await saveFolder({ id: null, place: project, parentId: null, name: "UvA" }, ana);
    const inner = await saveFolder(
      { id: null, place: project, parentId: outer, name: "Cartas" },
      ana,
    );
    await expect(
      saveFolder({ id: null, place: project, parentId: null, name: "uva" }, ana),
    ).rejects.toThrow("documents.errors.folderExists");
    await expect(
      saveFolder({ id: null, place: contact, parentId: outer, name: "x" }, ana),
    ).rejects.toThrow("common.notFound");
    const f = await upload(project, "carta.pdf", inner);
    const open = await openFolder(project, inner);
    expect(open?.path.map((x) => x.name)).toEqual(["UvA", "Cartas"]);
    expect(open?.files.map((x) => x.id)).toEqual([f.id]);
    expect((await openFolder(project, null))?.files).toEqual([]);
    expect(await openFolder(contact, inner)).toBeNull();
    await expect(deleteFolder(inner)).rejects.toThrow("documents.errors.notEmpty");
    await expect(deleteFolder(outer)).rejects.toThrow("documents.errors.notEmpty");
    await updateFile({ id: f.id, name: "carta final", folderId: null, tags: ["UvA", "carta"] });
    await deleteFolder(inner);
    const [moved] = (await openFolder(project, null))!.files;
    expect(moved).toMatchObject({ originalName: "carta final.pdf", tags: ["carta", "UvA"] });
    expect((await searchFiles({ tag: "UvA" })).rows).toHaveLength(1);
    expect((await searchFiles({ q: "FINAL" })).rows).toHaveLength(1);
    // Not into a folder of somebody else.
    const other = await saveFolder({ id: null, place: contact, parentId: null, name: "DNI" }, ana);
    await expect(updateFile({ id: f.id, name: null, folderId: other, tags: [] })).rejects.toThrow(
      "common.notFound",
    );
  });

  it("keeps every version readable", async () => {
    const f = await upload(project, "cv.pdf");
    await addVersion(f.id, {
      name: "cv2.pdf",
      data: pdf("dos"),
      declaredType: "application/pdf",
      userId: ana,
    });
    const d = await getFileDetail(f.id);
    expect(d?.versions.map((v) => v.version.version)).toEqual([2, 1]);
    expect(d?.place).toMatchObject({ kind: "project", name: "Plan de Pau" });
    expect((await readFileContent(f.id, 1))?.data.toString()).toBe("%PDF-cv.pdf");
    expect((await readFileContent(f.id))?.data.toString()).toBe("%PDF-dos");
    await removeFile(f.id);
    expect(await getFileDetail(f.id)).toBeNull();
  });
});

describe("contracts", () => {
  it("fills a template for a project and files the PDF there", async () => {
    const id = await saveContractTemplate(
      {
        id: null,
        name: "Encargo",
        tradeNameId: null,
        language: "es",
        active: true,
        body: "# Partes\n{{customer.name}}, por {{student.name}} ({{student.dateOfBirth}}), con {{company.legalName}}. Precio: {{project.price}}. {{company.iban}}",
      },
      ana,
    );
    const filled = await fillContract(id, project.id);
    // The payer signs; the student is who it is about.
    expect(filled.text).toContain("Rosa Puig, por Pau (5 de marzo de 2008), con Studex vof");
    expect(filled.missing).toEqual(["company.iban"]);
    const fileId = await createContract(
      { projectId: project.id, templateId: id, title: "Encargo de Pau", text: "# Partes\nRosa" },
      ana,
    );
    const stored = await readFileContent(fileId);
    expect(stored?.file).toMatchObject({
      originalName: "Encargo de Pau.pdf",
      entityType: "contract",
    });
    expect(stored?.data.subarray(0, 5).toString()).toBe("%PDF-");
    expect((await openFolder(project, null))?.files.some((f) => f.id === fileId)).toBe(true);
  });

  it("names the characters it can't print, and keeps a title with a slash whole", async () => {
    const [tpl] = await db.select().from(s.contractTemplates).limit(1);
    const base = { projectId: project.id, templateId: tpl.id, title: "Curso 2026/2027" };
    await expect(createContract({ ...base, text: "Paso 1 → paso 2 ✓" }, ana)).rejects.toMatchObject(
      {
        message: "contracts.errors.characters",
        values: { list: "→ ✓" },
      },
    );
    await expect(createContract({ ...base, title: "A → B", text: "x" }, ana)).rejects.toMatchObject(
      { field: "title" },
    );
    await createContract({ ...base, text: "no\u2011visible\u200b" }, ana);
    const id = await createContract({ ...base, text: "Łukasz paga 10 € · col·legi" }, ana);
    expect((await readFileContent(id))?.file.originalName).toBe("Curso 2026-2027.pdf");
  });

  it("leaves a hook for signing", async () => {
    const [doc] = await db.select().from(s.generatedDocuments);
    const signer = { name: "Rosa", email: "rosa@example.test" };
    await expect(requestSignature(doc.id, signer)).rejects.toThrow("contracts.errors.noSigning");
    useSignatureProvider({ name: "prueba", request: async () => ({ ref: "r1" }) });
    await requestSignature(doc.id, signer);
    await setSignatureStatus("prueba", "r1", "signed");
    useSignatureProvider(null);
    const [after] = await db
      .select()
      .from(s.generatedDocuments)
      .where(eq(s.generatedDocuments.id, doc.id));
    expect(after).toMatchObject({ signatureStatus: "signed", signatureProvider: "prueba" });
  });
});

describe("addresses and long lists", () => {
  it("takes only real references, and shows the last page for one too far", async () => {
    expect(parsePlace(`contact:${"-".repeat(36)}`)).toBeNull();
    expect(parsePlace(`contact:${contact.id}`)).toEqual({ kind: "contact", id: contact.id });
    for (let i = 0; i < 30; i++) await upload(contact, `serie-${i}.pdf`);
    const first = await openFolder(contact, null, 1);
    expect(first?.files).toHaveLength(25);
    expect(first!.pages).toBeGreaterThan(1);
    const far = await openFolder(contact, null, 99);
    expect(far!.page).toBe(far!.pages);
    expect(far!.files.length).toBeGreaterThan(0);
    expect((await listPlaces({ page: 50 })).rows.length).toBeGreaterThan(0);
    expect((await searchFiles({ q: "serie", page: 50 })).rows).toHaveLength(5);
  });
  it("reads the first of a repeated parameter", async () => {
    const p = await readParams(Promise.resolve({ q: ["a", "b"], page: "2" } as never));
    expect(p).toEqual({ q: "a", page: "2" });
    expect(pageParam("99999999999999999999")).toBe(100_000);
  });
});
