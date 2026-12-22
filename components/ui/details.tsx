import type { ReactNode } from "react";

/** Label/value rows separated by hairlines. Empty values are left out. */
export function Details({ items }: { items: [string, ReactNode][] }) {
  const shown = items.filter(([, v]) => v !== null && v !== undefined && v !== "" && v !== false);
  return (
    <dl className="@container border-t border-line">
      {shown.map(([k, v]) => (
        <div
          key={k}
          className="grid gap-x-4 border-b border-line py-3 @md:grid-cols-[minmax(0,11rem)_1fr]"
        >
          <dt className="text-[0.92rem] text-muted">{k}</dt>
          <dd className="min-w-0 break-words text-navy-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
