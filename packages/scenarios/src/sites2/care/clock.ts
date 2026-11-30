import { addDays, isDate } from "../../stays.js";
import { CARE_WEEKDAYS, type CareClock, type CarePolicy, type CareWeekday } from "./types.js";

export { addDays, isDate };

/**
 * Dates and times as the care site reads them. The six cities keep one clock, the world's: a time "HH:MM" on a date
 * is that moment on it, and "now" is the scenario's, never the wall's.
 */

const DAY_MS = 86_400_000;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const isTime = (s: string): boolean => TIME.test(s);

/** Minutes since midnight of "HH:MM". */
export function minutesOf(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

export function timeOf(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export const addMinutes = (time: string, minutes: number): string => timeOf(minutesOf(time) + minutes);

/** The moment a date and time name, in milliseconds. */
export const instantOf = (date: string, time: string): number => Date.parse(`${date}T${time}:00Z`);

/** Minutes from the clock's now to a date and time: negative once it has passed. */
export const minutesUntil = (clock: CareClock, date: string, time: string): number => (instantOf(date, time) - Date.parse(clock.now)) / 60_000;

/** The moment `hours` before a date and time, as an ISO string: when a window closes. */
export const hoursBefore = (date: string, time: string, hours: number): string => new Date(instantOf(date, time) - hours * 3_600_000).toISOString();

export function weekdayOf(date: string): CareWeekday {
  // getUTCDay counts from Sunday; the site's week starts on Monday.
  return CARE_WEEKDAYS[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7] as CareWeekday;
}

/** Whole days from `from` to `to`: negative when `to` is the earlier. */
export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** A person's age in whole years on a date: a birthday counts from the day itself. */
export function ageOn(birthDate: string, on: string): number {
  const years = Number(on.slice(0, 4)) - Number(birthDate.slice(0, 4));
  return on.slice(5) < birthDate.slice(5) ? years - 1 : years;
}

/** The first and last dates that can be booked: today and the days after it, `bookingWindowDays` in all. */
export function bookingWindow(clock: CareClock, policy: Pick<CarePolicy, "bookingWindowDays">): { first: string; last: string } {
  return { first: clock.today, last: addDays(clock.today, policy.bookingWindowDays - 1) };
}

/** Whether two spans of one day overlap: [aStart, aStart + aMinutes) and [bStart, bStart + bMinutes). */
export function spansOverlap(aStart: string, aMinutes: number, bStart: string, bMinutes: number): boolean {
  const a = minutesOf(aStart);
  const b = minutesOf(bStart);
  return a < b + bMinutes && b < a + aMinutes;
}

/** "$25.00": how a refusal or a policy page writes an amount. */
export const dollars = (amount: number): string => `$${amount.toFixed(2)}`;
