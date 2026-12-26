import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => (process.env.RESEND_API_KEY = "re_test"));
vi.mock("resend", async () => (await import("../helpers/mailbox")).resendModule);

import { and, eq, isNull } from "drizzle-orm";
import * as s from "@/db/schema";
import { readLink } from "@/lib/agreements/links";
import { draftAgreement } from "@/lib/agreements/model";
import { draftForPayment, prepareDuePayments } from "@/lib/agreements/payments";
import {
  agreementPdf,
  cancelLinks,
  markAgreementSent,
  markViewed,
  renewLink,
  sendAgreement,
  signForStudex,
  signOnline,
  signOnPaper,
} from "@/lib/agreements/service";
import {
  decideRefund,
  markRefunded,
  matchWithdrawal,
  projectHolds,
  recordWithdrawal,
  remindRefunds,
  withdrawByLink,
  withdrawPublicly,
} from "@/lib/agreements/withdrawal";
import { addDays } from "@/lib/dates";
import { db } from "@/lib/db";
import { todayInAmsterdam } from "@/lib/format";
import { sha256Bytes } from "@/lib/links";
import { acceptQuote, duplicateQuote, expireQuotes, markQuoteSent } from "@/lib/quotes/service";
import { activateTerms, deleteTerms, saveTerms } from "@/lib/terms/service";
import {
  contractFor,
  type Fixture,
  fictionalStudex,
  minor,
  person,
  readQuote,
} from "../helpers/agreement";
import { mailbox } from "../helpers/mailbox";
import { freshDb } from "./setup";

let ctx: Awaited<ReturnType<typeof freshDb>>;
let fx: Fixture;
const today = todayInAmsterdam();
const strokes = [
  [
    [10, 100],
    [200, 40],
    [400, 150],
  ],
] as [number, number][][];

/** The tokens in the emails that went out, by address. */
const tokens = () =>
  Object.fromEntries(
    mailbox.sent.flatMap((m) => {
      const token = /\/firma\/([\w-]{43})/.exec(m.text)?.[1];
      return token ? [[m.to, token]] : [];
    }),
  );
const sign = async (token: string, accepted = ["terms"], o: Record<string, unknown> = {}) => {
  const link = await readLink(token);
  return signOnline(token, {
    typedName: "Persona Ficticia",
    strokes,
    accepted,
    documentSha256: link!.quote.documentSha256!,
    ...o,
  });
};
const signersOf = (id: string) =>
  db.select().from(s.quoteSigners).where(eq(s.quoteSigners.quoteId, id));
const draftsOf = (id: string) => db.select().from(s.invoices).where(eq(s.invoices.quoteId, id));
const blockers = async (id: string) => {
  const q = await readQuote(id);
  return (await db.transaction((tx) => draftAgreement(tx, q, today))).blockers.map((b) => b.key);
};
async function sent(o: Record<string, unknown> = {}) {
  const c = await person();
  const id = await contractFor(fx, c.id, o);
  await sendAgreement(id, fx.ana);
  return { id, contact: c, token: tokens()[c.email!] };
}
async function complete(accepted = ["terms"], o: Record<string, unknown> = {}) {
  const x = await sent(o);
  expect(await sign(x.token, accepted)).toBeNull();
  await signForStudex(x.id, fx.ana);
  return x;
}
/** Moves a concluded contract back in time, as if the days had gone by. */
const age = (id: string, days: number) =>
  db.transaction(async (tx) => {
    await tx.execute("set local studex.anonymise = 'on'");
    await tx
      .update(s.quotes)
      .set({ concludedOn: addDays(today, -days), withdrawUntil: addDays(today, 14 - days) })
      .where(eq(s.quotes.id, id));
  });

beforeAll(async () => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  ctx = await freshDb();
  fx = await fictionalStudex();
});
beforeEach(() => mailbox.reset());
afterAll(() => ctx.sql.end());

describe("draft", () => {
  it("is a contract with the catalogue's texts, a final price and two halves", async () => {
    const q = await readQuote(await contractFor(fx, (await person()).id));
    expect(q).toMatchObject({
      flow: "contract",
      totalInclCents: 69000,
      includesText: "Una sesión\nUna lista",
      excludesText: "Traducciones juradas",
    });
    const pays = await db
      .select()
      .from(s.quotePayments)
      .where(eq(s.quotePayments.quoteId, q.id))
      .orderBy(s.quotePayments.sortOrder);
    expect(pays.map((p) => [p.amountCents, p.trigger])).toEqual([
      [34500, "start"],
      [34500, "application_submitted"],
    ]);
  });
  it.each(
    [39000, 69000, 14900, 7900].flatMap((c) =>
      ["standard_21", "reduced_9", "exempt", "zero"].map((v) => [c, v] as const),
    ),
  )("%i cents stay exactly that with %s", async (cents, vatCode) => {
    const c = await person();
    const line = {
      id: "",
      serviceId: fx.service.id,
      description: "Plan",
      quantity: "1",
      unitPriceCents: String(cents / 100),
      vatCode,
    };
    const q = await readQuote(await contractFor(fx, c.id, { lines: [line] }));
    expect(q.totalInclCents).toBe(cents);
    expect(q.subtotalExclCents + q.vatTotalCents).toBe(cents);
  });
  it("refuses payments that don't add up", async () => {
    const c = await person();
    const payments = [
      { label: "Todo", amountCents: "600", trigger: "start", dueDate: "", milestone: "" },
    ];
    await expect(contractFor(fx, c.id, { payments })).rejects.toMatchObject({
      message: "agreements.errors.paymentsTotal",
    });
  });
  it("Faro and organisations keep the simple flow", async () => {
    const c = await person();
    const faro = await contractFor(fx, c.id, { tradeNameId: fx.faro });
    expect((await readQuote(faro)).flow).toBe("simple");
    await markQuoteSent(faro, fx.ana);
    await acceptQuote(faro, { name: "Persona", ip: null, userId: null });
    expect((await readQuote(faro)).status).toBe("accepted");
    expect(await draftsOf(faro)).toHaveLength(1);
    const [org] = await db.insert(s.organisations).values({ name: "Empresa" }).returning();
    const b2b = await contractFor(fx, "", { customer: `organisation:${org.id}` });
    expect((await readQuote(b2b)).flow).toBe("simple");
  });
});

describe("what stops it", () => {
  it("nothing when all is there", async () =>
    expect(await blockers(await contractFor(fx, (await person()).id))).toEqual([]));
  it("missing company data, one by one, and the btw-id can be pending", async () => {
    const id = await contractFor(fx, (await person()).id);
    const [was] = await db.select().from(s.company);
    await db.update(s.company).set({
      legalName: "",
      addressLine1: null,
      kvkNumber: null,
      vatNumber: null,
      phone: null,
      email: null,
    });
    const keys = await blockers(id);
    expect(keys).toEqual(
      expect.arrayContaining(["legalName", "address", "kvkNumber", "vatNumber", "companyPhone"]),
    );
    await expect(sendAgreement(id, fx.ana)).rejects.toMatchObject({
      message: "agreements.errors.blocked",
    });
    await db
      .update(s.company)
      .set({ ...was, vatNumber: null, vatNumberPendingBy: fx.ana, vatNumberPendingAt: new Date() });
    expect(await blockers(id)).toEqual([]);
    const q = await readQuote(id);
    const d = await db.transaction((tx) => draftAgreement(tx, q, today));
    expect(d.contract.terms.body).toContain("pendiente de asignación");
    await db.update(s.company).set({ ...was, vatNumberPendingBy: null, vatNumberPendingAt: null });
  });
  it("no conditions in the language, gaps in brackets, and no birth date", async () => {
    const c = await person({ dateOfBirth: null });
    expect(await blockers(await contractFor(fx, c.id, { language: "ca" }))).toEqual(
      expect.arrayContaining(["terms", "birth"]),
    );
    expect(await blockers(await contractFor(fx, c.id, { notes: "Empieza el [fecha]" }))).toContain(
      "gaps",
    );
  });
  it("a minor without a guardian, or with the same email", async () => {
    const { child, parent } = await minor();
    await db.update(s.contacts).set({ email: child.email }).where(eq(s.contacts.id, parent.id));
    expect(await blockers(await contractFor(fx, child.id))).toEqual(["sameEmail"]);
    await db.update(s.contacts).set({ payerContactId: null }).where(eq(s.contacts.id, child.id));
    expect(await blockers(await contractFor(fx, child.id))).toEqual(["guardian"]);
  });
});

describe("an adult", () => {
  it("gets one PDF, signs, we sign, and everybody gets a copy", async () => {
    const { id, contact, token } = await sent();
    expect(mailbox.sent).toHaveLength(1);
    expect(mailbox.sent[0].attachments).toHaveLength(1);
    let q = await readQuote(id);
    expect(q).toMatchObject({ status: "sent", termsVersionId: fx.terms.id });
    expect(q.documentSha256).toBe(sha256Bytes(mailbox.sent[0].attachments![0].content));
    // Only a hash of the link is kept.
    expect(JSON.stringify(await db.select().from(s.quoteLinks))).not.toContain(token);

    await markViewed(token);
    expect((await readQuote(id)).status).toBe("viewed");
    expect(await sign(token, [])).toBe("boxes");
    expect(await sign(token, ["terms"], { documentSha256: "x" })).toBe("changed");
    await expect(signForStudex(id, fx.ana)).rejects.toMatchObject({
      message: "agreements.errors.notReady",
    });
    expect(await sign(token)).toBeNull();
    expect((await readQuote(id)).status).toBe("partially_signed");

    mailbox.reset();
    await signForStudex(id, fx.marc);
    q = await readQuote(id);
    expect(q).toMatchObject({ status: "accepted", concludedOn: today, earlyStart: false });
    expect(q.withdrawUntil! >= addDays(today, 14)).toBe(true);
    const signers = await signersOf(id);
    const client = signers.find((x) => x.role === "student")!;
    expect(client).toMatchObject({
      email: contact.email,
      typedName: "Persona Ficticia",
      documentSha256: q.documentSha256,
      termsVersionId: fx.terms.id,
    });
    expect(client.statements!.map((x) => [x.key, x.accepted])).toEqual([
      ["terms", true],
      ["early", false],
    ]);
    const copy = mailbox.sent.find((m) => m.to === contact.email)!;
    expect(sha256Bytes(copy.attachments![0].content)).toBe(q.signedSha256);
    const [file] = await db.select().from(s.files).where(eq(s.files.id, q.signedFileId!));
    expect(file.retainUntil!.getUTCFullYear()).toBe(Number(today.slice(0, 4)) + 8);
    // Nobody asked us to start, so nothing to invoice yet.
    expect(await draftsOf(id)).toHaveLength(0);
    // Both founders hear about it in the app.
    const told = await db
      .select()
      .from(s.notifications)
      .where(eq(s.notifications.href, `/invoices/quotes/${id}`));
    expect(new Set(told.map((n) => n.userId)).size).toBe(2);
  });
  it("can't be changed in the database once it went out", async () => {
    const { id } = await sent();
    await expect(
      db.update(s.quotes).set({ includesText: "Otra cosa" }).where(eq(s.quotes.id, id)),
    ).rejects.toThrow();
    await expect(
      db.update(s.termsVersions).set({ body: "x" }).where(eq(s.termsVersions.id, fx.terms.id)),
    ).rejects.toThrow();
  });
  it("is a draft again when the email doesn't go out, with the same number later", async () => {
    const id = await contractFor(fx, (await person()).id);
    mailbox.down = true;
    await expect(sendAgreement(id, fx.ana)).rejects.toBeTruthy();
    const back = await readQuote(id);
    expect(back).toMatchObject({ status: "draft", contractSnapshot: null, sentAt: null });
    mailbox.reset();
    await sendAgreement(id, fx.ana);
    expect((await readQuote(id)).number).toBe(back.number);
  });
  it("doesn't sign with an expired or a cancelled link", async () => {
    const { id, token } = await sent();
    expect(await signOnlineLater(token)).toBe("closed");
    await cancelLinks(id, fx.ana);
    expect(await sign(token)).toBe("closed");
    const [signer] = await signersOf(id);
    const url = await renewLink(signer.id, fx.ana, false);
    expect(await sign(url.split("/").at(-1)!)).toBeNull();
  });
  const signOnlineLater = async (token: string) => {
    const link = await readLink(token);
    return signOnline(
      token,
      { typedName: "P", strokes, accepted: ["terms"], documentSha256: link!.quote.documentSha256! },
      new Date(Date.now() + 40 * 86_400_000),
    );
  };
  it("expires unless it only waits for us", async () => {
    const a = await sent();
    const b = await sent();
    await sign(b.token);
    await expireQuotes(addDays(today, 31));
    expect((await readQuote(a.id)).status).toBe("expired");
    expect((await readQuote(b.id)).status).toBe("partially_signed");
  });
  it("signs on paper", async () => {
    const id = await contractFor(fx, (await person()).id);
    await markAgreementSent(id, fx.ana);
    expect(mailbox.sent).toHaveLength(0);
    const [signer] = await signersOf(id);
    const data = new TextEncoder().encode("%PDF-1.4 escaneado");
    const file = { name: "firmado.pdf", type: "application/pdf", data };
    await signOnPaper(
      { quoteId: id, signerIds: [signer.id], signedOn: today, early: true, file },
      fx.ana,
    );
    await signForStudex(id, fx.ana);
    expect(await readQuote(id)).toMatchObject({ status: "accepted", earlyStart: true });
    // The scan goes with the copy.
    expect(mailbox.sent[0].attachments).toHaveLength(2);
  });
});

describe("a minor", () => {
  it("needs both signatures, each with its own link", async () => {
    const { parent, child } = await minor();
    const id = await contractFor(fx, child.id);
    await sendAgreement(id, fx.ana);
    const t = tokens();
    expect(t[parent.email!]).toBeTruthy();
    expect(t[parent.email!]).not.toBe(t[child.email!]);
    expect(await sign(t[child.email!], ["terms", "early"])).toBeNull();
    // With only one there is no contract.
    await expect(signForStudex(id, fx.ana)).rejects.toMatchObject({
      message: "agreements.errors.notReady",
    });
    expect(await sign(t[parent.email!], ["terms"])).toBe("boxes");
    expect(await sign(t[parent.email!], ["terms", "guardian"])).toBeNull();
    await signForStudex(id, fx.ana);
    // Only one of them asked to start early: that isn't enough.
    expect(await readQuote(id)).toMatchObject({ status: "accepted", earlyStart: false });
  });
  it("is invoiced to the guardian", async () => {
    const { parent, child } = await minor();
    const id = await contractFor(fx, child.id);
    await sendAgreement(id, fx.ana);
    const t = tokens();
    await sign(t[child.email!], ["terms", "early"]);
    await sign(t[parent.email!], ["terms", "early", "guardian"]);
    await signForStudex(id, fx.ana);
    const [inv] = await draftsOf(id);
    expect(inv).toMatchObject({
      status: "draft",
      number: null,
      customerContactId: parent.id,
      totalInclCents: 34500,
    });
  });
});

describe("payments", () => {
  it("one draft per payment, when its moment comes, adding up to the total", async () => {
    const { id } = await complete(["terms", "early"]);
    expect((await draftsOf(id)).map((i) => i.totalInclCents)).toEqual([34500]);
    await prepareDuePayments(today);
    expect(await draftsOf(id)).toHaveLength(1);
    const second = await db
      .select()
      .from(s.quotePayments)
      .where(and(eq(s.quotePayments.quoteId, id), isNull(s.quotePayments.invoiceId)));
    await draftForPayment(second[0].id, fx.ana);
    await expect(draftForPayment(second[0].id, fx.ana)).rejects.toBeTruthy();
    const all = await draftsOf(id);
    expect(all.reduce((n, i) => n + i.totalInclCents, 0)).toBe(69000);
    expect(all.every((i) => i.status === "draft" && !i.number)).toBe(true);
  });
  it("without an early start, the first waits for the 14 days", async () => {
    const { id } = await complete();
    const until = (await readQuote(id)).withdrawUntil!;
    await prepareDuePayments(until);
    expect(await draftsOf(id)).toHaveLength(0);
    await prepareDuePayments(addDays(until, 1));
    expect(await draftsOf(id)).toHaveLength(1);
  });
});

describe("a new version", () => {
  it("cancels the links and has to be signed again", async () => {
    const { id, token } = await sent();
    await sign(token);
    const next = await duplicateQuote(id, fx.ana);
    expect((await readLink(token))!.state).toBe("revoked");
    expect((await readQuote(next)).replacesQuoteId).toBe(id);
    expect((await signersOf(next)).filter((x) => x.signedAt)).toHaveLength(0);
    await sendAgreement(next, fx.ana);
    expect((await readQuote(id)).status).toBe("rejected");
  });
  it("a complete contract holds until the new one is complete", async () => {
    const { id, contact } = await complete();
    const next = await duplicateQuote(id, fx.ana);
    await sendAgreement(next, fx.ana);
    expect((await readQuote(id)).status).toBe("accepted");
    await sign(tokens()[contact.email!]);
    await signForStudex(next, fx.ana);
    expect((await readQuote(id)).status).toBe("rejected");
  });
});

describe("withdrawing", () => {
  const who = { name: "Persona Ficticia", email: "nueva@example.test" };
  it("in time: closed, a receipt with date and time, and we are told", async () => {
    const { id, token } = await complete();
    mailbox.reset();
    const done = await withdrawByLink(token, who);
    expect(done).toMatchObject({ receipt: true, row: { inTime: true } });
    expect((await readQuote(id)).status).toBe("withdrawn");
    const receipt = mailbox.sent.find((m) => m.to === who.email)!;
    expect(receipt.text).toContain(done!.row.statement);
    expect(receipt.text).toMatch(/\d{1,2}:\d{2}/);
    expect(done!.row.refundDueOn).toBe(addDays(today, 14));
    // Twice is the same one.
    expect((await withdrawByLink(token, who))!.row.id).toBe(done!.row.id);

    await expect(markRefunded(done!.row.id, fx.ana)).rejects.toBeTruthy();
    await decideRefund({ id: done!.row.id, refundCents: 10000 }, fx.ana);
    await markRefunded(done!.row.id, fx.ana);
  });
  it("on the last day it still counts, a day later it is only written down", async () => {
    const a = await complete();
    await age(a.id, 14);
    expect((await withdrawByLink(a.token, who))!.row.inTime).toBe(true);
    const b = await complete();
    await age(b.id, 15);
    expect((await withdrawByLink(b.token, who))!.row.inTime).toBe(false);
    expect((await readQuote(b.id)).status).toBe("accepted");
  });
  it("from the public page, without saying whether we know the contract", async () => {
    const { id, contact } = await complete();
    const number = (await readQuote(id)).number!;
    const v = { name: "Persona", language: "es" as const, reference: number.toLowerCase() };
    const wrong = await withdrawPublicly({ ...v, email: "otra@example.test" });
    expect(wrong.row.quoteId).toBeNull();
    expect((await readQuote(id)).status).toBe("accepted");
    const right = await withdrawPublicly({ ...v, email: contact.email!.toLowerCase() });
    expect(right.row.quoteId).toBe(id);
    expect((await readQuote(id)).status).toBe("withdrawn");
    const other = await complete();
    await matchWithdrawal(wrong.row.id, other.id, fx.ana);
    expect((await readQuote(other.id)).status).toBe("withdrawn");
  });
  it("one that came by email counts from the day it came", async () => {
    const { id } = await complete();
    await recordWithdrawal({ quoteId: id, receivedOn: today }, fx.ana);
    expect((await readQuote(id)).status).toBe("withdrawn");
  });
  it("reminds us of the refund on the last day and after it", async () => {
    const { id, token } = await complete();
    await withdrawByLink(token, who);
    const href = `/invoices/quotes/${id}`;
    const count = async () =>
      (
        await db
          .select()
          .from(s.notifications)
          .where(and(eq(s.notifications.href, href), eq(s.notifications.type, "contract.refund")))
      ).length;
    await remindRefunds(addDays(today, 10));
    expect(await count()).toBe(0);
    await remindRefunds(addDays(today, 14));
    await remindRefunds(addDays(today, 15));
    expect(await count()).toBe(4);
  });
  it("says not to start on the project until the period is over", async () => {
    const { id, contact } = await complete();
    const [project] = await db
      .insert(s.projects)
      .values({
        name: "Solicitud",
        tradeNameId: fx.studex,
        customerContactId: contact.id,
        ownerUserId: fx.ana,
      })
      .returning();
    const until = (await readQuote(id)).withdrawUntil!;
    expect((await projectHolds([project.id])).get(project.id)).toBe(addDays(until, 1));
    expect((await projectHolds([project.id], addDays(until, 1))).size).toBe(0);
  });
});

describe("conditions", () => {
  it("a version that went out can't be changed or deleted; the next one archives it", async () => {
    await sent();
    const v = {
      id: fx.terms.id,
      tradeNameId: fx.studex,
      language: "es" as const,
      versionDate: today,
      body: "Otro texto",
      withdrawalForm: "Formulario",
    };
    await expect(deleteTerms(fx.terms.id, fx.ana)).rejects.toBeTruthy();
    // Changing it makes the next version; the text that went out stays.
    const next = await saveTerms(v, fx.ana);
    expect(next).not.toBe(fx.terms.id);
    await activateTerms(next, fx.ana);
    const [old] = await db
      .select()
      .from(s.termsVersions)
      .where(eq(s.termsVersions.id, fx.terms.id));
    expect(old).toMatchObject({ status: "archived", body: fx.terms.body });
  });
});

it("renders the page the customer sees as a PDF", async () => {
  const id = await contractFor(fx, (await person()).id);
  const { data } = await agreementPdf(id);
  expect(Buffer.from(data.slice(0, 5)).toString()).toBe("%PDF-");
});
