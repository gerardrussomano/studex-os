import { addDays, isoDate, isoWeekday } from "@/lib/dates";

/** Easter Sunday (Gregorian, Meeus/Jones/Butcher). */
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return isoDate(year, month, day);
}

/**
 * Dutch public holidays of a year, in date order. Good Friday and Liberation
 * Day are included on purpose: a reminder a day early is harmless, one that
 * lands on a day banks or advisers are closed is not. The rows are copied to
 * `public_holidays`, where they can be edited.
 */
export function dutchHolidays(year: number): { date: string; name: string }[] {
  const easter = easterSunday(year);
  const king = isoDate(year, 4, 27);
  return [
    { date: isoDate(year, 1, 1), name: "Nieuwjaarsdag" },
    { date: addDays(easter, -2), name: "Goede Vrijdag" },
    { date: easter, name: "Eerste paasdag" },
    { date: addDays(easter, 1), name: "Tweede paasdag" },
    { date: isoWeekday(king) === 7 ? addDays(king, -1) : king, name: "Koningsdag" },
    { date: isoDate(year, 5, 5), name: "Bevrijdingsdag" },
    { date: addDays(easter, 39), name: "Hemelvaartsdag" },
    { date: addDays(easter, 49), name: "Eerste pinksterdag" },
    { date: addDays(easter, 50), name: "Tweede pinksterdag" },
    { date: isoDate(year, 12, 25), name: "Eerste kerstdag" },
    { date: isoDate(year, 12, 26), name: "Tweede kerstdag" },
  ].sort((a, b) => a.date.localeCompare(b.date));
}

/** The date itself if it is a working day, otherwise the closest working day before it. */
export function previousWorkingDay(date: string, holidays: ReadonlySet<string>): string {
  let d = date;
  while (isoWeekday(d) > 5 || holidays.has(d)) d = addDays(d, -1);
  return d;
}
