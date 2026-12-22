"use client";

import { Tabs as T } from "radix-ui";
import { type ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const Tabs = T.Root;
export function TabsList({ className, ...props }: ComponentProps<typeof T.List>) {
  return (
    <T.List
      className={cn("relative flex gap-6 overflow-x-auto border-b border-line", className)}
      {...props}
    />
  );
}
export function TabsTrigger({ className, ...props }: ComponentProps<typeof T.Trigger>) {
  return (
    <T.Trigger
      className={cn(
        "-mb-px border-b-2 border-transparent py-3 text-[0.95rem] font-medium whitespace-nowrap text-text transition-colors duration-200 ease-brand hover:text-navy-ink data-[state=active]:border-navy data-[state=active]:text-navy-ink",
        className,
      )}
      {...props}
    />
  );
}
export const TabsContent = T.Content;
