/**
 * Which company fields are still missing for a legally complete Dutch
 * invoice (PROMPT 5.8). Pure: used by the dashboard notice, the settings
 * page and (Phase 5) the finalise-invoice validation.
 */
export interface CompanyLike {
  legalName: string | null;
  kvkNumber: string | null;
  vatNumber: string | null;
  addressLine1: string | null;
  postalCode: string | null;
  city: string | null;
  iban: string | null;
}

export type CompanyField = keyof CompanyLike;
export const REQUIRED_FOR_INVOICES: CompanyField[] = [
  "legalName",
  "kvkNumber",
  "vatNumber",
  "addressLine1",
  "postalCode",
  "city",
  "iban",
];

export function missingInvoiceFields(c: CompanyLike | null | undefined): CompanyField[] {
  if (!c) return [...REQUIRED_FOR_INVOICES];
  return REQUIRED_FOR_INVOICES.filter((f) => !c[f] || !String(c[f]).trim());
}
