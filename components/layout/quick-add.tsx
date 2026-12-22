"use client";

import { useTranslations } from "next-intl";
import { Clock, FileText, Plus, Receipt, SquareCheckBig } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { quickTaskAction } from "@/app/(app)/tasks/actions";
import { saveEntryAction } from "@/app/(app)/time/actions";
import { EntityForm, type Option } from "@/components/forms/entity-form";
import { ACTIVITIES } from "@/lib/time/constants";
import { todayInAmsterdam } from "@/lib/format";
import { Dialog, DialogContent } from "@/components/ui/dialog";

type View = "menu" | "task" | "hours";
const items = [
  { key: "task", icon: SquareCheckBig },
  { key: "hours", icon: Clock },
] as const;

/** These have a page of their own. */
const pages = [
  { key: "receipt", href: "/book/expenses/new", icon: Receipt },
  { key: "invoice", href: "/invoices/new", icon: FileText },
] as const;

/** Opens quick add from anywhere (e.g. the sidebar button). */
export const QUICK_ADD_EVENT = "studex:quick-add";
export function openQuickAdd() {
  window.dispatchEvent(new Event(QUICK_ADD_EVENT));
}

/**
 * Quick-add: keyboard `N` on desktop (unless switched off in Perfil), floating button (shadow-float, the only
 * floating element) on phones.
 */
export function QuickAdd({
  shortcutEnabled,
  userId,
  team,
  projects,
}: {
  shortcutEnabled: boolean;
  userId: string;
  team: Option[];
  projects: Option[];
}) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("menu");
  const router = useRouter();
  const close = () => {
    setOpen(false);
    setView("menu");
  };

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
      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setView("menu");
        }}
      >
        <DialogContent
          title={view === "menu" ? t("quickAdd.title") : t(`quickAdd.${view}`)}
          {...(shortcutEnabled && view === "menu"
            ? { description: t("quickAdd.hint") }
            : { "aria-describedby": undefined })}
          closeLabel={t("common.close")}
        >
          {view === "menu" ? (
            <ul className="border-t border-line">
              {items.map(({ key, icon: Icon }) => (
                <li key={key} className="border-b border-line">
                  <button
                    type="button"
                    onClick={() => setView(key)}
                    className="flex w-full items-center gap-4 py-4 text-left font-medium text-navy-ink hover:underline"
                  >
                    <Icon className="size-5 text-sky-ink" aria-hidden="true" />
                    {t(`quickAdd.${key}`)}
                  </button>
                </li>
              ))}
              {pages.map(({ key, href, icon: Icon }) => (
                <li key={key} className="border-b border-line">
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      router.push(href);
                    }}
                    className="flex w-full items-center gap-4 py-4 text-left font-medium text-navy-ink hover:underline"
                  >
                    <Icon className="size-5 text-sky-ink" aria-hidden="true" />
                    {t(`quickAdd.${key}`)}
                  </button>
                </li>
              ))}
            </ul>
          ) : view === "task" ? (
            <EntityForm
              variant="plain"
              action={quickTaskAction}
              onDone={close}
              submitLabel={t("quickAdd.task")}
              defaults={{ title: "", assigneeId: userId, dueDate: "", projectId: "" }}
              sections={[
                {
                  fields: [
                    { name: "title", label: t("tasks.fields.title"), wide: true },
                    {
                      name: "assigneeId",
                      label: t("tasks.fields.assignee"),
                      type: "select",
                      options: team,
                    },
                    {
                      name: "dueDate",
                      label: t("tasks.fields.dueDate"),
                      type: "date",
                      optional: true,
                    },
                    {
                      name: "projectId",
                      label: t("tasks.fields.project"),
                      type: "select",
                      optional: true,
                      emptyOption: t("common.none"),
                      options: projects,
                    },
                  ],
                },
              ]}
            />
          ) : (
            <EntityForm
              variant="plain"
              action={saveEntryAction}
              onDone={close}
              submitLabel={t("quickAdd.hours")}
              hidden={{ userId }}
              defaults={{
                duration: "",
                date: todayInAmsterdam(),
                projectId: "",
                activity: "client_work",
                notes: "",
              }}
              sections={[
                {
                  fields: [
                    {
                      name: "duration",
                      label: t("time.fields.duration"),
                      placeholder: "1:30",
                    },
                    { name: "date", label: t("common.date"), type: "date" },
                    {
                      name: "projectId",
                      label: t("time.fields.project"),
                      type: "select",
                      emptyOption: t("common.none"),
                      options: projects,
                    },
                    {
                      name: "activity",
                      label: t("time.fields.activity"),
                      type: "select",
                      options: ACTIVITIES.map((a) => ({
                        value: a,
                        label: t(`time.activities.${a}`),
                      })),
                    },
                    {
                      name: "notes",
                      label: t("time.fields.notes"),
                      optional: true,
                      wide: true,
                    },
                  ],
                },
              ]}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
