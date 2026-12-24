export const LAYERS = ["tasks", "calls", "reminders", "student", "finance", "tax"] as const;
/** What a new personal feed starts with. Calls are already in the shared Google calendar. */
export const FEED_LAYERS = LAYERS.filter((l) => l !== "calls");
export type Layer = (typeof LAYERS)[number];
export const isLayer = (v: string): v is Layer => (LAYERS as readonly string[]).includes(v);
/** "tasks,tax" → layers; empty/absent = all, "none" = none. */
export function parseLayers(v: string | undefined): Layer[] {
  if (v === "none") return [];
  const l = (v ?? "").split(",").filter(isLayer);
  return l.length ? l : [...LAYERS];
}
