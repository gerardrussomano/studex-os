"use client";

import { Dialog as D } from "radix-ui";
import { X } from "lucide-react";
import { type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Dialogs are white panels with a line border and radius-lg. No shadow (flat system). */
export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

export function DialogContent({
  title,
  description,
  closeLabel,
  children,
  className,
  ...props
}: ComponentProps<typeof D.Content> & {
  title: ReactNode;
  description?: ReactNode;
  closeLabel: string;
}) {
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-50 bg-navy-900/40" />
      <D.Content
        className={cn(
          "fixed top-1/2 left-1/2 z-50 max-h-[90dvh] w-[min(560px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border border-line bg-white p-6 sm:p-8",
          className,
        )}
        {...props}
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <D.Title className="type-title text-navy-ink">{title}</D.Title>
            {description ? (
              <D.Description className="mt-1.5 text-[0.95rem] text-muted">
                {description}
              </D.Description>
            ) : null}
          </div>
          <D.Close
            className="-m-2 rounded-md p-2 text-navy-ink hover:bg-paper"
            aria-label={closeLabel}
          >
            <X className="size-5" />
          </D.Close>
        </div>
        {children}
      </D.Content>
    </D.Portal>
  );
}

/** Bottom sheet for mobile menus ("Más"). */
export function SheetContent({
  title,
  closeLabel,
  children,
  className,
  ...props
}: ComponentProps<typeof D.Content> & { title: ReactNode; closeLabel: string }) {
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-50 bg-navy-900/40" />
      <D.Content
        className={cn(
          "safe-bottom fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] overflow-y-auto rounded-t-lg border-t border-line-dark bg-navy-900 px-4 pt-4 pb-6 text-on-dark",
          className,
        )}
        {...props}
      >
        <div className="mb-3 flex items-center justify-between">
          <D.Title className="type-eyebrow text-on-dark-muted">{title}</D.Title>
          <D.Close
            className="-m-2 rounded-md p-2 text-white focus-visible:outline-sky"
            aria-label={closeLabel}
          >
            <X className="size-5" />
          </D.Close>
        </div>
        {children}
      </D.Content>
    </D.Portal>
  );
}
