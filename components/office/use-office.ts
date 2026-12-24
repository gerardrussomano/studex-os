"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { OfficeView } from "@/lib/office/constants";

const BUSY = 2_000;
const IDLE = 20_000;
const busy = (jobs: OfficeView["jobs"]) => jobs.some((j) => j.status === "working");

/**
 * Keeps the office up to date: every 2 seconds while someone works, every 20
 * otherwise, never in a tab nobody is looking at. When a job of ours ends, the
 * page around it is refreshed, so what Claude saved shows up there too.
 */
export function useOffice(initial: OfficeView) {
  const [view, setView] = useState(initial);
  const router = useRouter();
  const look = useCallback(async () => {
    const res = await fetch("/api/office").catch(() => null);
    if (!res?.ok) return;
    const next = (await res.json()) as OfficeView;
    setView((now) => {
      if (busy(now.jobs) && !busy(next.jobs)) router.refresh();
      return next;
    });
  }, [router]);
  const active = Boolean(view.working.claude || view.working.muse || busy(view.jobs));
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === "visible") void look();
    };
    const id = setInterval(check, active ? BUSY : IDLE);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", check);
    };
  }, [active, look]);
  return { view, look };
}
