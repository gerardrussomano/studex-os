"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useId, useRef, useState, useTransition } from "react";
import { askClaudeAction } from "@/app/(app)/office-actions";
import { ArrowLink } from "@/components/brand/arrow-link";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Notice } from "@/components/ui/status";
import { CLAUDE_URL, OFFICE, type OfficeJob, type OfficeView } from "@/lib/office/constants";
import { cn } from "@/lib/utils";
import { useDoing } from "./office";

const EXAMPLES = ["1", "2", "3"] as const;

/** Beside the office: what this founder asked Claude, and what came of it. */
export function Chat({
  view,
  look,
  onClose,
}: {
  view: OfficeView;
  look: () => Promise<void>;
  onClose: () => void;
}) {
  const t = useTranslations();
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string>();
  /** Sent, but not yet in the list that comes from the server. */
  const [sending, setSending] = useState<string>();
  const [pending, begin] = useTransition();
  const panel = useRef<HTMLElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();

  const last = view.jobs.at(-1);
  const busy = pending || last?.status === "working";
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [last?.id, last?.status, sending]);
  useEffect(() => {
    panel.current?.scrollIntoView({ block: "nearest" });
    field.current?.focus({ preventScroll: true });
  }, []);

  const send = () => {
    const request = text.trim();
    if (!request || busy) return;
    setProblem(undefined);
    setSending(request);
    setText("");
    begin(async () => {
      const failed = (key?: string) => {
        setProblem(key && t.has(key as never) ? t(key as never) : t("common.unexpected"));
        setText(request);
      };
      try {
        const res = await askClaudeAction({ request });
        if (!res.ok) failed(res.formError ?? Object.values(res.fieldErrors ?? {})[0]);
      } catch {
        failed();
      }
      await look();
      setSending(undefined);
    });
  };

  return (
    <section
      ref={panel}
      aria-labelledby={`${id}-title`}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      className={cn(
        "flex min-h-0 scroll-mt-20 scroll-mb-36 flex-col rounded-lg border border-line bg-white",
        // On a phone it fits between the bar on top and the menu and + button below.
        view.claude === "ready" &&
          "h-[min(34rem,calc(100dvh-14rem))] min-h-96 xl:h-auto xl:min-h-0",
      )}
    >
      <header className="flex items-start justify-between gap-4 px-5 pt-4 pb-3">
        <h2 id={`${id}-title`} className="type-subtitle text-navy-ink">
          {t("office.chat.title")}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("common.close")}
          className="-m-2 rounded-md p-2 text-navy-ink hover:bg-paper"
        >
          <X className="size-5" />
        </button>
      </header>
      {view.claude === "ready" ? (
        <>
          <div
            ref={list}
            tabIndex={0}
            aria-live="polite"
            className="grid flex-1 content-start gap-5 overflow-y-auto border-y border-line px-5 py-4"
          >
            {view.jobs.length || sending ? null : (
              <>
                <p>{t("office.chat.intro")}</p>
                <ul className="grid justify-items-start gap-2">
                  {EXAMPLES.map((n) => (
                    <li key={n}>
                      <button
                        type="button"
                        onClick={() => {
                          setText(t(`office.chat.examples.${n}`));
                          field.current?.focus();
                        }}
                        className="rounded-md border border-line-strong px-3 py-1.5 text-left text-[0.95rem] text-navy-ink hover:bg-paper"
                      >
                        {t(`office.chat.examples.${n}`).replace(/ $/, " …")}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {view.jobs.map((job) => (
              <Exchange key={job.id} job={job} view={view} />
            ))}
            {sending && last?.request !== sending ? <Asked text={sending} /> : null}
          </div>
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              send();
            }}
            className="grid gap-2.5 px-5 py-4"
          >
            {problem ? <Notice tone="error">{problem}</Notice> : null}
            <label htmlFor={`${id}-text`} className="type-label text-navy-ink">
              {t("office.chat.label")}
            </label>
            <Textarea
              ref={field}
              id={`${id}-text`}
              value={text}
              maxLength={OFFICE.maxText}
              aria-describedby={`${id}-privacy`}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                e.preventDefault();
                send();
              }}
              className="min-h-20"
            />
            <div className="flex items-start justify-between gap-4">
              <p id={`${id}-privacy`} className="text-[0.85rem] leading-snug text-muted">
                {t(busy ? "office.chat.wait" : "office.chat.privacy")}
              </p>
              <Button type="submit" size="sm" disabled={busy || !text.trim()}>
                {t("office.chat.send")}
              </Button>
            </div>
          </form>
        </>
      ) : (
        <div className="border-t border-line px-5 py-4">
          <p className="font-semibold text-navy-ink">{t(`office.${view.claude}.title`)}</p>
          <p className="mt-1">{t(`office.${view.claude}.body`)}</p>
          <p className="mt-4 flex flex-wrap gap-x-6 gap-y-3">
            <ArrowLink href={`/settings/assistants${view.claude === "off" ? "#oficina" : ""}`}>
              {t(`office.${view.claude}.action`)}
            </ArrowLink>
            <ArrowLink href={CLAUDE_URL} target="_blank" rel="noopener noreferrer">
              {t("office.openClaude")}
              <span className="sr-only">{t("office.newTab")}</span>
            </ArrowLink>
          </p>
        </div>
      )}
    </section>
  );
}

function Asked({ text }: { text: string }) {
  const t = useTranslations("office.chat");
  return (
    <p className="max-w-[88%] justify-self-end rounded-md bg-sky-50 px-3.5 py-2.5 break-words whitespace-pre-wrap text-navy-ink">
      <span className="sr-only">{t("you")}: </span>
      {text}
    </p>
  );
}

function Exchange({ job, view }: { job: OfficeJob; view: OfficeView }) {
  const t = useTranslations();
  const doing = useDoing();
  return (
    <article className="grid gap-3">
      <Asked text={job.request} />
      {job.status === "working" ? (
        <p className="text-muted">{doing(view.working.claude ?? { tool: null, name: null })}…</p>
      ) : null}
      {job.reply ? <p className="break-words whitespace-pre-wrap">{job.reply}</p> : null}
      {job.error ? (
        <Notice tone="error">
          {t(t.has(job.error as never) ? (job.error as never) : "common.unexpected")}
        </Notice>
      ) : null}
      {job.links.length ? (
        <ul aria-label={t("office.chat.saved")} className="flex flex-wrap gap-x-5 gap-y-2">
          {job.links.map(({ tool, href }) => (
            <li key={`${tool}${href}`}>
              <Link
                href={href}
                className="font-semibold text-navy-ink underline decoration-line-strong underline-offset-4 hover:decoration-navy"
              >
                {t(`assistants.tools.${tool}` as never)}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {job.sessionUrl && job.status !== "done" ? (
        <a
          href={job.sessionUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="justify-self-start text-[0.95rem] font-semibold text-navy-ink underline decoration-line-strong underline-offset-4 hover:decoration-navy"
        >
          {t("office.chat.watch")}
          <span className="sr-only"> {t("office.newTab")}</span>
        </a>
      ) : null}
    </article>
  );
}
