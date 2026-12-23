/** Dutch/EU identifiers. Pure functions, unit-tested. */

/** KvK number: exactly 8 digits. */
export function isValidKvk(v: string): boolean {
  return /^\d{8}$/.test(v.replace(/\s/g, ""));
}

/** Dutch BTW-id (VAT number): NL + 9 digits + B + 2 digits (sole-trader and vof format). */
export function isValidNlVatNumber(v: string): boolean {
  return /^NL\d{9}B\d{2}$/.test(normaliseVatNumber(v));
}

export function normaliseVatNumber(v: string): string {
  return v.replace(/[\s.]/g, "").toUpperCase();
}

/** EU VAT number shape check (for reverse-charge customers): country code + 2–13 chars. */
export function isPlausibleEuVatNumber(v: string): boolean {
  return /^(AT|BE|BG|CY|CZ|DE|DK|EE|EL|ES|FI|FR|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK|XI)[0-9A-Z+*]{2,13}$/.test(
    normaliseVatNumber(v),
  );
}

export function normaliseIban(v: string): string {
  return v.replace(/\s/g, "").toUpperCase();
}

/** IBAN with ISO 13616 mod-97 check. */
export function isValidIban(v: string): boolean {
  const iban = normaliseIban(v);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (const ch of rearranged) {
    const n = ch >= "A" && ch <= "Z" ? (ch.charCodeAt(0) - 55).toString() : ch;
    for (const d of n) remainder = (remainder * 10 + Number(d)) % 97;
  }
  return remainder === 1;
}

/** "NL91ABNA0417164300" → "NL91 ABNA 0417 1643 00" */
export function formatIban(v: string): string {
  return normaliseIban(v)
    .replace(/(.{4})/g, "$1 ")
    .trim();
}

export function isValidBic(v: string): boolean {
  return /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(v.replace(/\s/g, "").toUpperCase());
}
