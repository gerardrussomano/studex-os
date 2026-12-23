import "server-only";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { contacts, leadStageHistory, users } from "@/db/schema";
import { parseCsv } from "@/lib/csv";
import { translatorFor } from "@/lib/i18n/translator";
import {
  CERT_TYPES,
  CONTACT_KINDS,
  DOC_LOCALES,
  LEAD_SOURCES,
  LEAD_STAGES,
  type LeadStage,
} from "./constants";
import { contactSchema, type ContactValues } from "./schemas";
import { saveContact } from "./service";

/** Columns of the contacts CSV, in order. The export uses the same ones, so it can be imported back. */
export const CONTACT_COLUMNS = [
  "kind",
  "firstName",
  "lastName",
  "email",
  "phone",
  "phoneIsWhatsapp",
  "addressLine1",
  "addressLine2",
  "postalCode",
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
  "lostReason",
  "certificates",
  "owner",
  "tags",
  "notes",
] as const;
/** Only in the export: a payer is a link to another record, which a file can't carry safely. */
export const EXPORT_ONLY_COLUMNS = ["payer"] as const;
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
  "centro de estudios": "school",
  estudios: "targetField",
  "que quiere estudiar": "targetField",
  "ano de inicio": "targetStartYear",
  presupuesto: "budget",
  origen: "source",
  idioma: "preferredLanguage",
  etapa: "leadStage",
  motivo: "lostReason",
  certificados: "certificates",
  responsable: "owner",
  direccion: "addressLine1",
  "codigo postal": "postalCode",
  etiquetas: "tags",
  notas: "notes",
  tipus: "kind",
  correu: "email",
  "correu electronic": "email",
  mobil: "phone",
  adreca: "addressLine1",
  "codi postal": "postalCode",
  "data de naixement": "dateOfBirth",
  nacionalitat: "nationality",
  escola: "school",
  "centre d'estudis": "school",
  estudis: "targetField",
  "any d'inici": "targetStartYear",
  pressupost: "budget",
  etiquetes: "tags",
  certificats: "certificates",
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

/** "Estudiante", "ESTUDIANT" and "student" → "student": every label of a list, in every language. */
function labelsOf(ns: string, values: readonly string[]) {
  const map = new Map<string, string>();
  for (const v of values) {
    map.set(norm(v), v);
    for (const l of ["es", "ca", "en"] as const) map.set(norm(translatorFor(l)(`${ns}.${v}`)), v);
  }
  return map;
}
let known: Record<"kind" | "source" | "preferredLanguage" | "leadStage", Map<string, string>>;
const vocabulary = () =>
  (known ??= {
    kind: labelsOf("crm.kinds", CONTACT_KINDS),
    source: labelsOf("crm.sources", LEAD_SOURCES),
    preferredLanguage: labelsOf("languages", DOC_LOCALES),
    leadStage: labelsOf("crm.stages", LEAD_STAGES),
  });

/** Certificates travel as "ielts|7.0|2026-11-02|" separated by "; ". */
export const certificatesToText = (
  list: { type: string; score: string | null; takenOn: string | null; label: string | null }[],
) =>
  list
    .map((c) =>
      [c.type, c.score, c.takenOn, c.label].map((x) => (x ?? "").replace(/[|;]/g, " ")).join("|"),
    )
    .join("; ");
const certificatesFromText = (text = "") =>
  text
    .split(";")
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => {
      const [type = "", score = "", takenOn = "", label = ""] = x.split("|").map((y) => y.trim());
      const found = CERT_TYPES.find((c) => c === norm(type));
      return {
        type: found ?? "other",
        score,
        takenOn: toIso(takenOn),
        label: found ? label : type,
      };
    });
const NO = new Set(["no", "false", "0", "n"]);

const MAX_ROWS = 1000;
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
  if (rows.length > MAX_ROWS) {
    result.errors.push({ line: MAX_ROWS + 2, field: "", message: "crm.import.tooMany" });
    return result;
  }
  const allowed = env().ALLOWED_EMAILS;
  const team = (await db.select().from(users)).filter((u) => allowed.includes(u.email));
  const words = vocabulary();
  const parsed = rows.map((cells, i) => {
    const raw: Partial<Record<Column, string>> = {};
    columns.forEach((c, n) => {
      // undo the export's protection against spreadsheet formulas
      if (c) raw[c] = (cells[n] ?? "").trim().replace(/^'(?=[=+\-@])/, "");
    });
    const word = (c: keyof typeof words) => {
      const v = raw[c]?.trim();
      return v ? (words[c].get(norm(v)) ?? v) : "";
    };
    const stage = word("leadStage");
    const lead = LEAD_STAGES.find((x) => x === stage) ?? null;
    const res = contactSchema.safeParse({
      ...raw,
      kind: word("kind") || "student",
      source: word("source"),
      preferredLanguage: word("preferredLanguage") || "es",
      ownerUserId: raw.owner
        ? team.find((u) => [u.email, u.name].some((x) => x && norm(x) === norm(raw.owner!)))?.id
        : undefined,
      budgetCents: raw.budget,
      dateOfBirth: toIso(raw.dateOfBirth ?? ""),
      gdprConsentAt: toIso(raw.gdprConsentAt ?? ""),
      phoneIsWhatsapp: !NO.has(norm(raw.phoneIsWhatsapp ?? "")),
      isLead: Boolean(stage),
      certificates: certificatesFromText(raw.certificates),
    });
    return {
      line: i + 2,
      res,
      lead,
      badStage: Boolean(stage) && !lead,
      lostReason: raw.lostReason?.slice(0, 300) || null,
    };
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
  const ready: { v: ContactValues; lead: LeadStage | null; lostReason: string | null }[] = [];
  for (const { line, res, lead, badStage, lostReason } of parsed) {
    if (!res.success || badStage) {
      if (badStage)
        result.errors.push({ line, field: "leadStage", message: "crm.import.unknownStage" });
      for (const issue of res.success ? [] : res.error.issues.slice(0, 3))
        result.errors.push({
          line,
          field: issue.path.join("."),
          // "Invalid option" says nothing about which options there are.
          message: issue.code === "invalid_value" ? "crm.import.unknownValue" : issue.message,
        });
      continue;
    }
    if (res.data.email && existing.has(res.data.email)) {
      result.duplicates++;
      continue;
    }
    if (res.data.email) existing.add(res.data.email);
    ready.push({ v: res.data, lead, lostReason });
  }
  result.ready = ready.length;
  if (dryRun || !ready.length) return result;
  // All or nothing: a file that fails halfway can simply be imported again.
  await db.transaction(async (tx) => {
    for (const { v, lead, lostReason } of ready) {
      const id = await saveContact(v, userId, tx);
      if (!lead || lead === "new") continue;
      const now = new Date();
      await tx
        .update(contacts)
        .set({
          leadStage: lead,
          leadStageChangedAt: now,
          lostReason: lead === "lost" ? lostReason : null,
          customerSince: lead === "won" ? now : null,
        })
        .where(eq(contacts.id, id));
      await tx
        .insert(leadStageHistory)
        .values({ contactId: id, fromStage: "new", toStage: lead, changedBy: userId });
    }
  });
  result.created = ready.length;
  return result;
}
