import { getCurrentUser } from "@/lib/auth/session";
import { getBrandFilter } from "@/lib/brand-filter";
import { CONTACT_COLUMNS } from "@/lib/crm/import";
import { listContacts, tagsByContact } from "@/lib/crm/service";
import { csvMoney, toCsv } from "@/lib/csv";
import { amsterdamParts } from "@/lib/dates";
import { todayInAmsterdam } from "@/lib/format";
import { download, jsonError } from "@/lib/http";

/** CSV of the contacts matching the filters of the list. */
export async function GET(req: Request) {
  if (!(await getCurrentUser())) return jsonError("unauthorized", 401);
  const p = Object.fromEntries(new URL(req.url).searchParams);
  const { rows } = await listContacts({ ...p, page: 1, brand: await getBrandFilter() }, true);
  const tags = await tagsByContact(rows.map((r) => r.id));
  const body = rows.map((c) =>
    CONTACT_COLUMNS.map((col) => {
      if (col === "budget") return csvMoney(c.budgetCents);
      if (col === "tags") return (tags.get(c.id) ?? []).join(", ");
      if (col === "gdprConsentAt")
        return c.gdprConsentAt ? amsterdamParts(c.gdprConsentAt).date : "";
      return c[col];
    }),
  );
  return download(
    toCsv([[...CONTACT_COLUMNS], ...body]),
    `contactos-${todayInAmsterdam()}.csv`,
    "text/csv; charset=utf-8",
  );
}
