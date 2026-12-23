/** Minimal RFC 4180 CSV. Pure and client-safe. */

/** Parses CSV text; detects ; , or tab from the first line unless given. */
export function parseCsv(input: string, delimiter?: string): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const first = text.slice(0, text.search(/\r?\n|$/));
  const d =
    delimiter ??
    [";", ",", "\t"]
      .map((c) => [c, first.split(c).length] as const)
      .sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === d) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v.trim() !== ""));
}

export type CsvValue = string | number | boolean | null | undefined;

/**
 * Text that a spreadsheet would run as a formula gets a leading apostrophe
 * (CSV injection). Plain numbers, including negative ones, are left alone.
 */
function safe(v: CsvValue): string {
  if (v === null || v === undefined) return "";
  if (typeof v !== "string") return String(v);
  return /^[=+\-@\t\r]/.test(v) && !/^-?\d+([.,]\d+)?$/.test(v) ? `'${v}` : v;
}
/** Semicolon-separated with BOM: opens correctly in Spanish and Dutch Excel. */
export function toCsv(rows: CsvValue[][], delimiter = ";"): string {
  const esc = (v: CsvValue) => {
    const s = safe(v);
    return /["\r\n]/.test(s) || s.includes(delimiter) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "\uFEFF" + rows.map((r) => r.map(esc).join(delimiter)).join("\r\n") + "\r\n";
}
/** Cents → "1234,56" for CSV cells. */
export const csvMoney = (c: number | null | undefined) =>
  c === null || c === undefined
    ? ""
    : `${c < 0 ? "-" : ""}${Math.floor(Math.abs(c) / 100)},${String(Math.abs(c) % 100).padStart(2, "0")}`;
