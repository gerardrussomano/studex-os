import { getCurrentUser } from "@/lib/auth/session";
import { getBrandFilter } from "@/lib/brand-filter";
import { certificatesToText, CONTACT_COLUMNS, EXPORT_ONLY_COLUMNS } from "@/lib/crm/import";
import { exportDetails, listContacts, tagsByContact } from "@/lib/crm/service";
import { csvMoney, toCsv } from "@/lib/csv";
import { amsterdamParts } from "@/lib/dates";
import { todayInAmsterdam } from "@/lib/format";
import { download, jsonError } from "@/lib/http";

/** CSV of the contacts matching the filters of the list. */
export async function GET(req: Request) {
  if (!(await getCurrentUser())) return jsonError("unauthorized", 401);
  const p = Object.fromEntries(new URL(req.url).searchParams);
  const { rows } = await listContacts({ ...p, page: 1, brand: await getBrandFilter() }, true);
  const ids = rows.map((r) => r.id);
  const [tags, extra] = await Promise.all([tagsByContact(ids), exportDetails(ids)]);
  const columns = [...CONTACT_COLUMNS, ...EXPORT_ONLY_COLUMNS];
  const body = rows.map((c) =>
    columns.map((col) => {
      if (col === "budget") return csvMoney(c.budgetCents);
      if (col === "tags") return (tags.get(c.id) ?? []).join(", ");
      if (col === "gdprConsentAt")
        return c.gdprConsentAt ? amsterdamParts(c.gdprConsentAt).date : "";
      if (col === "phoneIsWhatsapp") return c.phone ? (c.phoneIsWhatsapp ? "sí" : "no") : "";
      if (col === "owner") return extra.get(c.id)?.owner;
      if (col === "payer") return extra.get(c.id)?.payer;
      if (col === "certificates") return certificatesToText(extra.get(c.id)?.certificates ?? []);
      return c[col];
    }),
  );
  return download(
    toCsv([columns, ...body]),
    `contactos-${todayInAmsterdam()}.csv`,
    "text/csv; charset=utf-8",
  );
}
