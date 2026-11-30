import { CUJ2_NOW, CUJ2_TODAY } from "../../cuj-v2/world.js";

/**
 * The store's calendar. Every rule that depends on "now" is handed the moment, and defaults to the world's clock
 * (Monday 1 March 2027, 09:00): never the wall clock. Times are the world's own, the same in every city.
 */
export const MARKET_TODAY = CUJ2_TODAY;
export const MARKET_NOW = CUJ2_NOW;

const DAY_MS = 86_400_000;
const at = (date: string): number => Date.parse(`${date}T00:00:00Z`);
const iso = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** The date of a moment ("2027-03-01T09:00:00Z" → "2027-03-01"). */
export const dateOf = (now: string): string => now.slice(0, 10);
/** The time of day of a moment, "HH:MM". */
export const timeOf = (now: string): string => now.slice(11, 16);

export const addDays = (date: string, days: number): string => iso(at(date) + days * DAY_MS);
/** Whole days from `from` to `to`: negative when `to` is earlier. */
export const daysBetween = (from: string, to: string): number => Math.round((at(to) - at(from)) / DAY_MS);

/** The same day of the month `months` later; the month's last day when it has no such day (31 January + 1 month is 28 February). */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return iso(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, last)));
}

/** Monday to Friday: the carrier and the warehouse keep no other days, and the world has no holidays. */
export const isBusinessDay = (date: string): boolean => {
  const day = new Date(at(date)).getUTCDay();
  return day !== 0 && day !== 6;
};

/** `date` itself when it is a business day, else the next one. */
export function businessDayOnOrAfter(date: string): string {
  let d = date;
  while (!isBusinessDay(d)) d = addDays(d, 1);
  return d;
}

/** The business day `n` business days after `date`: 1 after a Friday is the Monday. */
export function addBusinessDays(date: string, n: number): string {
  let d = businessDayOnOrAfter(date);
  for (let i = 0; i < n; i++) d = businessDayOnOrAfter(addDays(d, 1));
  return d;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;
/** "Thursday 4 March 2027": a date as the store writes it. */
export function longDate(date: string): string {
  const d = new Date(at(date));
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
