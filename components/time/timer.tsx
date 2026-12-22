"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useOptimistic,
  useSyncExternalStore,
  useTransition,
} from "react";
import { Play, Square } from "lucide-react";
import { startTimerAction, stopTimerAction } from "@/app/(app)/time/actions";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toaster";
import type { FormResult } from "@/lib/action";
import { cn } from "@/lib/utils";

export interface TimerView {
  startedAt: number;
  label: string;
}
interface TimerApi {
  timer: TimerView | null;
  pending: boolean;
  start: (input: Record<string, unknown>, label: string) => void;
  stop: () => void;
}
const TimerContext = createContext<TimerApi | null>(null);
export const useTimer = () => useContext(TimerContext)!;

/**
 * The running timer lives on the server, one per person, so every device shows
 * the same one. Start and stop show at once and are undone if saving fails.
 */
export function TimerProvider({
  timer: saved,
  children,
}: {
  timer: TimerView | null;
  children: ReactNode;
}) {
  const t = useTranslations();
  const [timer, setTimer] = useOptimistic(saved);
  const [pending, begin] = useTransition();
  const router = useRouter();
  const pathname = usePathname();
  const startedAt = saved?.startedAt ?? null;
  // Started or stopped on another device: check on every page, on return and once a minute.
  useEffect(() => {
    let live = true;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      const res = await fetch("/api/timer").catch(() => null);
      if (!live || !res?.ok) return;
      const now = (await res.json()) as { startedAt: number | null };
      if (live && now.startedAt !== startedAt) router.refresh();
    };
    void check();
    const id = setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      live = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", check);
    };
  }, [pathname, startedAt, router]);
  const run = (next: TimerView | null, call: () => Promise<FormResult>, done: string) =>
    begin(async () => {
      setTimer(next);
      try {
        const res = await call();
        if (res.ok) toast.success(t(done));
        else {
          const key = res.formError ?? Object.values(res.fieldErrors ?? {})[0];
          toast.error(key && t.has(key) ? t(key) : t("common.unexpected"));
          router.refresh();
        }
      } catch {
        toast.error(t("common.unexpected"));
      }
    });
  return (
    <TimerContext
      value={{
        timer,
        pending,
        start: (input, label) =>
          run({ startedAt: Date.now(), label }, () => startTimerAction(input), "time.started"),
        stop: () =>
          run(null, () => stopTimerAction({ startedAt: timer?.startedAt }), "time.stopped"),
      }}
    >
      {children}
    </TimerContext>
  );
}

const everySecond = (tick: () => void) => {
  const id = setInterval(tick, 1000);
  return () => clearInterval(id);
};
/** "1:05:09", counted on the client from the start time. */
export function Elapsed({ since, className }: { since: number; className?: string }) {
  const now = useSyncExternalStore(
    everySecond,
    () => Math.floor(Date.now() / 1000),
    () => null,
  );
  const s = now === null ? 0 : Math.max(0, now - Math.floor(since / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  return (
    <span className={cn("num", className)}>
      {Math.floor(s / 3600)}:{two(Math.floor(s / 60) % 60)}:{two(s % 60)}
    </span>
  );
}

/** On every page while the timer runs. */
export function TimerBar() {
  const t = useTranslations("time");
  const { timer, pending, stop } = useTimer();
  if (!timer) return null;
  return (
    <div
      role="region"
      aria-label={t("running")}
      className="sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-sky-50 px-4 py-2 sm:px-6 lg:px-10"
    >
      <span aria-hidden="true" className="size-[7px] shrink-0 rounded-full bg-status-ok" />
      <Elapsed since={timer.startedAt} className="font-semibold text-navy-ink" />
      <Link
        href="/time"
        className="min-w-0 flex-1 truncate text-[0.95rem] text-text underline-offset-4 hover:underline"
      >
        {timer.label}
      </Link>
      <Button variant="ghost" size="sm" disabled={pending} onClick={stop}>
        <Square className="size-4" aria-hidden="true" /> {t("stop")}
      </Button>
    </div>
  );
}

/** "Iniciar temporizador" on a task or project. */
export function StartTimerButton({
  input,
  label,
}: {
  input: Record<string, unknown>;
  label: string;
}) {
  const t = useTranslations("time");
  const { pending, start } = useTimer();
  return (
    <Button variant="ghost" size="sm" disabled={pending} onClick={() => start(input, label)}>
      <Play className="size-4" aria-hidden="true" /> {t("start")}
    </Button>
  );
}
