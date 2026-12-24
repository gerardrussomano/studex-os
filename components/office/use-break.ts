"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { type Break, breakFor, LINES, PARTY_LASTS } from "@/lib/office/breaks";
import type { OfficeWho } from "@/lib/office/constants";

const everyHalfSecond = (look: () => void) => {
  const id = setInterval(look, 500);
  return () => clearInterval(id);
};

/**
 * The break someone has now, if any. The server draws them sitting still.
 * `party` is the line of a party this founder started, or 0.
 */
export function useBreak(
  who: OfficeWho,
  v: { busy: boolean; together: boolean; party: number },
): Break | null {
  const now = () => {
    if (v.party) return `party ${v.party}`;
    const b = v.busy ? null : breakFor(who, new Date(), v.together);
    return b ? `${b.act} ${b.line ?? ""}` : "";
  };
  const [act, line] = useSyncExternalStore(everyHalfSecond, now, () => "").split(" ");
  return act ? { act: act as Break["act"], line: line ? Number(line) : null } : null;
}

/** The party button: starts one, or stops it. It ends by itself. */
export function useParty() {
  const [party, setParty] = useState(0);
  const last = useRef(0);
  useEffect(() => {
    if (!party) return;
    const id = setTimeout(() => setParty(0), PARTY_LASTS);
    return () => clearTimeout(id);
  }, [party]);
  const toggle = () => {
    // Something else to say every time.
    if (!party) last.current = 1 + (last.current % LINES.party);
    setParty(party ? 0 : last.current);
  };
  return { party, toggle };
}
