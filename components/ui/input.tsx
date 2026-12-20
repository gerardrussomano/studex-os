import { type ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Inputs: radius 6px, line-strong border, white ground; focus = sky-ink border + shadow-focus. */
export const fieldBase =
  "field-focus w-full rounded-md border border-line-strong bg-white px-3.5 py-3 text-base leading-[1.4] text-navy-ink transition-[border-color,box-shadow] duration-200 ease-brand placeholder:text-placeholder disabled:bg-paper disabled:text-muted aria-invalid:border-status-error";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(fieldBase, className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(fieldBase, "min-h-28 resize-y", className)} {...props} />;
}

/** Native select (best on phones), restyled with the brand chevron. */
export function Select({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        fieldBase,
        "appearance-none bg-[linear-gradient(45deg,transparent_50%,var(--navy-ink)_50%),linear-gradient(135deg,var(--navy-ink)_50%,transparent_50%)] bg-[length:5px_5px,5px_5px] bg-[position:calc(100%-20px)_52%,calc(100%-15px)_52%] bg-no-repeat pr-10",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function Checkbox({ className, ...props }: Omit<ComponentProps<"input">, "type">) {
  return (
    <input
      type="checkbox"
      className={cn("size-[18px] shrink-0 accent-navy", className)}
      {...props}
    />
  );
}
