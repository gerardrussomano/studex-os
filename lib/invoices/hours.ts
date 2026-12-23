import { lineTotals } from "@/lib/vat";

/**
 * How hours become invoice lines: one per project and rate, with the hours
 * added up first and then written with three decimals. Pure and client-safe, so
 * the list to choose from shows the amount the invoice will have.
 */
export function groupHours<
  T extends {
    id: string;
    projectId: string | null;
    rateCents: number | null;
    durationMinutes: number;
  },
>(entries: T[]) {
  const groups = new Map<
    string,
    { projectId: string | null; rateCents: number | null; minutes: number; ids: string[] }
  >();
  for (const e of entries) {
    const key = `${e.projectId}|${e.rateCents}`;
    const g = groups.get(key) ?? {
      projectId: e.projectId,
      rateCents: e.rateCents,
      minutes: 0,
      ids: [],
    };
    g.minutes += e.durationMinutes;
    g.ids.push(e.id);
    groups.set(key, g);
  }
  return [...groups.values()].map((g) => {
    const hours = Math.round((g.minutes / 60) * 1000) / 1000;
    return { ...g, hours, cents: lineTotals(hours, g.rateCents ?? 0, 0).exclCents };
  });
}
