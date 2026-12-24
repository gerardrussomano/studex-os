import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import * as s from "@/db/schema";
import { addAssistant, noteWork, removeAssistant, setCanWrite } from "@/lib/assistants/service";
import { callTool, TOOLS } from "@/lib/assistants/tools";
import { db } from "@/lib/db";
import { todayInAmsterdam } from "@/lib/format";
import { translatorFor } from "@/lib/i18n/translator";
import { OFFICE } from "@/lib/office/constants";
import { eraseOldChats } from "@/lib/office/retention";
import { askClaude, officeProcessors, officeView, runJob } from "@/lib/office/service";
import type { ClaudeAnswer, ClaudeRequest } from "../helpers/fake-claude";
import { fails, says, stopsWith, uses } from "../helpers/fake-claude";
import { freshDb } from "./setup";

vi.mock("next-auth", () => ({ default: () => ({}) }));
vi.mock("@/lib/auth", () => ({ auth: async () => null }));

/** What the stand-in answers, one step at a time, and what it was asked. */
const claude = await vi.hoisted(async () => {
  const { startFakeClaude } = await import("../helpers/fake-claude");
  const state = {
    asked: [] as ClaudeRequest[],
    steps: [] as (ClaudeAnswer | ((r: ClaudeRequest) => ClaudeAnswer | Promise<ClaudeAnswer>))[],
    stop: async () => {},
  };
  const server = await startFakeClaude((r) => {
    state.asked.push(r);
    const step = state.steps.length > 1 ? state.steps.shift()! : state.steps[0];
    return typeof step === "function" ? step(r) : step;
  });
  state.stop = async () => void (await server.stop());
  delete process.env.ANTHROPIC_API_KEY;
  process.env.NEON_AI_GATEWAY_TOKEN = "stand-in";
  process.env.NEON_AI_GATEWAY_BASE_URL = `${server.url}/`;
  return state;
});

let ctx: Awaited<ReturnType<typeof freshDb>>;
let claudeId: string, museId: string;
const founder = (id: string, name: string) => ({
  id,
  name,
  initials: name[0],
  locale: "es" as const,
});
let ana: ReturnType<typeof founder>, marc: ReturnType<typeof founder>;

const ask = async (text: string, who = ana) => {
  const id = await askClaude(text, who.id);
  await runJob(id, who);
  return (await officeView(who.id)).jobs.find((j) => j.id === id)!;
};
const task = (title: string) => uses("create_task", { title, assigneeId: ana.id });

beforeAll(async () => {
  ctx = await freshDb();
  const users = await db
    .insert(s.users)
    .values([
      { email: "ana@studex.test", name: "Ana" },
      { email: "marc@studex.test", name: "Marc" },
    ])
    .returning();
  ana = founder(users[0].id, "Ana");
  marc = founder(users[1].id, "Marc");
});
afterAll(async () => {
  await claude.stop();
  await ctx.sql.end();
});
beforeEach(async () => {
  await db.delete(s.officeJobs);
  await db.delete(s.assistants);
  await db.delete(s.rateLimits);
  claude.asked.length = 0;
  claude.steps = [says("Hecho.")];
  [claudeId, museId] = await db.transaction(async (tx) => [
    await addAssistant(tx, { kind: "claude", name: "Claude", canWrite: true }, ana.id),
    await addAssistant(tx, { kind: "muse", name: "Muse", canWrite: true }, ana.id),
  ]);
});

describe("a job", () => {
  it("does the work, answers and links to what it saved", async () => {
    claude.steps = [uses("search", { query: "visado" }), task("Llamar a la IND"), says("Creada.")];
    const job = await ask("Crea una tarea para llamar a la IND");
    expect(job).toMatchObject({ status: "done", reply: "Creada.", error: null });
    const [row] = await db.select().from(s.tasks).where(eq(s.tasks.title, "Llamar a la IND"));
    expect(job.links).toEqual([{ tool: "create_task", href: expect.stringContaining(row.id) }]);
    const [logged] = await db.select().from(s.assistantActions);
    expect(logged).toMatchObject({ assistantId: claudeId, tool: "create_task" });
  });

  it("goes through Neon with its token, and tells Claude who is asking and in which language", async () => {
    await ask("Hola");
    const [r] = claude.asked;
    expect(r.path).toMatch(/^\/anthropic\/v1\/messages/);
    expect(r.headers.authorization).toBe("Bearer stand-in");
    expect(r.headers["x-api-key"]).toBeUndefined();
    expect(r.body).not.toHaveProperty("thread");
    expect(r.body.system).toContain(ana.id);
    expect(r.body.system).toContain("Spanish");
    expect(r.body.system).toMatch(new RegExp(`Today is \\w+day ${todayInAmsterdam()}`));
  });

  it("sends earlier exchanges along, and only this founder's", async () => {
    claude.steps = [task("Uno"), says("Creada.")];
    await ask("Crea la tarea Uno");
    claude.steps = [says("Listo.")];
    await ask("Secreto de Marc", marc);
    await ask("Ponle fecha");
    const sent = claude.asked.at(-1)!.body.messages;
    expect(sent.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    const all = JSON.stringify(sent);
    expect(all).toContain("Crea la tarea Uno");
    expect(all).toContain("create_task: /tasks");
    expect(all).not.toContain("Secreto");
  });

  it("tells Claude when a tool refuses, and carries on", async () => {
    claude.steps = [uses("create_task", { title: "" }), says("Falta el título.")];
    expect(await ask("Crea una tarea")).toMatchObject({ status: "done", links: [] });
    const last = claude.asked.at(-1)!.body.messages.at(-1)!.content;
    expect(last).toMatchObject([{ type: "tool_result", is_error: true }]);
  });
});

describe("limits", () => {
  it("takes one job at a time from each founder, also at the same moment", async () => {
    const two = await Promise.allSettled([askClaude("a", ana.id), askClaude("b", ana.id)]);
    expect(two.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    await expect(askClaude("c", ana.id)).rejects.toThrow("office.errors.busy");
    await expect(askClaude("d", marc.id)).resolves.toBeTruthy();
  });

  it("stops after the day's requests", async () => {
    await db.insert(s.rateLimits).values({
      key: `office:${ana.id}`,
      windowStart: new Date(Math.floor(Date.now() / 864e5) * 864e5),
      count: OFFICE.perDay,
    });
    await expect(askClaude("a", ana.id)).rejects.toThrow("office.errors.tooMany");
  });

  it("stops a job that goes round in circles", async () => {
    claude.steps = [uses("search", { query: "x" })];
    expect(await ask("Busca")).toMatchObject({ status: "failed", error: "office.errors.tooLong" });
    expect(claude.asked).toHaveLength(OFFICE.maxSteps);
  });

  it("obeys Settings: only looks, or no access at all", async () => {
    await setCanWrite(claudeId, false, ana.id);
    await ask("Crea una tarea");
    const offered = claude.asked[0].body.tools.map((t) => t.name);
    expect(offered).toContain("search");
    expect(offered).not.toContain("create_task");
    const waiting = await askClaude("Otra", ana.id);
    await removeAssistant(claudeId, ana.id);
    await runJob(waiting, ana);
    expect(claude.asked).toHaveLength(1);
    await expect(askClaude("Otra", ana.id)).rejects.toThrow("office.errors.missing");
    expect((await officeView(ana.id)).claude).toBe("missing");
  });
});

describe("when it goes wrong", () => {
  it.each([
    ["the key is refused", fails(401), "office.errors.refusedKey"],
    ["Neon has no credit yet", fails(403), "office.errors.creditNeon"],
    [
      "credit ran out",
      fails(429, { unavailable_reason: "credits_required" }),
      "office.errors.creditNeon",
    ],
    ["too much at once", fails(429), "office.errors.crowded"],
    ["Claude is down", fails(500), "office.errors.unreachable"],
    ["Claude declines", stopsWith("refusal"), "office.errors.declined"],
    ["the answer is cut short", stopsWith("max_tokens"), "office.errors.tooLong"],
  ])("says so when %s", async (_, answer, error) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    claude.steps = [answer];
    expect(await ask("Nombre Secreto")).toMatchObject({ status: "failed", error });
    expect(JSON.stringify(log.mock.calls)).not.toContain("Secreto");
    log.mockRestore();
  });

  it("closes a job the server cut off, keeping what it had saved", async () => {
    const id = await askClaude("Crea dos tareas", ana.id);
    await db
      .update(s.officeJobs)
      .set({
        links: [{ tool: "create_task", href: "/tasks?task=1" }],
        createdAt: new Date(Date.now() - OFFICE.maxMs - 61_000),
      })
      .where(eq(s.officeJobs.id, id));
    const view = await officeView(ana.id);
    expect(view.working.claude).toBeNull();
    expect(view.jobs[0]).toMatchObject({ status: "failed", error: "office.errors.interrupted" });
    expect(view.jobs[0].links).toHaveLength(1);
    await expect(askClaude("Sigue", ana.id)).resolves.toBeTruthy();
  });
});

describe("the bubbles", () => {
  it("show both founders what Claude is doing, but not what was typed", async () => {
    let seen: Awaited<ReturnType<typeof officeView>> | undefined;
    claude.steps = [
      task("Uno"),
      async () => {
        seen = await officeView(marc.id);
        return says("Creada.");
      },
    ];
    const id = await askClaude("Crea la tarea Uno", ana.id);
    expect((await officeView(marc.id)).working.claude).toEqual({ tool: null, name: "Ana" });
    await runJob(id, ana);
    expect(seen).toMatchObject({ working: { claude: { tool: "create_task" }, muse: null } });
    expect(seen!.jobs).toEqual([]);
    expect((await officeView(marc.id)).working.claude).toBeNull();
  });

  it("show each founder their own request when both ask at once", async () => {
    await askClaude("Lo de Ana", ana.id);
    await askClaude("Lo de Marc", marc.id);
    expect((await officeView(ana.id)).working.claude?.name).toBe("Ana");
    expect((await officeView(marc.id)).working.claude?.name).toBe("Marc");
  });

  it("show work from their own apps for a minute", async () => {
    await noteWork(museId, "log_hours");
    const { working } = await officeView(ana.id);
    expect(working).toEqual({ claude: null, muse: { tool: "log_hours", name: null } });
    await db.update(s.assistants).set({ workingAt: sql`now() - interval '61 seconds'` });
    expect((await officeView(ana.id)).working.muse).toBeNull();
  });
});

describe("the door for tool calls", () => {
  const create = TOOLS.find((t) => t.name === "create_task")!;
  it("says where to find what it saved, and refuses who may only look", async () => {
    const me = { id: museId, userId: null as never, name: "Muse", canWrite: true };
    const [row] = await db.select().from(s.assistants).where(eq(s.assistants.id, museId));
    me.userId = row.userId as never;
    const args = { title: "Dos", assigneeId: ana.id };
    expect(await callTool(create, args, me)).toMatchObject({
      ok: true,
      href: expect.stringMatching(/^\/tasks/),
    });
    expect((await callTool(create, args, { ...me, canWrite: false })).ok).toBe(false);
  });
});

it("has words for everything it can say, in every language", () => {
  const dir = new URL("../../lib/office/service.ts", import.meta.url);
  const keys = [...readFileSync(dir, "utf8").matchAll(/"(office\.errors\.\w+)"/g)].map((m) => m[1]);
  expect(keys.length).toBeGreaterThan(8);
  for (const locale of ["es", "ca", "en"] as const) {
    const t = translatorFor(locale);
    for (const key of keys) expect(t.has(key), `${locale} ${key}`).toBe(true);
    for (const { name } of TOOLS) expect(t.has(`office.doing.${name}`), name).toBe(true);
  }
});

it("knows who handles what is typed here, for the public list", async () => {
  expect(await officeProcessors()).toEqual({ claude: true, viaNeon: true });
  await removeAssistant(claudeId, ana.id);
  expect(await officeProcessors()).toEqual({ claude: false, viaNeon: false });
});

it("erases chats after 30 days", async () => {
  await ask("Vieja");
  await db.update(s.officeJobs).set({ createdAt: sql`now() - interval '31 days'` });
  await ask("Nueva");
  expect((await officeView(ana.id)).jobs.map((j) => j.request)).toEqual(["Nueva"]);
  await eraseOldChats();
  expect((await db.select().from(s.officeJobs)).map((j) => j.request)).toEqual(["Nueva"]);
});
