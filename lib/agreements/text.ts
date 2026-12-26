/**
 * General conditions: plain text with {{fields}}. "# " and "## " are headings,
 * "- " a list item, "| a | b |" a table row (the first one is its heading),
 * **bold**. An empty line starts a new paragraph. Pure and client-safe.
 */
export const TERMS_FIELDS = [
  "terms.date",
  "company.legalName",
  "company.legalForm",
  "company.address",
  "company.kvkNumber",
  "company.vatNumber",
  "company.phone",
  "company.email",
] as const;
export type TermsField = (typeof TERMS_FIELDS)[number];

const FIELD = /\{\{\s*([\w.]+)\s*\}\}/g;
export const mergeTerms = (body: string, values: Partial<Record<string, string>>) =>
  body.replace(FIELD, (hole, k: string) => values[k] || hole);

/** Gaps nobody filled in: [address], {{company.phone}}. */
export const openGaps = (...texts: (string | null | undefined)[]): string[] => [
  ...new Set(texts.flatMap((t) => t?.match(/\[[^\]\n]*\]|\{\{[^}\n]*\}\}/g) ?? [])),
];
/** The same for a text that still has its fields: known ones aren't gaps yet. */
export const unknownGaps = (...texts: string[]) =>
  openGaps(...texts).filter(
    (g) => !(TERMS_FIELDS as readonly string[]).includes(g.replace(/[{}\s]/g, "")),
  );

export type TermsBlock =
  | { kind: "title" | "heading" | "paragraph" | "item"; text: string }
  | { kind: "table"; rows: string[][] };
export function parseTerms(text: string): TermsBlock[] {
  const blocks: TermsBlock[] = [];
  let open: TermsBlock | null = null;
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    const heading = /^(#+)\s+(.*)$/.exec(line);
    if (!line) open = null;
    else if (heading) {
      blocks.push({ kind: heading[1].length === 1 ? "title" : "heading", text: heading[2] });
      open = null;
    } else if (/^\|.*\|$/.test(line)) {
      const cells = line
        .slice(1, -1)
        .split("|")
        .map((c) => c.trim());
      if (open?.kind === "table") open.rows.push(cells);
      else {
        open = { kind: "table", rows: [cells] };
        blocks.push(open);
      }
    } else if (/^[-•]\s/.test(line)) {
      open = { kind: "item", text: line.replace(/^[-•]\s+/, "") };
      blocks.push(open);
    } else if (open && open.kind !== "table") open.text += `\n${line}`;
    else {
      open = { kind: "paragraph", text: line };
      blocks.push(open);
    }
  }
  return blocks;
}

/** "**Admisión:** la decide…" in parts, the bold ones marked. */
export const boldParts = (text: string): { text: string; bold: boolean }[] =>
  text
    .split(/(\*\*[^*]+\*\*)/)
    .filter(Boolean)
    .map((p) =>
      /^\*\*[^*]+\*\*$/.test(p) ? { text: p.slice(2, -2), bold: true } : { text: p, bold: false },
    );

/** One item per line, with or without a dash. */
export const listItems = (text: string | null | undefined): string[] =>
  (text ?? "")
    .split("\n")
    .map((l) => l.trim().replace(/^[-•]\s+/, ""))
    .filter(Boolean);
