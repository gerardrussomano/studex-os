"use client";

import { useTranslations } from "next-intl";
import { Camera, Plus, SquareCheckBig, Timer } from "lucide-react";
import { useEffect, useState } from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";

/** Opens quick add from anywhere (e.g. the sidebar button). */
export const QUICK_ADD_EVENT = "studex:quick-add";
export function openQuickAdd() {
  window.dispatchEvent(new Event(QUICK_ADD_EVENT));
}

/**
 * Quick-add: keyboard `N` on desktop (unless switched off in Perfil), floating button (shadow-float, the only
 * floating element) on phones. Phase 1 wires the entry points; each action
 * lands with its module (tasks → 2, hours → 3, receipts → 4).
 */
export function QuickAdd({ shortcutEnabled }: { shortcutEnabled: boolean }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const open = () => setOpen(true);
    window.addEventListener(QUICK_ADD_EVENT, open);
    return () => window.removeEventListener(QUICK_ADD_EVENT, open);
  }, []);

  useEffect(() => {
    if (!shortcutEnabled) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "n" && e.key !== "N") return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)))
        return;
      e.preventDefault();
      setOpen(true);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shortcutEnabled]);

  const items = [
    { icon: SquareCheckBig, label: t("quickAdd.task"), phase: 2 },
    { icon: Timer, label: t("quickAdd.hours"), phase: 3 },
    { icon: Camera, label: t("quickAdd.receipt"), phase: 4 },
  ];

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("nav.quickAdd")}
        aria-keyshortcuts={shortcutEnabled ? "N" : undefined}
        className="fixed right-4 bottom-[calc(80px+env(safe-area-inset-bottom))] z-40 grid size-14 place-items-center rounded-full bg-navy text-white shadow-float transition-colors duration-200 ease-brand hover:bg-navy-900 lg:hidden"
      >
        <Plus className="size-6" aria-hidden="true" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          title={t("quickAdd.title")}
          description={shortcutEnabled ? t("quickAdd.hint") : undefined}
          closeLabel={t("common.close")}
        >
          <ul className="border-t border-line">
            {items.map(({ icon: Icon, label, phase }) => (
              <li key={label} className="flex items-center gap-4 border-b border-line py-4">
                <Icon className="size-5 text-sky-ink" aria-hidden="true" />
                <span className="flex-1 font-medium text-navy-ink">{label}</span>
                <span className="text-sm text-muted">{t("common.comingInPhase", { phase })}</span>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}
