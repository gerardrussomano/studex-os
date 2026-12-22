import { type ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * Lines, not boxes: open rows separated by `line` hairlines. No zebra stripes,
 * no card-per-row. Header cells use the eyebrow style in muted (UPPERCASE via CSS).
 * Numeric columns get `num` (tabular lining numerals) and align right.
 */
export function Table({ className, ...props }: ComponentProps<"table">) {
  return (
    <div className="relative -mx-1 overflow-x-auto px-1">
      <table className={cn("w-full border-collapse text-[0.97rem]", className)} {...props} />
    </div>
  );
}
export function THead(props: ComponentProps<"thead">) {
  return <thead {...props} />;
}
export function TBody(props: ComponentProps<"tbody">) {
  return <tbody {...props} />;
}
export function Tr({ className, ...props }: ComponentProps<"tr">) {
  return <tr className={cn("border-b border-line", className)} {...props} />;
}
export function Th({ className, numeric, ...props }: ComponentProps<"th"> & { numeric?: boolean }) {
  return (
    <th
      scope="col"
      className={cn(
        "border-b border-line-strong py-3 pr-4 text-left align-bottom type-eyebrow text-muted last:pr-0",
        numeric && "text-right",
        className,
      )}
      {...props}
    />
  );
}
export function Td({ className, numeric, ...props }: ComponentProps<"td"> & { numeric?: boolean }) {
  return (
    <td
      className={cn(
        "py-3.5 pr-4 align-top text-text last:pr-0",
        numeric && "num text-right whitespace-nowrap",
        className,
      )}
      {...props}
    />
  );
}
