import "server-only";
import { and, inArray, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { contacts } from "@/db/schema";
import { parseCsv } from "@/lib/csv";
import { contactSchema } from "./schemas";
import { saveContact } from "./service";

/** Columns of the contacts CSV, in order. The export uses the same ones, so it can be imported back. */
export const CONTACT_COLUMNS = [
  "kind",
  "firstName",
  "lastName",
  "email",
  "phone",
  "city",
  "country",
  "dateOfBirth",
  "nationality",
  "school",
  "educationLevel",
  "targetField",
  "targetStartYear",
  "budget",
  "source",
  "preferredLanguage",
  "gdprConsentAt",
  "leadStage",
  "tags",
  "notes",
] as const;
type Column = (typeof CONTACT_COLUMNS)[number];

/** Header names people really use, besides the technical ones. */
const ALIASES: Record<string, Column> = {
  tipo: "kind",
  nombre: "firstName",
  nom: "firstName",
  name: "firstName",
  apellidos: "lastName",
  apellido: "lastName",
  cognoms: "lastName",
  surname: "lastName",
  correo: "email",
  "correo electronico": "email",
  "e-mail": "email",
  mail: "email",
  telefono: "phone",
  telefon: "phone",
  whatsapp: "phone",
  movil: "phone",
  ciudad: "city",
  ciutat: "city",
  pais: "country",
  "fecha de nacimiento": "dateOfBirth",
  nacionalidad: "nationality",
  colegio: "school",
  escuela: "school",
  estudios: "targetField",
  "año de inicio": "targetStartYear",
  "ano de inicio": "targetStartYear",
  presupuesto: "budget",
  origen: "source",
  idioma: "preferredLanguage",
  etiquetas: "tags",
  notas: "notes",
};
const norm = (h: string) =>
  h
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
const byTechnicalName = new Map(CONTACT_COLUMNS.map((c) => [c.toLowerCase(), c]));

/** "31/12/2008" and "31-12-2008" → ISO. */
const toIso = (v: string) => {
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v.trim());
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : v.trim();
};

export interface ImportResult {
  ready: number;
  created: number;
  duplicates: number;
  errors: { line: number; field: string; message: string }[];
  unknownColumns: string[];
}

/**
 * Validates every row with the same schema as the form. Rows whose email
 * already exists (in the app or earlier in the file) are skipped. Nothing is
 * written on a dry run.
 */
export async function importContacts(
  csv: string,
  dryRun: boolean,
  userId: string,
): Promise<ImportResult> {
  const [header = [], ...rows] = parseCsv(csv);
  const columns = header.map(
    (h) => byTechnicalName.get(h.trim().toLowerCase()) ?? ALIASES[norm(h)] ?? null,
  );
  const result: ImportResult = {
    ready: 0,
    created: 0,
    duplicates: 0,
    errors: [],
    unknownColumns: header.filter((h, i) => !columns[i] && h.trim()),
  };
  if (!columns.includes("firstName")) {
    result.errors.push({ line: 1, field: "firstName", message: "crm.import.noNameColumn" });
    return result;
  }
  const parsed = rows.slice(0, 2000).map((cells, i) => {
    const raw: Partial<Record<Column, string>> = {};
    columns.forEach((c, n) => {
      // undo the export's protection against spreadsheet formulas
      if (c) raw[c] = (cells[n] ?? "").trim().replace(/^'(?=[=+\-@])/, "");
    });
    const res = contactSchema.safeParse({
      ...raw,
      kind: raw.kind || "student",
      preferredLanguage: raw.preferredLanguage || "es",
      budgetCents: raw.budget,
      dateOfBirth: toIso(raw.dateOfBirth ?? ""),
      gdprConsentAt: toIso(raw.gdprConsentAt ?? ""),
      phoneIsWhatsapp: true,
      isLead: Boolean(raw.leadStage),
      certificates: [],
    });
    return { line: i + 2, res };
  });
  const emails = parsed.flatMap((p) =>
    p.res.success && p.res.data.email ? [p.res.data.email] : [],
  );
  const existing = new Set(
    emails.length
      ? (
          await db
            .select({ email: contacts.email })
            .from(contacts)
            .where(and(inArray(contacts.email, emails), isNull(contacts.deletedAt)))
        ).map((r) => r.email)
      : [],
  );
  for (const { line, res } of parsed) {
    if (!res.success) {
      for (const issue of res.error.issues.slice(0, 3))
        result.errors.push({ line, field: issue.path.join("."), message: issue.message });
      continue;
    }
    if (res.data.email && existing.has(res.data.email)) {
      result.duplicates++;
      continue;
    }
    if (res.data.email) existing.add(res.data.email);
    result.ready++;
    if (!dryRun) {
      await saveContact(res.data, userId);
      result.created++;
    }
  }
  return result;
}
