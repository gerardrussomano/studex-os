import "server-only";
import { and, asc, desc, eq, gt, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import { assistants, officeJobs, users } from "@/db/schema";
import { type Assistant, noteWork } from "@/lib/assistants/service";
import { callTool, type Tool, type ToolResult } from "@/lib/assistants/tools";
import { isoWeekday } from "@/lib/dates";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { todayInAmsterdam } from "@/lib/format";
import { rateLimit } from "@/lib/rate-limit";
import { startTask, taskSince } from "./claude-task";
import { OFFICE, type OfficeView, type OfficeWho, type Working } from "./constants";
import { oldest } from "./retention";

const MINUTE = 60_000;
/** After a call from its own app, an assistant counts as working for this long. */
const STILL_AT_IT = MINUTE;
const LANGUAGE = { es: "Spanish", ca: "Catalan", en: "English" } as const;
const WEEKDAYS = "Monday Tuesday Wednesday Thursday Friday Saturday Sunday".split(" ");

const since = (ms: number) => new Date(Date.now() - ms);
const kept = () => gt(officeJobs.createdAt, oldest());

/** The Claude that sits in the office: the first one added that still has access. */
async function officeClaude(): Promise<string | null> {
  const [row] = await db
    .select({ id: assistants.id })
    .from(assistants)
    .where(and(eq(assistants.kind, "claude"), isNull(assistants.removedAt)))
    .orderBy(asc(assistants.createdAt))
    .limit(1);
  return row?.id ?? null;
}

const NOT_STARTED = "office.errors.notStarted";
const INTERRUPTED = "office.errors.interrupted";
/** A request nobody picked up, or that was left half done, ends here. What it saved stays. */
async function endLostJobs() {
  const end = (error: string) => ({
    status: "failed" as const,
    error,
    tool: null,
    finishedAt: new Date(),
  });
  const working = eq(officeJobs.status, "working");
  await db
    .update(officeJobs)
    .set(end(NOT_STARTED))
    .where(
      and(working, isNull(officeJobs.startedAt), lt(officeJobs.createdAt, since(OFFICE.startMs))),
    );
  await db
    .update(officeJobs)
    .set(end(INTERRUPTED))
    .where(and(working, lt(officeJobs.startedAt, since(OFFICE.workMs))));
}

// --- What the page shows --------------------------------------------------------
/** Who is working on what (both founders see it) and this founder's own chat. */
export async function officeView(founderId: string): Promise<OfficeView> {
  await endLostJobs();
  const [jobs, running, calls, claude, connected] = await Promise.all([
    db
      .select({
        id: officeJobs.id,
        request: officeJobs.request,
        reply: officeJobs.reply,
        status: officeJobs.status,
        links: officeJobs.links,
        error: officeJobs.error,
        sessionUrl: officeJobs.sessionUrl,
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
    taskSince(founderId),
  ]);
  const working = (who: OfficeWho): Working | null => {
    const job = running.find((r) => r.kind === who);
    if (job) return { tool: job.tool, name: job.name };
    const call = calls.find((c) => c.kind === who);
    return call ? { tool: call.tool, name: null } : null;
  };
  return {
    working: { claude: working("claude"), muse: working("muse") },
    claude: !claude ? "missing" : connected ? "ready" : "off",
    jobs: jobs.reverse(),
  };
}

// --- Asking ---------------------------------------------------------------------
/** Puts a request on Claude's desk, and starts Claude in the founder's own account. */
export async function askClaude(request: string, founderId: string): Promise<string> {
  await endLostJobs();
  const claude = await officeClaude();
  if (!claude) throw new UserError("office.errors.missing");
  if (!(await taskSince(founderId))) throw new UserError("office.errors.off");
  const [busy] = await db
    .select({ id: officeJobs.id })
    .from(officeJobs)
    .where(and(eq(officeJobs.userId, founderId), eq(officeJobs.status, "working")));
  if (busy) throw new UserError("office.errors.busy");
  if (!(await rateLimit(`office:${founderId}`, OFFICE.perDay, 24 * 60 * 60)))
    throw new UserError("office.errors.tooMany");
  const [row] = await db
    .insert(officeJobs)
    .values({ assistantId: claude, userId: founderId, request })
    .onConflictDoNothing()
    .returning({ id: officeJobs.id });
  // Two tabs at the same moment: the database lets one through.
  if (!row) throw new UserError("office.errors.busy");
  try {
    const sessionUrl = await startTask(founderId);
    await db.update(officeJobs).set({ sessionUrl }).where(eq(officeJobs.id, row.id));
  } catch (e) {
    // It never left: the text goes back to the founder instead of staying as a failed request.
    await db.delete(officeJobs).where(eq(officeJobs.id, row.id));
    throw e;
  }
  return row.id;
}

// --- What Claude does with it (lib/office/tools.ts) -------------------------------
const mine = (me: Assistant) =>
  and(eq(officeJobs.userId, me.founderId), eq(officeJobs.status, "working"));

/** Hands over the request that waits for this founder's Claude, once. */
export async function takeRequest(me: Assistant): Promise<Record<string, unknown>> {
  await endLostJobs();
  const [job] = await db
    .update(officeJobs)
    .set({ assistantId: me.id, startedAt: sql`coalesce(${officeJobs.startedAt}, now())` })
    .where(
      and(
        mine(me),
        // An answer that got lost on its way may be asked for again for a minute.
        or(isNull(officeJobs.startedAt), gt(officeJobs.startedAt, since(MINUTE))),
      ),
    )
    .returning();
  if (!job) return { waiting: false, note: "Nothing is waiting for you. Stop here." };
  const [founder] = await db.select().from(users).where(eq(users.id, me.founderId));
  const earlier = await db
    .select()
    .from(officeJobs)
    .where(and(eq(officeJobs.userId, me.founderId), ne(officeJobs.id, job.id), kept()))
    .orderBy(desc(officeJobs.createdAt))
    .limit(OFFICE.remembered);
  const today = todayInAmsterdam();
  return {
    waiting: true,
    id: job.id,
    request: job.request,
    from: { founderId: founder.id, name: founder.name },
    today: `${WEEKDAYS[isoWeekday(today) - 1]} ${today}`,
    answerIn: LANGUAGE[founder.locale],
    note: `"Me" and "my" in the request mean this founder. When you are done, call answer_office_request with this id.`,
    // So that "add her phone too" makes sense.
    earlier: earlier.reverse().map((j) => ({
      request: j.request,
      answer: j.reply ?? "You stopped before finishing this.",
      saved: j.links,
    })),
  };
}

/** Puts Claude's answer in the founder's chat. One that comes late still counts. */
export async function answerRequest(id: string, reply: string, me: Assistant): Promise<void> {
  const [done] = await db
    .update(officeJobs)
    .set({ status: "done", reply, error: null, tool: null, finishedAt: new Date() })
    .where(
      and(
        eq(officeJobs.id, id),
        eq(officeJobs.userId, me.founderId),
        eq(officeJobs.assistantId, me.id),
        isNotNull(officeJobs.startedAt),
        or(eq(officeJobs.status, "working"), eq(officeJobs.error, INTERRUPTED)),
      ),
    )
    .returning({ id: officeJobs.id });
  if (!done) throw new UserError("office.errors.closed");
}

/**
 * Every tool call of an assistant. While Claude is on a request, the office
 * shows what it is doing and collects links to what it saves. A call from the
 * same founder's Claude in another chat at that moment counts along with it.
 */
export async function doTool(t: Tool, args: unknown, me: Assistant): Promise<ToolResult> {
  const [job] = await db
    .update(officeJobs)
    .set({ tool: t.name })
    .where(and(mine(me), eq(officeJobs.assistantId, me.id), isNotNull(officeJobs.startedAt)))
    .returning({ id: officeJobs.id });
  if (!job) await noteWork(me.id, t.name);
  const res = await callTool(t, args, me);
  if (job && t.write && res.ok && res.href) {
    const link = JSON.stringify([{ tool: t.name, href: res.href }]);
    await db
      .update(officeJobs)
      .set({ links: sql`${officeJobs.links} || ${link}::jsonb` })
      .where(eq(officeJobs.id, job.id));
  }
  return res;
}
