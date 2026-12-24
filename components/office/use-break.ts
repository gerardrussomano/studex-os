"use client";

import { useSyncExternalStore } from "react";
import { type Break, breakFor } from "@/lib/office/breaks";
import type { OfficeWho } from "@/lib/office/constants";

const everyHalfSecond = (look: () => void) => {
  const id = setInterval(look, 500);
  return () => clearInterval(id);
};

/** The break someone has now, if any. The server draws them sitting still. */
export function useBreak(who: OfficeWho, busy: boolean, together: boolean): Break | null {
  const now = () => {
    const b = busy ? null : breakFor(who, new Date(), together);
    return b ? `${b.act} ${b.line ?? ""}` : "";
  };
  const [act, line] = useSyncExternalStore(everyHalfSecond, now, () => "").split(" ");
  return act ? { act: act as Break["act"], line: line ? Number(line) : null } : null;
}
