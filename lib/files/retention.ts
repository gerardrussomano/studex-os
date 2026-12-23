/** Records are kept until the end of the year plus the retention period. */
export const retainUntil = (date: string, years: number) =>
  new Date(Date.UTC(Number(date.slice(0, 4)) + years + 1, 0, 1));
