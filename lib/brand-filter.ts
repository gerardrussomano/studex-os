import "server-only";
import { cookies } from "next/headers";

export type BrandFilter = "all" | "studex" | "faro";
export const BRAND_FILTER_COOKIE = "studex_brand_filter";

export async function getBrandFilter(): Promise<BrandFilter> {
  const v = (await cookies()).get(BRAND_FILTER_COOKIE)?.value;
  return v === "studex" || v === "faro" ? v : "all";
}
