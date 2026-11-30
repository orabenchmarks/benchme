/**
 * Time and money, as the airline's rules count them. Every "now" a rule reads is the scenario's clock, handed in from
 * the rows; nothing here asks the wall clock. The six cities share one clock, so a date and a time are an instant.
 */

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const MINUTE = 60_000;

export function isDate(s: string): boolean {
  if (!DATE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export const isTime = (s: string): boolean => TIME.test(s);

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whole days from `from` to `to`: negative when `to` is earlier. */
export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / (24 * 60 * MINUTE));

/** 1 (Monday) to 7 (Sunday). */
export function weekdayOf(date: string): number {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

export const minutesOf = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const timeOf = (minutes: number): string => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** A date and a time as minutes since the epoch: what two moments are compared by. */
export const momentOf = (date: string, time: string): number => Date.parse(`${date}T${time}:00Z`) / MINUTE;
/** An ISO instant (the scenario's `now`, a trip's `bookedAt`) on the same scale. */
export const momentOfIso = (iso: string): number => Math.floor(Date.parse(iso) / MINUTE);
export const isoOf = (moment: number): string => new Date(moment * MINUTE).toISOString().replace(".000Z", "Z");

/** Full years lived on `onDate` by someone born on `birthDate`. */
export function ageOn(birthDate: string, onDate: string): number {
  const years = Number(onDate.slice(0, 4)) - Number(birthDate.slice(0, 4));
  return onDate.slice(5) < birthDate.slice(5) ? years - 1 : years;
}

/** Dollars as whole cents: sums are made in cents, so 0.1 + 0.2 is 30. */
export const cents = (dollars: number): number => Math.round(dollars * 100);
export const dollars = (cents: number): number => Math.round(cents) / 100;
/** A share of an amount of cents, rounded half up to the cent. */
export const share = (amountCents: number, rate: number): number => Math.round(amountCents * rate + 1e-9);

/**
 * A rule saying no: a reason code a caller can act on, the words, and the HTTP status the site answers with. Thrown
 * by the rules and turned into the site's refusal by the app; the corpus tool reads the code.
 */
export class AirRefusal extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 422,
    /** Whether the very same request may work if made again: only a fault that happens once. */
    readonly retryable = false,
  ) {
    super(message);
    this.name = "AirRefusal";
  }
}

export const refuse = (code: string, message: string, status = 422): never => {
  throw new AirRefusal(code, message, status);
};
