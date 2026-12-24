import type { Layer } from "@/lib/calendar/layers";
import { cn } from "@/lib/utils";

const STYLE: Record<Layer, string> = {
  tasks: "rounded-[2px] bg-layer-tasks",
  calls: "rotate-45 rounded-[1px] border-2 border-layer-calls",
  reminders: "rounded-full bg-layer-reminders",
  student: "rotate-45 rounded-[1px] bg-layer-student",
  finance: "rounded-full border-2 border-layer-finance",
  tax: "rounded-[1px] border-2 border-layer-tax",
};
/** Each layer has its own colour AND shape, so it never depends on colour alone. */
export function LayerMark({ layer, className }: { layer: Layer; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("inline-block size-2 shrink-0", STYLE[layer], className)}
    />
  );
}
