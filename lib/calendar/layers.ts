export const LAYERS = ["tasks", "reminders", "student", "finance", "tax"] as const;
export type Layer = (typeof LAYERS)[number];
export const isLayer = (v: string): v is Layer => (LAYERS as readonly string[]).includes(v);
/** "tasks,tax" → layers; empty/absent = all, "none" = none. */
export function parseLayers(v: string | undefined): Layer[] {
  if (v === "none") return [];
  const l = (v ?? "").split(",").filter(isLayer);
  return l.length ? l : [...LAYERS];
}
