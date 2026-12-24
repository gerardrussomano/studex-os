import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { ToolError } from "@anthropic-ai/sdk/lib/tools/ToolError";
import { and, asc, desc, eq, gt, isNull, lt, ne, sql } from "drizzle-orm";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import { assistants, officeJobs, users } from "@/db/schema";
import { claudeConnection } from "@/lib/assistants/claude";
import { RULES } from "@/lib/assistants/instructions";
import type { Assistant } from "@/lib/assistants/service";
import { callTool, TOOLS } from "@/lib/assistants/tools";
import type { CurrentUser } from "@/lib/auth/session";
import { isoWeekday } from "@/lib/dates";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { todayInAmsterdam } from "@/lib/format";
import { rateLimit } from "@/lib/rate-limit";
import { oldest } from "./retention";
import { OFFICE, type OfficeView, type OfficeWho, type Working } from "./constants";

const MINUTE = 60_000;
/** After a call from its own app, an assistant counts as working for this long. */
const STILL_AT_IT = MINUTE;
const LANGUAGE = { es: "Spanish", ca: "Catalan", en: "English" } as const;
type Founder = Pick<CurrentUser, "id" | "name" | "initials" | "locale">;

const since = (ms: number) => new Date(Date.now() - ms);
const kept = () => gt(officeJobs.createdAt, oldest());

/** The Claude that sits in the office: the first one added that still has access. */
async function officeClaude(): Promise<Assistant | null> {
  const [row] = await db
    .select({
      id: assistants.id,
      userId: assistants.userId,
      name: assistants.name,
      canWrite: assistants.canWrite,
    })
    .from(assistants)
    .where(and(eq(assistants.kind, "claude"), isNull(assistants.removedAt)))
    .orderBy(asc(assistants.createdAt))
    .limit(1);
  return row ?? null;
}

/** A job the server cut off never reports back: it ends here, keeping what it saved. */
const endLostJobs = () =>
  db
    .update(officeJobs)
    .set({ status: "failed", error: "office.errors.interrupted", finishedAt: new Date() })
    .where(
      and(eq(officeJobs.status, "working"), lt(officeJobs.createdAt, since(OFFICE.maxMs + MINUTE))),
    );

// --- What the page shows --------------------------------------------------------
/** Who is working on what (both founders see it) and this founder's own chat. */
export async function officeView(founderId: string): Promise<OfficeView> {
  await endLostJobs();
  const [jobs, running, calls, claude] = await Promise.all([
    db
      .select({
        id: officeJobs.id,
        request: officeJobs.request,
        reply: officeJobs.reply,
        status: officeJobs.status,
        links: officeJobs.links,
        error: officeJobs.error,
      })
      .from(officeJobs)
      .where(and(eq(officeJobs.userId, founderId), kept()))
      .orderBy(desc(officeJobs.createdAt))
      .limit(OFFICE.shown),
    db
      .select({ kind: assistants.kind, tool: officeJobs.tool, name: users.name })
      .from(officeJobs)
      .innerJoin(assistants, eq(assistants.id, officeJobs.assistantId))
      .innerJoin(users, eq(users.id, officeJobs.userId))
      .where(and(eq(officeJobs.status, "working"), isNull(assistants.removedAt)))
      // Both founders at once: each sees their own.
      .orderBy(desc(sql`${officeJobs.userId} = ${founderId}`), desc(officeJobs.createdAt)),
    db
      .select({ kind: assistants.kind, tool: assistants.workingTool })
      .from(assistants)
      .where(and(gt(assistants.workingAt, since(STILL_AT_IT)), isNull(assistants.removedAt)))
      .orderBy(desc(assistants.workingAt)),
    officeClaude(),
  ]);
  const connection = claudeConnection();
  const working = (who: OfficeWho): Working | null => {
    const job = running.find((r) => r.kind === who);
    if (job) return { tool: job.tool, name: job.name };
    const call = calls.find((c) => c.kind === who);
    return call ? { tool: call.tool, name: null } : null;
  };
  return {
    working: { claude: working("claude"), muse: working("muse") },
    claude: !claude ? "missing" : connection ? "ready" : "off",
    viaNeon: connection?.viaNeon ?? false,
    jobs: jobs.reverse(),
  };
}

// --- A job ----------------------------------------------------------------------
/** Puts a request on Claude's desk. `runJob` does it. */
export async function askClaude(request: string, founderId: string): Promise<string> {
  await endLostJobs();
  const claude = await officeClaude();
  if (!claude) throw new UserError("office.errors.missing");
  if (!claudeConnection()) throw new UserError("office.errors.off");
  const [busy] = await db
    .select({ id: officeJobs.id })
    .from(officeJobs)
    .where(and(eq(officeJobs.userId, founderId), eq(officeJobs.status, "working")));
  if (busy) throw new UserError("office.errors.busy");
  if (!(await rateLimit(`office:${founderId}`, OFFICE.perDay, 24 * 60 * 60)))
    throw new UserError("office.errors.tooMany");
  const [row] = await db
    .insert(officeJobs)
    .values({ assistantId: claude.id, userId: founderId, request })
    .onConflictDoNothing()
    .returning({ id: officeJobs.id });
  // Two tabs at the same moment: the database lets one through.
  if (!row) throw new UserError("office.errors.busy");
  return row.id;
}

const WEEKDAYS = "Monday Tuesday Wednesday Thursday Friday Saturday Sunday".split(" ");
const instructions = (
  founder: Founder,
  today: string,
) => `You are Claude, at your desk in the virtual office inside Studex OS. One of the two founders has just given you something to do.
${RULES}
You are talking to ${founder.name ?? founder.initials} (founder id ${founder.id}). "Me" and "my" mean this founder. Today is ${WEEKDAYS[isoWeekday(today) - 1]} ${today}.
Do what is asked with your tools, then answer in ${LANGUAGE[founder.locale]}, in plain text without Markdown, in a few short sentences. Links to what you saved appear under your answer by themselves, so don't write addresses or ids.
If something you need is missing, ask for it in one question instead of guessing. Say that something is saved only when a tool said so, and say it plainly when you couldn't do it.`;

/** Earlier exchanges, so "add her phone too" makes sense. */
async function conversation(job: typeof officeJobs.$inferSelect) {
  const earlier = (
    await db
      .select()
      .from(officeJobs)
      .where(
        and(
          eq(officeJobs.userId, job.userId),
          eq(officeJobs.assistantId, job.assistantId),
          ne(officeJobs.id, job.id),
          ne(officeJobs.status, "working"),
          kept(),
        ),
      )
      .orderBy(desc(officeJobs.createdAt))
      .limit(OFFICE.remembered)
  ).reverse();
  const saved = earlier.flatMap((j) => j.links.map((l) => `${l.tool}: ${l.href}`));
  const messages: Anthropic.Beta.BetaMessageParam[] = earlier.flatMap((j) => [
    { role: "user" as const, content: j.request },
    { role: "assistant" as const, content: j.reply || "I stopped before finishing this." },
  ]);
  const note = saved.length
    ? `<saved_earlier>\nWhat you already saved in this chat:\n${saved.join("\n")}\n</saved_earlier>\n\n`
    : "";
  messages.push({ role: "user", content: note + job.request });
  return messages;
}

/** The message a founder gets when Claude can't be reached. Nothing of the chat goes to the logs. */
function reason(e: unknown, timedOut: boolean): string {
  if (e instanceof UserError) return e.message;
  if (timedOut) return "office.errors.tooLong";
  if (!(e instanceof Anthropic.APIError)) {
    console.error("office job failed", nameOf(e));
    return "office.errors.unreachable";
  }
  console.error("office job failed", e.status);
  if (claudeConnection()?.viaNeon) {
    // Neon: 403 before the first credit is bought, 429 when it has run out.
    const why = (e.error as { unavailable_reason?: string } | undefined)?.unavailable_reason;
    if (e.status === 403 || why === "credits_required") return "office.errors.creditNeon";
  }
  if (e.status === 402) return "office.errors.creditAnthropic";
  if (e.status === 401 || e.status === 403) return "office.errors.refusedKey";
  return e.status === 429 ? "office.errors.crowded" : "office.errors.unreachable";
}
const nameOf = (e: unknown) => (e instanceof Error ? e.name : "error");

/** Does the job. Always ends it, one way or another; never throws. */
export async function runJob(id: string, founder: Founder): Promise<void> {
  const signal = AbortSignal.timeout(OFFICE.maxMs);
  const update = (v: PgUpdateSetSource<typeof officeJobs>) =>
    db
      .update(officeJobs)
      .set(v)
      .where(and(eq(officeJobs.id, id), eq(officeJobs.status, "working")));
  try {
    const [job] = await db.select().from(officeJobs).where(eq(officeJobs.id, id));
    const [me, connection] = [await officeClaude(), claudeConnection()];
    if (!job || !me || me.id !== job.assistantId) throw new UserError("office.errors.missing");
    if (!connection) throw new UserError("office.errors.off");

    const tools = TOOLS.filter((t) => !t.write || me.canWrite).map((t) =>
      betaZodTool({
        name: t.name,
        description: t.description,
        inputSchema: t.input,
        run: async (args) => {
          if (signal.aborted) throw new ToolError("Out of time.");
          await update({ tool: t.name });
          const res = await callTool(t, args, me);
          if (!res.ok) throw new ToolError(res.error);
          if (t.write && res.href) {
            const link = JSON.stringify([{ tool: t.name, href: res.href }]);
            await update({ links: sql`${officeJobs.links} || ${link}::jsonb` });
          }
          return JSON.stringify(res.data);
        },
      }),
    );
    const last = await connection.client.beta.messages
      .toolRunner(
        {
          model: connection.model,
          max_tokens: 16_000,
          max_iterations: OFFICE.maxSteps,
          // Neon's service passes on single requests only.
          thread: false,
          cache_control: { type: "ephemeral" },
          output_config: { effort: "medium" },
          system: instructions(founder, todayInAmsterdam()),
          tools,
          messages: await conversation(job),
          ...connection.extra,
        },
        { signal },
      )
      .runUntilDone();
    if (last.stop_reason === "refusal") throw new UserError("office.errors.declined");
    if (last.stop_reason !== "end_turn") throw new UserError("office.errors.tooLong");
    const reply = last.content
      .flatMap((b) => (b.type === "text" ? [b.text] : []))
      .join("\n")
      .trim();
    await update({ status: "done", reply, tool: null, finishedAt: new Date() });
  } catch (e) {
    await update({
      status: "failed",
      error: reason(e, signal.aborted),
      tool: null,
      finishedAt: new Date(),
    }).catch((x) => console.error("office job not closed", nameOf(x)));
  }
}

// --- Privacy --------------------------------------------------------------------
/** For the public list of who handles our data. */
export async function officeProcessors() {
  const connection = claudeConnection();
  const claude = connection ? await officeClaude() : null;
  return { claude: Boolean(claude), viaNeon: Boolean(claude && connection?.viaNeon) };
}
