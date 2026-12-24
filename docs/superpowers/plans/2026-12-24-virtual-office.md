# Virtual office implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A page where the founders see Claude and Muse at work and give Claude jobs.

**Architecture:** One row per request in `office_jobs`. A server action adds it and runs the job in `after()`; the job drives the assistants' tools through the SDK's tool runner and writes its progress to the row. The page polls `/api/office`, which also reports what assistants do through `/api/mcp`.

**Tech stack:** Next.js 16, Drizzle, `@anthropic-ai/sdk` 1.25, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-virtual-office-design.md`

## Global constraints

- No raw colours outside `brand/*/tokens.json`; no emoji; es, ca and en have the same keys; never "Holanda".
- Code inside a transaction never uses another connection (DECISIONS 61).
- Nothing typed in a chat goes to the logs.
- Bubble: "Estoy trabajando en {what}".

## Review focus

- A job cut off by the server: it must stop showing as working, and keep the links it had saved. (Task 2)
- Double click on Send, or two tabs: one job, not two. (Task 2)
- Claude's connection refused or out of credit: a sentence saying so, not a spinner. (Task 2)
- Assistant removed or set to "only looks": the office obeys at the next request. (Task 2)
- A founder must never read the other's chat. (Task 2)

### Task 1: One door for tool calls, and who is working

**Files:** `lib/assistants/{tools,service,instructions}.ts`, `app/api/mcp/route.ts`, `db/schema/assistants.ts`, migration 0013, `tests/db/office.test.ts`

**Produces:** `callTool(t, args, me): Promise<ToolResult>` (rate limit, run, catch; `ToolResult` gains `href?`); `noteWork(assistantId, tool): Promise<void>` sets `assistants.working_tool/working_at`; `RULES` (shared instructions); table `office_jobs`.

- [ ] Test: `noteWork` stores tool and time; `callTool` returns `href` of what it saved and refuses writes when `canWrite` is false.
- [ ] Implement, generate the migration, use both in the MCP route. Existing assistant tests stay green.
- [ ] Commit.

### Task 2: Claude does a job

**Files:** `lib/assistants/claude.ts`, `lib/office/{constants,service}.ts`, `lib/env.ts`, `.env.example`, `tests/db/office.test.ts`, `tests/helpers/fake-claude.ts`

**Produces:** `claudeConnection(): ClaudeConnection | null` with `{ client, model, extra, viaNeon }`; `askClaude(text, founderId): Promise<string>` (job id); `runJob(id, founder, locale): Promise<void>`; `officeView(founderId): Promise<OfficeView>`; `eraseOldChats()`.

- [ ] Tests against a stand-in HTTP server that speaks the Messages API: a job that calls `create_task` ends `done` with one link; the bubble's tool is set while it runs; busy, daily limit, cut-off job, 401, 403, 429, refusal and step limit each give their message; the other founder sees the bubble but not the text; earlier exchanges are sent along.
- [ ] Implement; commit.

### Task 3: Privacy

**Files:** `lib/cron/daily.ts`, `lib/privacy/anonymise.ts`, `app/legal/subprocessors/page.tsx`, messages, tests

- [ ] Tests: chats older than 30 days go; anonymising someone erases chats that name them or link to them.
- [ ] Implement; the sub-processors page lists Claude while the office is connected, and Neon's line mentions it when it is in between. Commit.

### Task 4: The scene

**Files:** `lib/office/pixels.ts`, `components/office/{art,room}.tsx`, tokens, `app/globals.css`, `tests/unit/pixels.test.ts`

**Produces:** `new Pixels(w, h)` with `rect`, `roof`, `sprite`, `paths()`; `<Room who="claude" | "muse" working>`.

- [ ] Test: overlapping rects give one path per colour covering each pixel once.
- [ ] Draw; check screenshots; commit.

### Task 5: The page

**Files:** `app/(app)/{page.tsx,office-actions.ts}` (the founder moved the office to the home page), `app/api/office/route.ts`, `components/office/{office,chat}.tsx`, `components/office/use-office.ts`, messages, `scripts/e2e.ts`, `tests/e2e/office.spec.ts`

- [ ] Browser tests, desktop and phone: ask Claude, see the bubble, get the answer and the link; Muse's link goes to muse.ai in a new tab; work through `/api/mcp` shows Muse's bubble.
- [ ] Implement; commit.

### Task 6: Docs and full check

- [ ] README, `docs/DECISIONS.md`, `docs/ER.md`; `pnpm check`, build, whole browser suite, screenshots.
