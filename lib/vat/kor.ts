export interface KorPeriod {
  enabled: boolean;
  since: string | null;
  until: string | null;
}
/** Whether the small-business scheme (KOR) applies on a date. No dates: always. */
export const korOn = (kor: KorPeriod, date: string) =>
  kor.enabled && (!kor.since || date >= kor.since) && (!kor.until || date <= kor.until);
