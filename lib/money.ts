/**
 * Parses what people type in a money field into integer cents: "1.234,56",
 * "1234,56", "1234.56", "1.234" (Spanish thousands), "12 €". Null if unclear.
 * Client-safe.
 */
export function parseMoney(input: string): number | null {
  let s = input.replace(/[\s\u00a0€]/g, "").replace(/^\+/, "");
  if (!/^-?[\d.,]+$/.test(s)) return null;
  const neg = s.startsWith("-");
  if (neg) s = s.slice(1);
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  let whole = s;
  let frac = "";
  const sep = Math.max(lastComma, lastDot);
  if (sep >= 0) {
    const tail = s.slice(sep + 1);
    const both = lastComma >= 0 && lastDot >= 0;
    const count = s.split(s[sep]).length - 1;
    // A lone "." or "," followed by exactly three digits is a thousands separator only for ".".
    const isDecimal = both ? count === 1 : count === 1 && !(s[sep] === "." && tail.length === 3);
    if (isDecimal) {
      if (tail.length > 2) return null;
      whole = s.slice(0, sep);
      frac = tail;
    }
  }
  if (/[.,]/.test(whole) && !/^\d{1,3}([.,]\d{3})+$/.test(whole)) return null;
  whole = whole.replace(/[.,]/g, "");
  if (whole === "" && frac === "") return null;
  const cents = Number(whole || "0") * 100 + Number(frac.padEnd(2, "0") || "0");
  return Number.isSafeInteger(cents) ? (neg ? -cents : cents) : null;
}

/** Cents → the plain text shown in a money input ("1234,50"). */
export function moneyInput(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return "";
  const abs = Math.abs(cents);
  return `${cents < 0 ? "-" : ""}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, "0")}`;
}
/** "1,5" / "1.5" → 1.5 (quantities, km, hours). */
export function parseDecimal(input: string): number | null {
  const s = input.trim().replace(",", ".");
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}
