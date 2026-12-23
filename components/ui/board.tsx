"use client";

import { type ReactNode, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Kanban columns. Cards can be dragged with a mouse; every card must also
 * carry its own select (touch and keyboard), passed inside `render`.
 */
export function Board<T extends { id: string }>({
  columns,
  items,
  columnOf,
  onMove,
  render,
  emptyLabel,
}: {
  columns: { id: string; label: string }[];
  items: T[];
  columnOf: (item: T) => string;
  onMove: (id: string, column: string) => void;
  render: (item: T) => ReactNode;
  emptyLabel: string;
}) {
  const [over, setOver] = useState<string | null>(null);
  return (
    <div className="relative -mx-4 overflow-x-auto px-4 pb-4 sm:mx-0 sm:px-0">
      <div className="flex min-w-max gap-5">
        {columns.map((c) => {
          const cards = items.filter((i) => columnOf(i) === c.id);
          return (
            <section
              key={c.id}
              aria-label={c.label}
              className={cn(
                "w-64 shrink-0 rounded-lg transition-colors",
                over === c.id && "bg-sky-50",
              )}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(c.id);
              }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const id = e.dataTransfer.getData("text/plain");
                const item = items.find((i) => i.id === id);
                if (item && columnOf(item) !== c.id) onMove(id, c.id);
              }}
            >
              <h2 className="flex min-h-14 items-end justify-between gap-2 border-b border-line-strong pb-2.5 text-[0.95rem] font-semibold text-navy-ink">
                {c.label}
                <span className="num font-normal text-text">{cards.length}</span>
              </h2>
              <ul className="grid min-h-24 content-start gap-3 py-3">
                {cards.map((i) => (
                  <li
                    key={i.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData("text/plain", i.id)}
                    className="cursor-grab rounded-lg border border-line bg-white p-4 active:cursor-grabbing"
                  >
                    {render(i)}
                  </li>
                ))}
                {cards.length ? null : <li className="text-sm text-text">{emptyLabel}</li>}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
