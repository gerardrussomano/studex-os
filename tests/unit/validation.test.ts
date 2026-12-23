import { describe, expect, it } from "vitest";
import {
  formatIban,
  isValidBic,
  isValidIban,
  isValidKvk,
  isValidNlVatNumber,
} from "@/lib/validation/nl";
import { companySchema, tradeNameSchema } from "@/lib/company/schemas";
import { missingInvoiceFields } from "@/lib/company/completeness";
import { isAllowedEmail, parseAllowList } from "@/lib/auth/allow-list";
import { formatDocumentNumber } from "@/lib/invoices/format-number";

describe("Dutch identifiers", () => {
  it("IBAN mod-97", () => {
    expect(isValidIban("NL91 ABNA 0417 1643 00")).toBe(true);
    expect(isValidIban("NL92ABNA0417164300")).toBe(false);
    expect(isValidIban("ES9121000418450200051332")).toBe(true);
    expect(formatIban("nl91abna0417164300")).toBe("NL91 ABNA 0417 1643 00");
  });
  it("KvK, BTW-id, BIC", () => {
    expect(isValidKvk("12345678")).toBe(true);
    expect(isValidKvk("1234567")).toBe(false);
    expect(isValidNlVatNumber("nl000099998b57")).toBe(true);
    expect(isValidNlVatNumber("NL00009999B57")).toBe(false);
    expect(isValidBic("ABNANL2A")).toBe(true);
    expect(isValidBic("ABN")).toBe(false);
  });
});

describe("company schema", () => {
  const base = {
    legalName: "Studex",
    legalForm: "vof",
    soleProprietorUserId: "",
    kvkNumber: "",
    vatNumber: "",
    addressLine1: "",
    addressLine2: "",
    postalCode: "",
    city: "",
    country: "nl",
    iban: "",
    bic: "",
    email: "",
    phone: "",
    website: "",
    startDate: "2027-01-11",
  };
  it("accepts a vof with empty optional fields (stored as null)", () => {
    const r = companySchema.parse(base);
    expect(r.kvkNumber).toBeNull();
    expect(r.country).toBe("NL");
  });
  it("requires a sole proprietor for an eenmanszaak", () => {
    const r = companySchema.safeParse({ ...base, legalForm: "eenmanszaak" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].message).toBe("validation.soleProprietorRequired");
  });
  it("rejects a bad IBAN with an i18n key", () => {
    const r = companySchema.safeParse({ ...base, iban: "NL00ABNA0417164300" });
    expect(r.error?.issues[0].message).toBe("validation.iban");
  });
  it("lists missing invoice fields", () => {
    expect(missingInvoiceFields(null)).toContain("kvkNumber");
    expect(
      missingInvoiceFields({
        legalName: "x",
        kvkNumber: "12345678",
        vatNumber: "NL000099998B57",
        addressLine1: "a",
        postalCode: "1",
        city: "c",
        iban: "",
      }),
    ).toEqual(["iban"]);
  });
});

describe("trade name schema", () => {
  const tn = {
    name: "Faro",
    brand: "faro",
    invoicePrefix: "faro",
    creditNotePrefix: "FARO-CN",
    quotePrefix: "FARO-Q",
    nextInvoiceNumber: 1,
    senderName: "",
    senderEmail: "",
    replyToEmail: "",
    defaultLanguage: "nl",
    paymentTermsDays: 14,
    website: "",
    footer: {},
    active: true,
  };
  it("uppercases prefixes", () => {
    expect(tradeNameSchema.parse(tn).invoicePrefix).toBe("FARO");
  });
  it("rejects duplicate prefixes within a trade name", () => {
    expect(tradeNameSchema.safeParse({ ...tn, quotePrefix: "FARO" }).success).toBe(false);
  });
  it("formats document numbers", () => {
    expect(formatDocumentNumber("STX", 2027, 1)).toBe("STX-2027-0001");
    expect(formatDocumentNumber("FARO", 2027, 12345)).toBe("FARO-2027-12345");
  });
});

describe("allow-list", () => {
  const list = parseAllowList(" Ana@Studex.test , marc@studex.test ");
  it("normalises and matches case-insensitively", () => {
    expect(list).toEqual(["ana@studex.test", "marc@studex.test"]);
    expect(isAllowedEmail("ANA@studex.test", list)).toBe(true);
    expect(isAllowedEmail("eve@studex.test", list)).toBe(false);
    expect(isAllowedEmail(null, list)).toBe(false);
    expect(isAllowedEmail("", [])).toBe(false);
  });
});
