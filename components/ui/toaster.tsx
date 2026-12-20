"use client";

import { Toaster as Sonner } from "sonner";

/** Toasts: white panel, line border, radius-lg, status text colour. Flat. */
export function Toaster() {
  return (
    <Sonner
      position="bottom-right"
      offset={24}
      mobileOffset={{ bottom: 96 }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "flex w-[min(380px,calc(100vw-32px))] items-start gap-3 rounded-lg border border-line bg-white px-4 py-3.5 font-sans text-[0.95rem] text-text",
          title: "font-semibold text-navy-ink",
          description: "text-muted",
          success: "[&_[data-title]]:text-status-ok",
          error: "[&_[data-title]]:text-status-error",
          warning: "[&_[data-title]]:text-status-warning",
          info: "[&_[data-title]]:text-status-info",
          icon: "mt-0.5",
        },
      }}
    />
  );
}
export { toast } from "sonner";
