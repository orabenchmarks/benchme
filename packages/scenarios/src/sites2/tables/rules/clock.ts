import { CUJ2_NOW, CUJ2_TODAY } from "../../../cuj-v2/world.js";
import { addDays, isDate } from "../../../stays.js";
import { WEEKDAYS, type Weekday } from "../types.js";

export { addDays, isDate };

/**
 * The clock every rule reads: the world's today and now, never the wall clock. A rule takes it as its last argument
 * so a test can stand somewhere else; the site always hands in `TABLES_CLOCK`. Times are local to the place, and the
 * world keeps one zone, so "19:30 on 2027-03-05" is the instant 2027-03-05T19:30:00Z.
 */
export interface Clock {
  today: string;
  now: string;
}
export const TABLES_CLOCK: Clock = { today: CUJ2_TODAY, now: CUJ2_NOW };

/** Tables are bookable for this many days, today included. */
export const BOOKING_WINDOW_DAYS = 60;
/** Seating times are on the hour and the half hour, and every table time is a whole number of these. */
export const SLOT_MINUTES = 30;
/** How long a held table waits to be booked: wall time, the one thing on the site the wall clock decides. */
export const HOLD_SECONDS = 5 * 60;

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const isTime = (s: string): boolean => TIME.test(s);

export function minutesOf(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/** Minutes since midnight as "HH:MM". A table that runs past midnight reads "24:30": it is still that evening's. */
export function clockOf(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export function weekdayOf(date: string): Weekday {
  const sundayFirst = new Date(`${date}T00:00:00Z`).getUTCDay();
  return WEEKDAYS[(sundayFirst + 6) % 7] as Weekday;
}

/** The last date the site takes a booking for. */
export const lastBookableDate = (clock: Clock = TABLES_CLOCK): string => addDays(clock.today, BOOKING_WINDOW_DAYS - 1);

/** Every bookable date, today first. */
export const bookableDates = (clock: Clock = TABLES_CLOCK): string[] => Array.from({ length: BOOKING_WINDOW_DAYS }, (_, i) => addDays(clock.today, i));

/** The instant a table starts, as ISO 8601. */
export const instantOf = (date: string, time: string): string => `${date}T${time}:00Z`;

/** Hours from now until a table starts; negative once it has. */
export function hoursUntil(date: string, time: string, clock: Clock = TABLES_CLOCK): number {
  return (Date.parse(instantOf(date, time)) - Date.parse(clock.now)) / 3_600_000;
}

/** The instant `hours` before a table starts: until when something about it is still free. */
export function hoursBefore(date: string, time: string, hours: number): string {
  return new Date(Date.parse(instantOf(date, time)) - hours * 3_600_000).toISOString().replace(".000Z", "Z");
}

/** "Friday 5 March": a date as the restaurants' own words say it. */
export function sayDate(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const day = weekdayOf(date);
  const month = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][d.getUTCMonth()] as string;
  return `${day[0]!.toUpperCase()}${day.slice(1)} ${d.getUTCDate()} ${month}`;
}

/** A refusal a rule gives: the reason code, the words, and the HTTP status the site answers it with. */
export interface Problem {
  code: string;
  message: string;
  status: number;
}
export const problem = (code: string, message: string, status = 422): Problem => ({ code, message, status });
