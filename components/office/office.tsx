"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useRef, useState } from "react";
import { ArrowIcon } from "@/components/brand/arrow-icon";
import {
  MUSE_URL,
  OFFICE_WHO,
  type OfficeView,
  type OfficeWho,
  type Working,
} from "@/lib/office/constants";
import { cn } from "@/lib/utils";
import { Chat } from "./chat";
import { useBreak } from "./use-break";
import { useOffice } from "./use-office";

/** "Estoy trabajando en una tarea nueva" */
export function useDoing() {
  const t = useTranslations("office");
  return ({ tool, name }: Working) => {
    const key = `doing.${tool}` as never;
    return t("working", {
      what: tool && t.has(key) ? t(key) : name ? t("doing.job", { name }) : t("doing.any"),
    });
  };
}

const NAME: Record<OfficeWho, string> = { claude: "Claude", muse: "Muse" };
const action =
  "text-[0.95rem] font-semibold text-navy-ink underline-offset-4 after:absolute after:inset-0 group-hover/room:underline";

/**
 * The Studex office in The Hague: Claude and Muse at their desks, typing while
 * they work. Click Claude to ask for something; Muse opens in its own app.
 */
export function Office({
  initial,
  rooms,
  className,
}: {
  initial: OfficeView;
  /** The drawings, made on the server. */
  rooms: Record<OfficeWho, ReactNode>;
  className?: string;
}) {
  const t = useTranslations("office");
  const { view, look } = useOffice(initial);
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <section
      aria-label={t("title")}
      className={cn(
        "grid gap-5",
        open && "xl:h-[34rem] xl:grid-cols-[minmax(0,1fr)_24rem]",
        className,
      )}
    >
      <div className="flex min-h-0 overflow-hidden rounded-lg border border-line bg-white">
        {OFFICE_WHO.map((who) => (
          <Desk
            key={who}
            who={who}
            working={view.working[who]}
            // With the chat open they pay attention.
            attentive={open}
            together={!view.working.claude && !view.working.muse}
            room={rooms[who]}
          >
            {who === "claude" ? (
              <button
                ref={opener}
                type="button"
                aria-expanded={open}
                onClick={() => setOpen((now) => !now)}
                className={action}
              >
                {t("ask")}
              </button>
            ) : (
              <a href={MUSE_URL} target="_blank" rel="noopener noreferrer" className={action}>
                {t("openMuse")} <ArrowIcon className="ml-0.5" />
                <span className="sr-only">{t("newTab")}</span>
              </a>
            )}
          </Desk>
        ))}
      </div>
      {open ? (
        <Chat
          view={view}
          look={look}
          onClose={() => {
            setOpen(false);
            opener.current?.focus();
          }}
        />
      ) : null}
    </section>
  );
}

function Desk({
  who,
  working,
  attentive,
  together,
  room,
  children,
}: {
  who: OfficeWho;
  working: Working | null;
  attentive: boolean;
  together: boolean;
  room: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations("office.breaks");
  const doing = useDoing();
  const pause = useBreak(who, attentive || Boolean(working), together);
  return (
    <div
      data-working={Boolean(working)}
      data-act={pause?.act}
      className="group/room relative flex min-w-0 flex-1 flex-col border-line not-first:border-l"
    >
      <div
        className={cn(
          "relative aspect-[5/6] sm:aspect-[4/3]",
          attentive && "xl:aspect-auto xl:min-h-0 xl:flex-1",
        )}
      >
        {room}
        <div role="status" className={bubblePlace}>
          {working ? <Bubble>{doing(working)}</Bubble> : null}
        </div>
        {/* Small talk: for the eyes only, a screen reader isn't interrupted for it. */}
        {pause?.line ? (
          <div
            aria-hidden="true"
            // Above the party hat
            className={cn(bubblePlace, pause.act === "party" && "bottom-[66%] sm:bottom-[66%]")}
          >
            <Bubble>{t(`${who}.${pause.act}.${pause.line}` as never)}</Bubble>
          </div>
        ) : null}
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 px-3 py-2.5 sm:px-5 sm:py-3">
        <h2 className="text-[1.05rem] font-semibold text-navy-ink">{NAME[who]}</h2>
        {children}
      </div>
    </div>
  );
}

const bubblePlace = "absolute inset-x-3 bottom-[56%] flex justify-center sm:bottom-[57%]";
const Bubble = ({ children }: { children: ReactNode }) => (
  <p className="office-bubble relative max-w-full px-2.5 py-1.5 text-center text-[0.8rem] leading-snug font-medium text-navy-ink sm:max-w-[20rem] sm:px-3.5 sm:py-2 sm:text-[0.95rem]">
    {children}
  </p>
);
