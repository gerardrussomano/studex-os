import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { type invoiceLines, projects, services } from "@/db/schema";
import type { BrandFilter } from "@/lib/brand-filter";
import { listTradeNames } from "@/lib/company";
import { db } from "@/lib/db";
import { todayInAmsterdam } from "@/lib/format";
import { localText } from "@/lib/i18n/local-text";
import { moneyInput } from "@/lib/money";
import { isCustomerRef } from "@/lib/time/schemas";
import type { Params } from "@/lib/ui/options";
import { isUuid } from "@/lib/utils";
import { billTo, readParty } from "./party";
import { customerKey, customerRef } from "./service";

const quantity = (q: string) => String(Number(q)).replace(".", ",");

type StoredLine = Pick<typeof invoiceLines.$inferSelect, "unitPriceInclCents">;
/** Whether the prices were typed with VAT included. */
export const inclPrices = (lines: StoredLine[]) =>
  lines.length > 0 && lines.every((l) => l.unitPriceInclCents !== null);

/** Lines as the form edits them. Ids are kept so that hours stay linked. */
export const lineDefaults = (
  lines: Pick<
    typeof invoiceLines.$inferSelect,
    | "id"
    | "serviceId"
    | "description"
    | "quantity"
    | "unitPriceCents"
    | "unitPriceInclCents"
    | "vatCode"
  >[],
) => {
  const incl = inclPrices(lines);
  return lines.map((l) => ({
    id: l.id,
    serviceId: l.serviceId ?? "",
    description: l.description,
    quantity: quantity(l.quantity),
    unitPriceCents: moneyInput(incl ? l.unitPriceInclCents : l.unitPriceCents),
    vatCode: l.vatCode,
  }));
};

/** A new document, already filled in when it starts from ?project= or ?customer=. */
export async function newDocumentDefaults(p: Params, brand: BrandFilter, toPayer: boolean) {
  const today = todayInAmsterdam();
  const names = await listTradeNames();
  let tradeName = names.find((n) => n.brand === brand) ?? names[0];
  const [row] = isUuid(p.project ?? "")
    ? await db
        .select({ project: projects, service: services })
        .from(projects)
        .leftJoin(services, eq(services.id, projects.serviceId))
        .where(and(eq(projects.id, p.project!), isNull(projects.deletedAt)))
    : [];
  const ref = row
    ? {
        customerContactId: row.project.customerContactId,
        customerOrganisationId: row.project.customerOrganisationId,
      }
    : p.customer && isCustomerRef(p.customer)
      ? customerRef(p.customer)
      : null;
  const party = ref
    ? await readParty(db, toPayer ? await billTo(db, ref) : ref).catch(() => null)
    : null;
  const brandId = row?.project.tradeNameId ?? party?.tradeNameId;
  tradeName = names.find((n) => n.id === brandId) ?? tradeName;
  const language = party?.language ?? "es";
  return {
    today,
    tradeNameId: tradeName?.id ?? "",
    customer: party ? customerKey(party) : "",
    language,
    projectId: row?.project.id ?? "",
    paymentTermsDays: String(tradeName?.paymentTermsDays ?? 14),
    notes: "",
    pricesIncludeVat: false,
    ...(row
      ? {
          lines: [
            {
              id: "",
              serviceId: row.service?.active ? row.service.id : "",
              description:
                (row.service && localText(row.service.name, language)) || row.project.name,
              quantity: "1",
              unitPriceCents: moneyInput(row.project.fixedPriceCents),
              vatCode: row.service?.vatCode ?? "standard_21",
            },
          ],
        }
      : {}),
  };
}
