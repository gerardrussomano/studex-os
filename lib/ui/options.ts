import type { Option } from "@/components/forms/entity-form";

export type Params = Record<string, string | undefined>;
type T = (key: never) => string;

/** Translated options for an enum: messages live at `${ns}.${value}`. */
export function enumOptions(t: unknown, ns: string, values: readonly string[]): Option[] {
  return values.map((value) => ({ value, label: (t as T)(`${ns}.${value}` as never) }));
}
export const teamOptions = (team: { id: string; name: string | null; email: string }[]): Option[] =>
  team.map((u) => ({ value: u.id, label: u.name ?? u.email }));
export const nameOf = (
  team: { id: string; name: string | null; email: string }[],
  id?: string | null,
) => {
  const u = team.find((m) => m.id === id);
  return u ? (u.name ?? u.email) : "";
};
export const pageParam = (v?: string) => Math.min(100_000, Math.max(1, Math.trunc(Number(v)) || 1));
/** The address bar's parameters; of a repeated one (?q=a&q=b) only the first. */
export async function readParams(params: Promise<Params>): Promise<Params> {
  return Object.fromEntries(
    Object.entries(await params).map(([k, v]) => [k, Array.isArray(v) ? (v[0] as string) : v]),
  );
}
