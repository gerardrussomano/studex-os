import { type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Empty state: serif headline (sentence, ends with a full stop), short body, one optional action. */
export function EmptyState({
  title,
  body,
  action,
  className,
}: {
  title: string;
  body?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("border-t border-line py-8", className)}>
      <p className="font-serif text-[1.45rem] leading-[1.2] tracking-[-0.01em] text-navy-ink">
        {title}
      </p>
      {body ? <p className="mt-2 max-w-[40em] text-[0.97rem] text-text">{body}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
