import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import * as s from "@/db/schema";
import {
  addAssistant,
  type Assistant,
  authenticate,
  createKey,
  noteWork,
  removeAssistant,
} from "@/lib/assistants/service";
import { callTool, TOOLS } from "@/lib/assistants/tools";
import { db } from "@/lib/db";
import { todayInAmsterdam } from "@/lib/format";
import { translatorFor } from "@/lib/i18n/translator";
import { connectTask, disconnectTask, taskSince } from "@/lib/office/claude-task";
import { OFFICE } from "@/lib/office/constants";
import { eraseOldChats } from "@/lib/office/retention";
import { askClaude, doTool, officeView } from "@/lib/office/service";
import { OFFICE_TOOLS } from "@/lib/office/tools";
import { SESSION } from "../helpers/claude-tasks";
import { freshDb } from "./setup";

vi.mock("next-auth", () => ({ default: () => ({}) }));
vi.mock("@/lib/auth", () => ({ auth: async () => null }));

/** Stands in for Anthropic: which tasks were started, and what it answers to that. */
const claude = await vi.hoisted(async () => {
  const { fakeClaudeTasks } = await import("../helpers/claude-tasks");
  const answer = { status: 200 };
  const server = await fakeClaudeTasks(() => answer.status);
  process.env.E2E_CLAUDE_URL = server.url;
  return { ...server, answer };
});

let ctx: Awaited<ReturnType<typeof freshDb>>;
let ana: string, marc: string, claudeId: string, museId: string;
/** The Claude of each founder's own account, as the connector sees it. */
let anas: Assistant, marcs: Assistant, muse: Assistant;
const TOKEN = "sk-ant-oat01-only-for-tests-0000";

const office = async (name: string, args: object, me: Assistant) => {
  const r = await callTool(
    OFFICE_TOOLS.find((t) => t.name === name)!,
    args,
    me,
  );
  if (!r.ok) throw new Error(r.error);
  return r.data as Record<string, never> & { id: string };
};
const take = (me = anas) => office("get_office_request", {}, me);
const answer = (id: string, text: string, me = anas) =>
  office("answer_office_request", { id, answer: text }, me);
const use = (name: string, args: object, me = anas) =>
  doTool(
    TOOLS.find((t) => t.name === name)!,
    args,
    me,
  );
const jobs = async (who = ana) => (await officeView(who)).jobs;
const ago = (ms: number) => new Date(Date.now() - ms);

beforeAll(async () => {
  ctx = await freshDb();
  [ana, marc] = (
    await db
      .insert(s.users)
      .values([
        { email: "ana@studex.test", name: "Ana" },
        { email: "marc@studex.test", name: "Marc", locale: "en" },
      ])
      .returning()
  ).map((u) => u.id);
});
afterAll(async () => {
  await claude.stop();
  await ctx.sql.end();
});
beforeEach(async () => {
  for (const t of [s.officeJobs, s.officeTasks, s.assistants, s.rateLimits]) await db.delete(t);
  claude.starts.length = 0;
  claude.answer.status = 200;
  [claudeId, museId] = await db.transaction(async (tx) => [
    await addAssistant(tx, { kind: "claude", name: "Claude", canWrite: true }, ana),
    await addAssistant(tx, { kind: "muse", name: "Muse", canWrite: true }, ana),
  ]);
  anas = (await authenticate(`Bearer ${await createKey(claudeId, ana)}`))!;
  marcs = { ...anas, founderId: marc };
  muse = (await authenticate(`Bearer ${await createKey(museId, ana)}`))!;
  await connectTask({ taskId: "trig_ana00000", token: TOKEN }, ana);
  await connectTask({ taskId: "trig_marc0000", token: `${TOKEN}-marc` }, marc);
});

describe("connecting an account", () => {
  it("keeps the token encrypted, out of the log, and only for its founder", async () => {
    const rows = await db.select().from(s.officeTasks);
    const log = await db.select().from(s.auditLog);
    expect(JSON.stringify([rows, log])).not.toContain("only-for-tests");
    expect(rows).toHaveLength(2);
    // A row copied onto another founder doesn't open.
    await db
      .update(s.officeTasks)
      .set({ token: rows.find((r) => r.userId === ana)!.token })
      .where(eq(s.officeTasks.userId, marc));
    await expect(askClaude("Hola", marc)).rejects.toThrow("office.errors.off");
  });

  it("is each founder's own, and can be undone", async () => {
    await disconnectTask(ana);
    expect(await taskSince(ana)).toBeNull();
    expect((await officeView(ana)).claude).toBe("off");
    expect((await officeView(marc)).claude).toBe("ready");
    await expect(askClaude("Hola", ana)).rejects.toThrow("office.errors.off");
    expect(claude.starts).toEqual([]);
  });
});

describe("a request", () => {
  it("starts the founder's own task once, and sends nothing of the request along", async () => {
    await askClaude("Secreto de Ana", ana);
    expect(claude.starts).toHaveLength(1);
    const [start] = claude.starts;
    expect(start.path).toBe("/v1/claude_code/routines/trig_ana00000/fire");
    expect(start.headers.authorization).toBe(`Bearer ${TOKEN}`);
    expect(start.headers["anthropic-version"]).toBeTruthy();
    expect(start.body).toBe("");
    expect(await jobs()).toMatchObject([{ status: "working", sessionUrl: SESSION }]);
  });

  it("is collected, done and answered, with links to what was saved", async () => {
    await askClaude("Crea una tarea para llamar a la IND", ana);
    const job = await take();
    expect(job).toMatchObject({
      waiting: true,
      request: "Crea una tarea para llamar a la IND",
      from: { founderId: ana, name: "Ana" },
      answerIn: "Spanish",
      today: expect.stringMatching(new RegExp(`^\\w+day ${todayInAmsterdam()}$`)),
      earlier: [],
    });
    await use("search", { query: "visado" });
    expect((await officeView(marc)).working.claude).toEqual({ tool: "search", name: "Ana" });
    await use("create_task", { title: "Llamar a la IND", assigneeId: ana });
    await answer(job.id, "Creada.");
    const [row] = await db.select().from(s.tasks).where(eq(s.tasks.title, "Llamar a la IND"));
    expect(await jobs()).toMatchObject([
      {
        status: "done",
        reply: "Creada.",
        error: null,
        links: [{ tool: "create_task", href: expect.stringContaining(row.id) }],
      },
    ]);
    // The bubble goes with the answer.
    expect((await officeView(ana)).working.claude).toBeNull();
  });

  it("comes with this founder's earlier ones, never the other's", async () => {
    await askClaude("Secreto de Marc", marc);
    expect(await take(marcs)).toMatchObject({ request: "Secreto de Marc", answerIn: "English" });
    await askClaude("Crea la tarea Uno", ana);
    const first = await take();
    await use("create_task", { title: "Uno", assigneeId: ana });
    await answer(first.id, "Creada.");
    await askClaude("Ponle fecha", ana);
    const second = await take();
    expect(second.earlier).toMatchObject([
      { request: "Crea la tarea Uno", answer: "Creada.", saved: [{ tool: "create_task" }] },
    ]);
    expect(JSON.stringify(second)).not.toContain("Secreto");
    await expect(answer(second.id, "Hecho.", marcs)).rejects.toThrow("already closed");
  });

  it("is handed over once, so two runs never do the same work", async () => {
    expect(await take()).toMatchObject({ waiting: false });
    await askClaude("Hola", ana);
    await take();
    // The first answer may have got lost on its way.
    expect(await take()).toMatchObject({ waiting: true });
    await db.update(s.officeJobs).set({ startedAt: ago(61_000) });
    expect(await take()).toMatchObject({ waiting: false });
  });
});

describe("limits", () => {
  it("takes one request at a time from each founder, also at the same moment", async () => {
    const two = await Promise.allSettled([askClaude("a", ana), askClaude("b", ana)]);
    expect(two.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    await expect(askClaude("c", ana)).rejects.toThrow("office.errors.busy");
    await expect(askClaude("d", marc)).resolves.toBeTruthy();
    expect(claude.starts).toHaveLength(2);
  });

  it("stops after the day's requests", async () => {
    await db.insert(s.rateLimits).values({
      key: `office:${ana}`,
      windowStart: new Date(Math.floor(Date.now() / 864e5) * 864e5),
      count: OFFICE.perDay,
    });
    await expect(askClaude("a", ana)).rejects.toThrow("office.errors.tooMany");
  });

  it("obeys Settings: without access there is no office", async () => {
    await removeAssistant(claudeId, ana);
    await expect(askClaude("Otra", ana)).rejects.toThrow("office.errors.missing");
    expect((await officeView(ana)).claude).toBe("missing");
  });
});

describe("when it goes wrong", () => {
  it.each([
    [400, "office.errors.paused"],
    [401, "office.errors.refused"],
    [404, "office.errors.refused"],
    [429, "office.errors.limit"],
    [503, "office.errors.unreachable"],
  ])("a start that ends in %s says %s, and leaves nothing behind", async (status, error) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    claude.answer.status = status;
    await expect(askClaude("Nombre Secreto", ana)).rejects.toThrow(error);
    expect(claude.starts).toHaveLength(1);
    expect(await jobs()).toEqual([]);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/Secreto|sk-ant/);
    log.mockRestore();
  });

  it("gives up on a request that Claude never collects", async () => {
    await askClaude("Hola", ana);
    await db.update(s.officeJobs).set({ createdAt: ago(OFFICE.startMs + 1000) });
    expect(await jobs()).toMatchObject([
      { status: "failed", error: "office.errors.notStarted", sessionUrl: SESSION },
    ]);
    // Whoever comes later finds nothing to do.
    expect(await take()).toMatchObject({ waiting: false });
  });

  it("closes work left half done, keeping what it saved, and still takes a late answer", async () => {
    await askClaude("Crea dos tareas", ana);
    const { id } = await take();
    await use("create_task", { title: "Una", assigneeId: ana });
    await db.update(s.officeJobs).set({ startedAt: ago(OFFICE.workMs + 1000) });
    const [job] = await jobs();
    expect(job).toMatchObject({ status: "failed", error: "office.errors.interrupted" });
    expect(job.links).toHaveLength(1);
    await answer(id, "Creadas las dos.");
    expect(await jobs()).toMatchObject([
      { status: "done", reply: "Creadas las dos.", error: null },
    ]);
    await expect(answer(id, "Otra vez.")).rejects.toThrow("already closed");
  });
});

describe("the bubbles", () => {
  it("show each founder their own request when both ask at once, and never what was typed", async () => {
    await askClaude("Lo de Ana", ana);
    await askClaude("Lo de Marc", marc);
    const [a, m] = [await officeView(ana), await officeView(marc)];
    expect(a.working.claude).toEqual({ tool: null, name: "Ana" });
    expect(m.working.claude).toEqual({ tool: null, name: "Marc" });
    expect(JSON.stringify(m)).not.toContain("Lo de Ana");
  });

  it("show work from their own apps for a minute, without touching a request", async () => {
    await askClaude("Hola", ana);
    await use("list_tasks", {}, muse);
    const { working } = await officeView(ana);
    expect(working).toEqual({
      claude: { tool: null, name: "Ana" },
      muse: { tool: "list_tasks", name: null },
    });
    await db.update(s.assistants).set({ workingAt: sql`now() - interval '61 seconds'` });
    expect((await officeView(ana)).working.muse).toBeNull();
    await noteWork(claudeId, "search");
    expect((await officeView(ana)).working.claude).toEqual({ tool: null, name: "Ana" });
  });
});

it("refuses to write for who may only look", async () => {
  const args = { title: "Dos", assigneeId: ana };
  expect((await use("create_task", args, { ...muse, canWrite: false })).ok).toBe(false);
  expect(await use("create_task", args, muse)).toMatchObject({
    ok: true,
    href: expect.stringMatching(/^\/tasks/),
  });
});

it("has words for everything it can say, in every language", () => {
  const files = ["service", "claude-task"].map((f) =>
    readFileSync(new URL(`../../lib/office/${f}.ts`, import.meta.url), "utf8"),
  );
  const keys = [...files.join().matchAll(/"(office\.errors\.\w+)"/g)].map((m) => m[1]);
  expect(new Set(keys).size).toBeGreaterThan(8);
  for (const locale of ["es", "ca", "en"] as const) {
    const t = translatorFor(locale);
    for (const key of keys) expect(t.has(key), `${locale} ${key}`).toBe(true);
    for (const { name } of TOOLS) expect(t.has(`office.doing.${name}`), name).toBe(true);
  }
});

it("erases chats after 30 days", async () => {
  await askClaude("Vieja", ana);
  await answer((await take()).id, "Hecho.");
  await db.update(s.officeJobs).set({ createdAt: sql`now() - interval '31 days'` });
  await askClaude("Nueva", ana);
  expect((await jobs()).map((j) => j.request)).toEqual(["Nueva"]);
  await eraseOldChats();
  expect((await db.select().from(s.officeJobs)).map((j) => j.request)).toEqual(["Nueva"]);
});
