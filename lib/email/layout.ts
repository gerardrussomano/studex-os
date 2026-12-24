import { brandThemes, type BrandKey } from "@/lib/brand/tokens.generated";

/**
 * Brand-themed HTML email shell. Each trade name pulls its own token set
 * (Studex: paper ground, navy ink, serif heading, hairline rules; Faro: chart
 * white, square edges, grotesk). Colours come from tokens.generated.ts only.
 */
export function escapeHtml(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
}

export interface EmailShellInput {
  brand: BrandKey;
  lang: string;
  eyebrow?: string;
  heading: string;
  paragraphs: string[];
  cta?: { label: string; url: string };
  /** Puts the button right under the text, above the lists. */
  ctaFirst?: boolean;
  footnote?: string;
  /** Lists under the text (digests): a small heading and one hairline row per item. */
  sections?: { title: string; rows: { text: string; detail?: string; url?: string }[] }[];
}

export function renderEmailShell(input: EmailShellInput): string {
  const t = brandThemes[input.brand];
  const fam = t.families as Record<string, string>;
  const isFaro = input.brand === "faro";
  const c = t.colors as Record<string, string>;
  const ground = isFaro ? c["surface"] : c["paper"];
  const panel = isFaro ? c["surface-raised"] : c["white"];
  const ink = isFaro ? c["text"] : c["navy-ink"];
  const body = c["text"];
  const muted = isFaro ? c["text-muted"] : c["muted"];
  const line = c["line"];
  const accent = isFaro ? c["text-muted"] : c["sky-ink"];
  const btnBg = isFaro ? c["action"] : c["navy"];
  const btnFg = isFaro ? c["on-action"] : c["white"];
  const radius = isFaro ? "0" : "6px";
  const panelRadius = isFaro ? "0" : "10px";
  // These go inside style="…": a font name's double quotes would end it there.
  const font = (name: string) => fam[name].replace(/"/g, "'");
  const sans = font(isFaro ? "grotesk" : "sans");
  const headingFont = isFaro ? sans : font("serif");
  const headingWeight = isFaro ? "600" : "400";

  const paras = input.paragraphs
    .map(
      (p) =>
        `<p style="margin:0 0 16px;font:400 16px/1.6 ${sans};color:${body};">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`,
    )
    .join("");
  const cta = input.cta
    ? `<p style="margin:24px 0;"><a href="${escapeHtml(input.cta.url)}" style="display:inline-block;padding:14px 22px;background:${btnBg};color:${btnFg};border-radius:${radius};font:600 16px/1.2 ${sans};text-decoration:none;">${escapeHtml(input.cta.label)}</a></p>`
    : "";
  const sections = (input.sections ?? [])
    .map(
      (s) =>
        `<h2 style="margin:28px 0 8px;font:600 12.5px/1.6 ${sans};letter-spacing:.14em;text-transform:uppercase;color:${accent};">${escapeHtml(s.title)}</h2><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${s.rows
          .map(
            (r) =>
              `<tr><td style="padding:10px 0;border-top:1px solid ${line};font:400 15px/1.5 ${sans};color:${body};">${r.url ? `<a href="${escapeHtml(r.url)}" style="color:${ink};font-weight:600;text-decoration:none;">${escapeHtml(r.text)}</a>` : `<span style="color:${ink};font-weight:600;">${escapeHtml(r.text)}</span>`}${r.detail ? `<br><span style="color:${muted};">${escapeHtml(r.detail)}</span>` : ""}</td></tr>`,
          )
          .join("")}</table>`,
    )
    .join("");
  const eyebrow = input.eyebrow
    ? `<p style="margin:0 0 12px;font:600 12.5px/1.6 ${sans};letter-spacing:.14em;text-transform:uppercase;color:${accent};">${escapeHtml(input.eyebrow)}</p>`
    : "";
  const foot = input.footnote
    ? `<p style="margin:24px 0 0;padding-top:16px;border-top:1px solid ${line};font:400 13px/1.5 ${sans};color:${muted};">${escapeHtml(input.footnote)}</p>`
    : "";

  return `<!doctype html><html lang="${escapeHtml(input.lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;padding:32px 16px;background:${ground};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" style="max-width:560px;background:${panel};border:1px solid ${line};border-radius:${panelRadius};" cellpadding="0" cellspacing="0"><tr><td style="padding:36px 32px;">
${eyebrow}<h1 style="margin:0 0 20px;font:${headingWeight} 28px/1.2 ${headingFont};letter-spacing:-0.01em;color:${ink};">${escapeHtml(input.heading)}</h1>
${paras}${input.ctaFirst ? cta + sections : sections + cta}${foot}
</td></tr></table></td></tr></table></body></html>`;
}
