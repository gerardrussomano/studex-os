/** Muse has its own app: the ERP opens it, and Muse comes in through /api/mcp. */
export const MUSE_URL = "https://muse.ai/";

export const OFFICE = {
  /** Requests per founder and day. */
  perDay: 50,
  /** Longest request, in characters. */
  maxText: 4000,
  /** Times Claude may go back to its tools in one job. */
  maxSteps: 25,
  /** Longest job. The page's own limit (maxDuration) is a minute more. */
  maxMs: 240_000,
  /** Chats are erased after this many days. */
  keepDays: 30,
  /** Exchanges shown, and sent along so Claude knows what "it" is. */
  shown: 30,
  remembered: 8,
} as const;

export const OFFICE_WHO = ["claude", "muse"] as const;
export type OfficeWho = (typeof OFFICE_WHO)[number];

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
}
export interface OfficeView {
  working: Record<OfficeWho, Working | null>;
  /** missing = Claude isn't a member yet; off = the app has no way to reach it. */
  claude: "ready" | "missing" | "off";
  /** Neon passes on what is typed. */
  viaNeon: boolean;
  jobs: OfficeJob[];
}
