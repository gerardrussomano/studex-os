import "server-only";
import { getBrandFilter } from "@/lib/brand-filter";
import { listTradeNames } from "@/lib/company";
import { DOC_LOCALES } from "@/lib/crm/constants";
import type { Params } from "@/lib/ui/options";
import type { SendTarget } from "./customer";

/** The brand and language of a new email: as chosen, else the customer's own. */
export async function sendDefaults(p: Params, target: SendTarget | null) {
  const [names, filter] = await Promise.all([listTradeNames(), getBrandFilter()]);
  const tradeName =
    names.find((n) => n.id === p.brand) ??
    names.find((n) => n.id === target?.tradeNameId) ??
    names.find((n) => n.brand === filter) ??
    names[0];
  const language = DOC_LOCALES.find((l) => l === p.lang) ?? target?.language ?? "es";
  return { names, tradeName, language };
}
