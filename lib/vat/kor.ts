/** Whether the small-business scheme (KOR) applies on a date. */
export const korOn = (kor: { enabled: boolean; since?: string | null }, date: string) =>
  kor.enabled && (!kor.since || date >= kor.since);
