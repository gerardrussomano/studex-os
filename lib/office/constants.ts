/** Muse has its own app: the ERP opens it, and Muse comes in through /api/mcp. */
export const MUSE_URL = "https://muse.ai/";

export const OFFICE = {
  /** Requests per founder and day. */
  perDay: 50,
  /** Longest request, in characters. */
  maxText: 4000,
  /** Longest answer, in characters. */
  maxReply: 5000,
  /** Claude has this long to pick a request up, and then this long to answer it. */
  startMs: 5 * 60_000,
  workMs: 20 * 60_000,
  /** Chats are erased after this many days. */
  keepDays: 30,
  /** Exchanges shown, and sent along so Claude knows what "it" is. */
  shown: 30,
  remembered: 8,
} as const;

export const OFFICE_WHO = ["claude", "muse"] as const;
export type OfficeWho = (typeof OFFICE_WHO)[number];

/** Where a founder opens Claude itself, and where its scheduled tasks are. */
export const CLAUDE_URL = "https://claude.ai/new";
export const CLAUDE_PRIVACY_URL = "https://claude.ai/settings/data-privacy-controls";
export const CLAUDE_TASKS_URL = "https://claude.ai/code/routines";

/** What someone is doing. Without a tool: it has just been asked, by `name`. */
export interface Working {
  tool: string | null;
  name: string | null;
}
export interface OfficeJob {
  id: string;
  request: string;
  reply: string | null;
  status: "working" | "done" | "failed";
  links: { tool: string; href: string }[];
  error: string | null;
  /** Where to watch it, in the founder's Claude account. */
  sessionUrl: string | null;
}
export interface OfficeView {
  working: Record<OfficeWho, Working | null>;
  /** missing = Claude has no access to the ERP yet; off = this founder hasn't connected their account. */
  claude: "ready" | "missing" | "off";
  jobs: OfficeJob[];
}
