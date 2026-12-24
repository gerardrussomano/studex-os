"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Notice } from "@/components/ui/status";
import type { BrandKey } from "@/lib/brand/tokens.generated";
import { customerEmailHtml } from "@/lib/email/customer-html";
import { openGaps } from "@/lib/email/gaps";
import { type DocLanguage, fillTemplate } from "@/lib/i18n/doc-format";

/** How an email looks and what the app fills in, known before anything is typed. */
export interface EmailLook {
  brand: BrandKey;
  tradeName: string;
  language: DocLanguage;
  values?: Record<string, string>;
  cta?: { label: string; url: string };
}

/** The email as the customer will get it, made with the same code that sends it. */
export function EmailPreview({
  look,
  to,
  cc,
  subject,
  body,
}: {
  look: EmailLook;
  to?: string;
  cc?: string | null;
  subject?: string;
  body?: string;
}) {
  const t = useTranslations("send.preview");
  const text = {
    subject: fillTemplate(subject ?? "", look.values),
    body: fillTemplate(body ?? "", look.values),
  };
  const gaps = openGaps(text.subject, text.body);
  const html = customerEmailHtml({ ...look, ...text });
  // While somebody types, the frame follows at every pause instead of at every key.
  const [shown, setShown] = useState(html);
  const [height, setHeight] = useState(420);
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
        title={t("title")}
        srcDoc={shown}
        sandbox="allow-same-origin"
        inert
        onLoad={(e) =>
          setHeight(e.currentTarget.contentDocument?.documentElement.scrollHeight ?? 420)
        }
        height={height}
        className="block w-full rounded-lg border border-line"
      />
    </section>
  );
}
