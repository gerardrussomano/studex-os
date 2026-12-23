/**
 * Contract texts: plain text with {{fields}}. "# " starts a heading, "- " a list
 * item, an empty line a new paragraph. Pure and client-safe.
 */
export const CONTRACT_FIELDS = [
  "customer.name",
  "customer.address",
  "customer.email",
  "customer.vatNumber",
  "student.name",
  "student.dateOfBirth",
  "project.name",
  "project.price",
  "project.startDate",
  "project.endDate",
  "company.legalName",
  "company.tradeName",
  "company.address",
  "company.kvkNumber",
  "company.vatNumber",
  "company.iban",
  "today",
] as const;
export type ContractField = (typeof CONTRACT_FIELDS)[number];
const FIELD = /\{\{\s*([\w.]+)\s*\}\}/g;

export const fieldsIn = (body: string): string[] => [
  ...new Set([...body.matchAll(FIELD)].map((m) => m[1])),
];
export const unknownFields = (body: string) =>
  fieldsIn(body).filter((f) => !(CONTRACT_FIELDS as readonly string[]).includes(f));

/** Fills the fields in, once. One without a value stays, so it can be seen and typed over. */
export function mergeText(body: string, values: Partial<Record<string, string>>) {
  const missing = new Set<string>();
  const text = body.replace(FIELD, (hole, k: string) => {
    const v = values[k];
    if (v) return v;
    missing.add(k);
    return hole;
  });
  return { text, missing: [...missing] };
}

export type Block = { kind: "heading" | "paragraph" | "item"; text: string };
export function parseBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let open: Block | null = null;
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line) open = null;
    else if (/^#+\s/.test(line)) {
      blocks.push({ kind: "heading", text: line.replace(/^#+\s+/, "") });
      open = null;
    } else if (/^[-•]\s/.test(line)) {
      open = { kind: "item", text: line.replace(/^[-•]\s+/, "") };
      blocks.push(open);
    } else if (open) open.text += `\n${line}`;
    else {
      open = { kind: "paragraph", text: line };
      blocks.push(open);
    }
  }
  return blocks;
}
