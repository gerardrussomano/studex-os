import type { BrandKey } from "@/lib/brand/tokens.generated";
import type { DocLanguage } from "@/lib/i18n/doc-format";
import { renderEmailShell } from "./layout";

export interface CustomerEmailText {
  brand: BrandKey;
  tradeName: string;
  language: DocLanguage;
  subject: string;
  body: string;
  cta?: { label: string; url: string };
}
/** The subject may hold a customer's text: one line only. */
export const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/** An email as the customer gets it. The preview in the app uses this too, so both are the same. */
export const customerEmailHtml = (m: CustomerEmailText) =>
  renderEmailShell({
    brand: m.brand,
    lang: m.language,
    eyebrow: m.tradeName,
    heading: oneLine(m.subject),
    paragraphs: m.body.split(/\n{2,}/).filter((p) => p.trim()),
    cta: m.cta,
  });
