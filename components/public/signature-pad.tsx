"use client";

import { type PointerEvent, useId, useRef } from "react";
import { Button } from "@/components/ui/button";
import {
  SIGNATURE_HEIGHT,
  SIGNATURE_WIDTH,
  strokePath,
  type Strokes,
} from "@/lib/agreements/signature";
import { cn } from "@/lib/utils";

/** Draw with a finger, a pen or the mouse. It keeps points, not a picture. */
export function SignaturePad({
  strokes,
  onChange,
  label,
  help,
  clear,
  invalid,
}: {
  strokes: Strokes;
  onChange: (s: Strokes) => void;
  label: string;
  help: string;
  clear: string;
  invalid: boolean;
}) {
  const id = useId();
  const drawing = useRef<number | null>(null);
  /** The latest points: several moves can arrive before the next render. */
  const latest = useRef<Strokes>(strokes);
  const set = (next: Strokes) => {
    latest.current = next;
    onChange(next);
  };
  const at = (e: { clientX: number; clientY: number }, box: DOMRect): [number, number] => {
    const clamp = (n: number, max: number) => Math.round(Math.min(max, Math.max(0, n)) * 10) / 10;
    return [
      clamp(((e.clientX - box.left) / box.width) * SIGNATURE_WIDTH, SIGNATURE_WIDTH),
      clamp(((e.clientY - box.top) / box.height) * SIGNATURE_HEIGHT, SIGNATURE_HEIGHT),
    ];
  };
  const stop = (e: PointerEvent) => {
    if (drawing.current === e.pointerId) drawing.current = null;
  };
  return (
    <div className="max-w-[600px]">
      <div className="mb-2 flex items-end justify-between gap-4">
        <div>
          <p id={id} className="type-label text-navy-ink">
            {label}
          </p>
          <p id={`${id}-help`} className="type-caption text-muted">
            {help}
          </p>
        </div>
        <Button variant="quiet" size="sm" onClick={() => set([])} disabled={!strokes.length}>
          {clear}
        </Button>
      </div>
      <svg
        role="img"
        aria-labelledby={id}
        aria-describedby={`${id}-help`}
        data-testid="signature"
        viewBox={`0 0 ${SIGNATURE_WIDTH} ${SIGNATURE_HEIGHT}`}
        className={cn(
          "block w-full cursor-crosshair touch-none rounded-md border bg-white text-navy-ink select-none",
          invalid ? "border-status-error" : "border-line-strong",
        )}
        onPointerDown={(e) => {
          if (drawing.current !== null || (e.pointerType === "mouse" && e.button !== 0)) return;
          e.preventDefault();
          if (latest.current.length >= 80) return;
          drawing.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          set([...latest.current, [at(e, e.currentTarget.getBoundingClientRect())]]);
        }}
        onPointerMove={(e) => {
          if (drawing.current !== e.pointerId) return;
          const box = e.currentTarget.getBoundingClientRect();
          const moves = e.nativeEvent.getCoalescedEvents?.() ?? [];
          const points = (moves.length ? moves : [e.nativeEvent]).map((m) => at(m, box));
          const last = latest.current.at(-1)!;
          if (last.length + points.length <= 1500)
            set([...latest.current.slice(0, -1), [...last, ...points]]);
        }}
        onPointerUp={stop}
        onPointerCancel={stop}
      >
        <line
          x1={30}
          x2={SIGNATURE_WIDTH - 30}
          y1={SIGNATURE_HEIGHT - 45}
          y2={SIGNATURE_HEIGHT - 45}
          className="stroke-line"
          strokeWidth={2}
        />
        {strokes.length ? (
          <path
            d={strokePath(strokes)}
            fill="none"
            stroke="currentColor"
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}
      </svg>
    </div>
  );
}
