import { createHash } from "node:crypto";
import { parseCsv } from "@/lib/csv";
import { isIsoDate } from "@/lib/dates";
import { parseMoney } from "@/lib/money";
import type { BankFormat, GenericMapping } from "./constants";

/** Turns a bank's CSV into the same plain rows, whatever the bank. No database here. */
export interface StatementRow {
  date: string;
  /** Signed: positive = money in. */
  amountCents: number;
  name: string | null;
  iban: string | null;
  description: string | null;
  reference: string | null;
  hash: string;
}
export interface ParsedStatement {
  rows: StatementRow[];
  /** The account(s) the file belongs to, when it says so. */
  accounts: string[];
  errors: { line: number; message: string }[];
}

const clean = (v: string | undefined) => v?.replace(/\s+/g, " ").trim() || null;
export const normalizeIban = (v: string | null | undefined) =>
  v?.replace(/[\s.]/g, "").toUpperCase() || null;

export function parseStatementDate(input: string): string | null {
  const s = input.trim().split(/[T ]/)[0];
  let m = /^(\d{4})[-/.]?(\d{2})[-/.]?(\d{2})$/.exec(s);
  let iso = m ? `${m[1]}-${m[2]}-${m[3]}` : null;
  if (!iso && (m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s)))
    iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return iso && isIsoDate(iso) ? iso : null;
}

const headerOf = (text: string) => (parseCsv(text)[0] ?? []).map((h) => h.trim().toLowerCase());
export function detectFormat(text: string): BankFormat | null {
  const h = headerOf(text);
  const has = (...names: string[]) => names.every((n) => h.some((x) => x.startsWith(n)));
  if (has("af bij", "mededelingen") || has("debit/credit", "notifications")) return "ing";
  if (has("iban/bban", "volgnr")) return "rabobank";
  if (has("transactiondate", "startsaldo") || /^\d{6,}\tEUR\t\d{8}\t/.test(text.trimStart()))
    return "abn_amro";
  if (has("interest date", "counterparty", "amount")) return "bunq";
  if (has("date started", "state", "total amount") || has("date completed", "state", "amount"))
    return "revolut";
  return null;
}

/** "/TRTP/SEPA…/IBAN/NL…/NAME/X/REMI/Y" → its parts; plain text otherwise. */
function abnDescription(text: string) {
  const part = (k: string) =>
    clean(
      new RegExp(`/${k}/(.*?)(?=/(?:TRTP|IBAN|BIC|NAME|REMI|EREF|MARF|CSID|ORDP|BENM)/|$)`).exec(
        text,
      )?.[1],
    );
  if (text.startsWith("/TRTP/"))
    return {
      name: part("NAME"),
      iban: part("IBAN"),
      description: part("REMI"),
      reference: part("EREF"),
    };
  const iban = /IBAN:\s*([A-Z]{2}\d{2}[A-Z0-9]{8,30})/.exec(text)?.[1] ?? null;
  const name = clean(/Naam:\s*(.*?)(?=\s{2,}|Omschrijving:|Kenmerk:|$)/.exec(text)?.[1]);
  return { name, iban, description: clean(text), reference: null };
}

type Draft = Partial<Omit<StatementRow, "hash" | "date" | "amountCents">> & {
  date: string;
  /** Signed amount as text, or null when missing. */
  amount: number | null;
  /** The bank's own id of the transaction. */
  uid?: string | null;
  skip?: boolean;
  error?: string;
};
type Row = (name: string) => string | undefined;

const READERS: Record<Exclude<BankFormat, "generic">, (get: Row) => Draft> = {
  ing: (get) => {
    const sign = /^(af|debit)$/i.test((get("af bij") ?? get("debit/credit") ?? "").trim()) ? -1 : 1;
    const amount = parseMoney(get("bedrag (eur)") ?? get("amount (eur)") ?? "");
    return {
      date: get("datum") ?? get("date") ?? "",
      amount: amount === null ? null : sign * Math.abs(amount),
      name: get("naam / omschrijving") ?? get("name / description"),
      iban: get("tegenrekening") ?? get("counterparty"),
      description: get("mededelingen") ?? get("notifications"),
    };
  },
  rabobank: (get) => ({
    date: get("datum") ?? "",
    amount: parseMoney(get("bedrag") ?? ""),
    error: (get("munt") ?? "EUR") === "EUR" ? undefined : "bank.errors.currency",
    name: get("naam tegenpartij"),
    iban: get("tegenrekening iban/bban"),
    description: [1, 2, 3].map((n) => get(`omschrijving-${n}`)?.trim() ?? "").join(" "),
    reference: get("betalingskenmerk") || get("transactiereferentie"),
    uid: get("volgnr"),
  }),
  abn_amro: (get) => ({
    date: get("transactiondate") ?? "",
    amount: parseMoney(get("amount") ?? ""),
    ...abnDescription(get("description") ?? ""),
  }),
  bunq: (get) => ({
    date: get("date") ?? "",
    amount: parseMoney(get("amount") ?? ""),
    name: get("name"),
    iban: get("counterparty"),
    description: get("description"),
  }),
  revolut: (get) => ({
    date: get("date completed (") ?? "",
    // The total includes the fee, which is what leaves the account.
    amount: parseMoney(get("total amount") || get("amount") || ""),
    skip: (get("state") ?? "COMPLETED").toUpperCase() !== "COMPLETED",
    error: (get("payment currency") ?? "EUR") === "EUR" ? undefined : "bank.errors.currency",
    name: get("description"),
    iban: get("beneficiary iban"),
    description: get("description"),
    reference: get("reference"),
    uid: get("id"),
  }),
};
const ACCOUNT_COLUMN: Partial<Record<BankFormat, string[]>> = {
  ing: ["rekening", "account"],
  rabobank: ["iban/bban"],
  abn_amro: ["accountnumber"],
  bunq: ["account"],
};
const ABN_HEADER =
  "accountNumber\tmutationcode\ttransactiondate\tstartsaldo\tendsaldo\tvaluedate\tamount\tdescription";

const DEBIT = /^(-|a|af|d|db|dt|dbit|debit|debet|debe|cargo|out)$/i;
const CREDIT = /^(\+|b|bij|c|cr|crdt|credit|haber|abono|in)$/i;
const sideOf = (v = "") => (DEBIT.test(v.trim()) ? -1 : CREDIT.test(v.trim()) ? 1 : null);

function genericReader(m: GenericMapping): (get: Row) => Draft {
  return (get) => {
    const at = (k: keyof GenericMapping) => (m[k] ? get(m[k].trim().toLowerCase()) : undefined);
    const money = (k: "amount" | "debit" | "credit") => parseMoney(at(k) || "");
    const [out, into] = [money("debit"), money("credit")];
    const split = out !== null || into !== null ? Math.abs(into ?? 0) - Math.abs(out ?? 0) : null;
    const side = m.direction ? sideOf(at("direction")) : null;
    const amount = m.amount ? money("amount") : split;
    return {
      date: at("date") ?? "",
      amount: amount === null || !side ? amount : side * Math.abs(amount),
      error: m.direction && !side ? "bank.errors.direction" : undefined,
      name: at("name"),
      iban: at("iban"),
      description: at("description"),
      reference: at("reference"),
    };
  };
}

export function parseBankFile(
  text: string,
  format: BankFormat,
  mapping: GenericMapping = {},
): ParsedStatement {
  const headerless =
    format === "abn_amro" && detectFormat(text) === format && /^\d/.test(text.trimStart());
  const [header = [], ...lines] = parseCsv(
    headerless ? `${ABN_HEADER}\n${text.trimStart()}` : text,
    headerless ? "\t" : undefined,
  );
  const names = header.map((h) => h.trim().toLowerCase());
  const read = format === "generic" ? genericReader(mapping) : READERS[format];
  const out: ParsedStatement = { rows: [], accounts: [], errors: [] };
  const accounts = new Set<string>();
  const seen = new Map<string, number>();
  lines.forEach((cells, i) => {
    const line = i + (headerless ? 1 : 2);
    const get: Row = (name) => {
      const at = names.indexOf(name);
      // "Date completed (UTC)" and "Date completed (Europe/Madrid)" are the same column.
      const n = at >= 0 || !name.endsWith("(") ? at : names.findIndex((x) => x.startsWith(name));
      return n >= 0 ? cells[n] : undefined;
    };
    const d = read(get);
    if (d.skip) return;
    const date = parseStatementDate(d.date);
    const error =
      d.error ?? (!date ? "validation.date" : d.amount === null ? "validation.money" : undefined);
    if (error) return void out.errors.push({ line, message: error });
    if (!d.amount) return;
    const account = normalizeIban(ACCOUNT_COLUMN[format]?.map(get).find(Boolean));
    if (account) accounts.add(account);
    const row = {
      date: date!,
      amountCents: d.amount,
      name: clean(d.name ?? undefined),
      iban: normalizeIban(d.iban),
      description: clean(d.description ?? undefined),
      reference: clean(d.reference ?? undefined),
    };
    const identity = d.uid?.trim()
      ? `uid:${d.uid.trim()}`
      : format === "generic"
        ? // The file's own cells, so another column mapping recognises the same rows.
          JSON.stringify(cells)
        : JSON.stringify([
            row.date,
            row.amountCents,
            row.name,
            row.iban,
            row.description,
            row.reference,
          ]);
    // Two equal coffees on one day are two payments: number the repeats.
    const nth = seen.get(identity) ?? 0;
    seen.set(identity, nth + 1);
    out.rows.push({
      ...row,
      hash: createHash("sha256").update(`${identity}#${nth}`).digest("hex"),
    });
  });
  out.accounts = [...accounts];
  return out;
}
