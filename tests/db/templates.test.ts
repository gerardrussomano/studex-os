import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, like } from "drizzle-orm";
import * as s from "@/db/schema";
import { db } from "@/lib/db";
import {
  createOwnTemplate,
  deleteOwnTemplate,
  listOwnTemplates,
  renameOwnTemplate,
} from "@/lib/email/own-templates";
import { readTemplate, saveTemplateText } from "@/lib/email/templates";
import { freshDb } from "./setup";

let ctx: Awaited<ReturnType<typeof freshDb>>;
let ana: string, faro: string;
beforeAll(async () => {
  ctx = await freshDb();
  [{ id: ana }] = await db.insert(s.users).values({ email: "ana@studex.test" }).returning();
  [{ id: faro }] = await db
    .insert(s.tradeNames)
    .values({
      slug: "faro",
      name: "Faro",
      brand: "faro",
      invoicePrefix: "F",
      creditNotePrefix: "F-CN",
      quotePrefix: "F-Q",
    })
    .returning();
});
afterAll(() => ctx.sql.end());

const text = { subject: "Tu matrícula", body: "Hola, {name}" };

describe("the founders' own templates", () => {
  it("can be added, and used at once in the language they were written in", async () => {
    const key = await createOwnTemplate({ name: "Matrícula", language: "es", ...text }, ana);
    expect(key).toMatch(/^own:/);
    expect(await listOwnTemplates()).toMatchObject([{ key, name: "Matrícula" }]);
    expect(await readTemplate(key, "es", null)).toMatchObject({ ...text, language: "es" });
    expect(await readTemplate(key, "es", faro)).toMatchObject({ ...text, language: "es" });
  });
  it("fall back to the language they exist in, and say which", async () => {
    const [{ key }] = await listOwnTemplates();
    expect(await readTemplate(key, "nl", null)).toMatchObject({ ...text, language: "es" });
    await saveTemplateText(
      { key, language: "nl", tradeNameId: null, subject: "Je inschrijving", body: "Hallo {name}" },
      ana,
    );
    expect(await readTemplate(key, "nl", null)).toMatchObject({
      subject: "Je inschrijving",
      language: "nl",
    });
  });
  it("prefer the brand's own words", async () => {
    const [{ key }] = await listOwnTemplates();
    await saveTemplateText({ key, language: "es", tradeNameId: faro, ...text, body: "Faro" }, ana);
    expect(await readTemplate(key, "es", faro)).toMatchObject({ body: "Faro", custom: true });
    expect(await readTemplate(key, "es", null)).toMatchObject({ body: "Hola, {name}" });
  });
  it("keep at least one text for both brands", async () => {
    const [{ key }] = await listOwnTemplates();
    const general = (language: "es" | "nl") =>
      ({ key, language, tradeNameId: null, reset: true }) as const;
    await saveTemplateText(general("nl"), ana);
    await expect(saveTemplateText(general("es"), ana)).rejects.toThrow(
      "emailTexts.errors.lastText",
    );
    await saveTemplateText({ ...general("es"), tradeNameId: faro }, ana);
    expect(await readTemplate(key, "es", faro)).toMatchObject({ body: "Hola, {name}" });
  });
  it("can be renamed", async () => {
    const [{ id }] = await listOwnTemplates();
    await renameOwnTemplate(id, "Inscripción", ana);
    expect(await listOwnTemplates()).toMatchObject([{ name: "Inscripción" }]);
  });
  it("go away with all their texts", async () => {
    const [{ id, key }] = await listOwnTemplates();
    await deleteOwnTemplate(id, ana);
    expect(await listOwnTemplates()).toEqual([]);
    expect(
      await db.select().from(s.emailTemplates).where(like(s.emailTemplates.key, "own:%")),
    ).toEqual([]);
    await expect(readTemplate(key, "es", null)).rejects.toThrow("common.notFound");
    await expect(deleteOwnTemplate(id, ana)).rejects.toThrow("common.notFound");
    const log = await db.select().from(s.auditLog).where(eq(s.auditLog.entityId, id));
    expect(log.map((a) => a.action)).toEqual(["create", "update", "delete"]);
  });
  it("don't take a text for one that doesn't exist", async () => {
    await expect(
      saveTemplateText(
        {
          key: "own:3f0e6f5e-6b1e-4a6a-9f3b-0c6d0a1b2c3d",
          language: "es",
          tradeNameId: null,
          ...text,
        },
        ana,
      ),
    ).rejects.toThrow("common.notFound");
  });
});

it("our own texts say which language they are in too", async () => {
  expect(await readTemplate("welcome", "ca", null)).toMatchObject({
    language: "ca",
    custom: false,
  });
});
