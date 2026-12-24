import { amsterdamParts, isoWeekday } from "@/lib/dates";
import type { OfficeWho } from "./constants";

/** What Claude and Muse do between jobs. */
export const ACTS = ["joke", "sing", "dance", "lunch", "party"] as const;
export type Act = (typeof ACTS)[number];
/** Things to say for each (messages, office.breaks). Dancing says enough. */
export const LINES: Record<Act, number> = { joke: 8, sing: 2, dance: 0, lunch: 2, party: 2 };

export interface Break {
  act: Act;
  /** Which line, from 1. */
  line: number | null;
}

/** Claude has the first half of a turn, Muse the second, each with time to sit still. */
const TURN = 40_000;
const LASTS = 14_000;
export const PARTY_LASTS = 24_000;
const ROUND = ["joke", "dance", "joke", "sing"] as const;

/**
 * Whether someone who isn't working has a break now, and what they do with it.
 * It follows the clock, so everyone who looks sees the same. A party takes two.
 */
export function breakFor(who: OfficeWho, now: Date, together: boolean): Break | null {
  const turn = Math.floor(now.getTime() / TURN);
  const into = now.getTime() % TURN;
  const { date, hour } = amsterdamParts(now);
  const weekend = isoWeekday(date) === 5 && hour >= 17;
  if (together && turn % (weekend ? 3 : 12) === 2)
    return into < PARTY_LASTS ? { act: "party", line: 1 + (Math.floor(turn / 12) % 2) } : null;

  const start = who === "claude" ? 0 : TURN / 2;
  if (into < start || into >= start + LASTS) return null;
  if (hour >= 12 && hour < 15 && turn % 3 === 0)
    return { act: "lunch", line: 1 + (Math.floor(turn / 3) % LINES.lunch) };
  const act = ROUND[(turn + (who === "muse" ? 1 : 0)) % ROUND.length];
  if (act === "dance") return { act, line: null };
  // A joke comes up every other turn, a song every fourth.
  const nth = Math.floor(turn / (act === "joke" ? 2 : 4));
  return { act, line: 1 + (nth % LINES[act]) };
}
