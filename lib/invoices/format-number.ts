/** STX-2027-0001. Four digits minimum; grows past 9999 without breaking order. Client-safe. */
export function formatDocumentNumber(prefix: string, year: number, n: number): string {
  if (!Number.isInteger(n) || n < 1) throw new Error(`Invalid sequence number ${n}`);
  return `${prefix}-${year}-${String(n).padStart(4, "0")}`;
}
