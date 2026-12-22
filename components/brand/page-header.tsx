import { type ReactNode } from "react";
import { Eyebrow } from "./eyebrow";

/** Page header: eyebrow, serif title (`title` style), optional lead and one primary action. */
export function PageHeader({
  eyebrow,
  title,
  lead,
  actions,
}: {
  eyebrow?: ReactNode;
  title: string;
  lead?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      <div className="min-w-0">
        {eyebrow ? <Eyebrow className="mb-2">{eyebrow}</Eyebrow> : null}
        <h1 className="type-title text-navy-ink">{title}</h1>
        {lead ? <p className="mt-2 max-w-[40em] text-text">{lead}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-3">{actions}</div> : null}
    </header>
  );
}
