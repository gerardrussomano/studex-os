"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Notice } from "@/components/ui/status";
import { customerEmailHtml, type EmailLook } from "@/lib/email/customer-html";
import { openGaps } from "@/lib/email/gaps";
import { fillTemplate } from "@/lib/i18n/doc-format";

/** The email as the customer will get it, made with the same code that sends it. */
export function EmailPreview({
  look,
  values,
  to,
  cc,
  subject,
  body,
}: {
  look: EmailLook;
  /** What the app fills in between braces. */
  values?: Record<string, string>;
  to?: string;
  cc?: string | null;
  subject?: string;
  body?: string;
}) {
  const t = useTranslations("send.preview");
  const text = {
    subject: fillTemplate(subject ?? "", values),
    body: fillTemplate(body ?? "", values),
  };
  const gaps = openGaps(text.subject, text.body);
  const html = customerEmailHtml({ ...look, ...text });
  // While somebody types, the frame follows at every pause instead of at every key.
  const [shown, setShown] = useState(html);
  const [height, setHeight] = useState(420);
  const frame = useRef<HTMLIFrameElement>(null);
  const measure = () => {
    const page = frame.current?.contentDocument;
    if (page?.body?.childElementCount) setHeight(page.documentElement.scrollHeight);
  };
  // The first one may have loaded before the page's scripts did.
  useEffect(measure, []);
  useEffect(() => {
    const timer = setTimeout(() => setShown(html), 250);
    return () => clearTimeout(timer);
  }, [html]);
  return (
    <section aria-label={t("title")} className="grid gap-3">
      <div>
        <h3 className="type-label text-navy-ink">{t("title")}</h3>
        <p className="text-[0.95rem] break-words text-muted">
          {[to || t("noAddress"), cc].filter(Boolean).join(", ")}
        </p>
      </div>
      {gaps.length ? <Notice tone="warning">{t("gaps", { gaps: gaps.join(", ") })}</Notice> : null}
      <iframe
        ref={frame}
        title={t("title")}
        srcDoc={shown}
        sandbox="allow-same-origin"
        inert
        onLoad={measure}
        height={height}
        className="block w-full rounded-lg border border-line"
      />
    </section>
  );
}
