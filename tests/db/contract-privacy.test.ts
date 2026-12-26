import { strFromU8, unzipSync } from "fflate";
import { and, eq, isNull } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import * as s from "@/db/schema";
import { readLink } from "@/lib/agreements/links";
import { contractsOf } from "@/lib/agreements/model";
import { markAgreementSent, renewLink, signForStudex, signOnline } from "@/lib/agreements/service";
import { withdrawPublicly } from "@/lib/agreements/withdrawal";
import { db } from "@/lib/db";
import { translatorFor } from "@/lib/i18n/translator";
import { anonymiseContact } from "@/lib/privacy/anonymise";
import { exportedTables } from "@/lib/privacy/full-export";
import { personExport } from "@/lib/privacy/person";
import { applyRetention } from "@/lib/privacy/retention";
import {
  contractFor,
  type Fixture,
  fictionalStudex,
  minor,
  person,
  readQuote,
} from "../helpers/agreement";
import { freshDb } from "./setup";

let ctx: Awaited<ReturnType<typeof freshDb>>;
let fx: Fixture;
const t = translatorFor("es");
const signers = (id: string) =>
  db.select().from(s.quoteSigners).where(eq(s.quoteSigners.quoteId, id));
const live = (id: string) =>
  db
    .select()
    .from(s.files)
    .where(and(eq(s.files.entityId, id), isNull(s.files.deletedAt)));

/** Sent, and signed by the first `n` of the customer's side. */
async function signed(contactId: string, n: number) {
  const id = await contractFor(fx, contactId);
  await markAgreementSent(id, fx.ana);
  const people = (await signers(id)).filter((x) => x.role !== "studex");
  for (const p of people.slice(0, n)) {
    const token = (await renewLink(p.id, fx.ana, false)).split("/").at(-1)!;
    const link = (await readLink(token))!;
    expect(
      await signOnline(token, {
        typedName: "Persona Ficticia",
        strokes: [Array.from({ length: 12 }, (_, i) => [i * 20, 50 + (i % 3) * 20])] as [
          number,
          number,
        ][][],
        accepted: ["terms", "guardian"],
        documentSha256: link.quote.documentSha256!,
      }),
    ).toBeNull();
  }
  return id;
}

beforeAll(async () => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  ctx = await freshDb();
  fx = await fictionalStudex();
});
afterAll(() => ctx.sql.end());

it("the export of a guardian has the contract, their signature and no link", async () => {
  const { parent, child } = await minor();
  const id = await signed(child.id, 2);
  await signForStudex(id, fx.ana);
  expect((await contractsOf(parent.id)).map((q) => q.id)).toEqual([id]);
  for (const who of [parent, child]) {
    const zip = unzipSync(
      new Uint8Array(await new Response(await personExport(t, who.id, fx.ana)).arrayBuffer()),
    );
    const json = strFromU8(zip[Object.keys(zip).find((k) => k.endsWith(".json"))!]);
    const data = JSON.parse(json);
    expect(data.contracts).toHaveLength(1);
    expect(data.contracts[0].signatures.length).toBeGreaterThanOrEqual(2);
    expect(data.contracts[0].payments).toHaveLength(2);
    expect(json).not.toMatch(/tokenHash/i);
    expect(Object.keys(zip).filter((k) => k.endsWith(".pdf")).length).toBeGreaterThanOrEqual(2);
  }
  expect(exportedTables().map((x) => x.name)).not.toContain("quote_links");
});

it("erasing somebody keeps a complete contract and its proof", async () => {
  const c = await person();
  const id = await signed(c.id, 1);
  await signForStudex(id, fx.ana);
  const before = await live(id);
  expect(before.length).toBeGreaterThan(0);
  expect(before.some((f) => f.retainUntil)).toBe(true);
  await anonymiseContact(c.id, fx.ana);
  expect((await readQuote(id)).contractSnapshot).not.toBeNull();
  expect((await signers(id))[0]).toMatchObject({ email: c.email, typedName: "Persona Ficticia" });
  expect(await live(id)).toHaveLength(before.length);
});

it("an open contract has to be closed first; then nothing personal is left", async () => {
  const c = await person();
  const id = await signed(c.id, 1);
  await expect(anonymiseContact(c.id, fx.ana)).rejects.toMatchObject({
    message: "privacy.errors.drafts",
  });
  const { rejectQuote } = await import("@/lib/quotes/service");
  await rejectQuote(id, fx.ana);
  await anonymiseContact(c.id, fx.ana);
  const q = await readQuote(id);
  expect(q).toMatchObject({ contractSnapshot: null, customerSnapshot: null });
  expect(q.number).toBeTruthy();
  expect(await signers(id)).toHaveLength(0);
  expect(await live(id)).toHaveLength(0);
  expect(
    JSON.stringify(await db.select().from(s.auditLog).where(eq(s.auditLog.entityId, id))),
  ).not.toContain(c.email!);
});

it("a withdrawal without a contract goes with the person", async () => {
  const c = await person();
  const { row } = await withdrawPublicly({
    name: "Persona Ficticia",
    email: c.email!,
    reference: "no lo sé",
    language: "es",
  });
  await db.update(s.withdrawals).set({ refundCents: 0 }).where(eq(s.withdrawals.id, row.id));
  await anonymiseContact(c.id, fx.ana);
  const [after] = await db.select().from(s.withdrawals).where(eq(s.withdrawals.id, row.id));
  expect(JSON.stringify(after)).not.toContain(c.email!);
});

it("somebody with a contract isn't an enquiry that expires, nor is the guardian", async () => {
  const { parent, child } = await minor();
  await db
    .update(s.contacts)
    .set({
      leadStage: "call_done",
      createdAt: new Date("2020-01-01"),
      leadStageChangedAt: new Date("2020-01-01"),
    })
    .where(eq(s.contacts.id, child.id));
  const id = await signed(child.id, 2);
  await signForStudex(id, fx.ana);
  await applyRetention();
  for (const who of [parent, child]) {
    const [row] = await db.select().from(s.contacts).where(eq(s.contacts.id, who.id));
    expect(row.eraseOn).toBeNull();
  }
});
