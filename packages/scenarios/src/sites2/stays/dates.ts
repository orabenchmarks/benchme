import { addDays, isDate } from "../../stays.js";

export { addDays, isDate };

/** The longest stay the site takes, in nights. */
export const STAYS_MAX_NIGHTS = 28;
/** How far ahead a stay may start, in days from the world's today. */
export const STAYS_HORIZON_DAYS = 330;

const DAY_MS = 86_400_000;
const at = (date: string): number => Date.parse(`${date}T00:00:00Z`);

/** Whole days from `from` to `to`: negative when `to` is the earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((at(to) - at(from)) / DAY_MS);
}

/** The nights a stay occupies, by date: check-in up to the day before check-out. Empty when the dates are not a stay. */
export function stayNights(checkIn: string, checkOut: string): string[] {
  const count = daysBetween(checkIn, checkOut);
  return count > 0 ? Array.from({ length: count }, (_, i) => addDays(checkIn, i)) : [];
}

/** A Friday or Saturday night: the two a property's weekend rate applies to. */
export function isWeekendNight(date: string): boolean {
  const day = new Date(at(date)).getUTCDay();
  return day === 5 || day === 6;
}

/** Whether two stays share a night: [aIn, aOut) and [bIn, bOut). */
export function staysOverlap(aIn: string, aOut: string, bIn: string, bOut: string): boolean {
  return aIn < bOut && bIn < aOut;
}
