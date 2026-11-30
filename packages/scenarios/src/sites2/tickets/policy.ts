import { CUJ2_NOW } from "../../cuj-v2/world.js";
import type { TicketsPolicy, TicketsShowing } from "./types.js";

/**
 * The numbers Orrowen's policies are made of. One place: the help pages are written from these (./help.ts), the
 * rules read them, and the rows carry them (`rows.policy`) so a page and a journey quote the same figure.
 */
export const TICKETS_POLICY: TicketsPolicy = {
  maxTickets: 8,
  holdMinutes: 8,
  bookingFee: { cinema: { perTicket: 1.5, cap: 6 }, live: { perTicket: 2.75, cap: 11 } },
  flexSupplement: 2,
  exchangeCutoffHours: 2,
  exchangeFeePerTicket: 2.5,
  flexRefundCutoffHours: 24,
  accessReleaseHours: 1,
  membership: { name: "Orrowen Reel Club", monthly: 9.99, freeExchangesPerMonth: 2 },
};

/** A refusal of the site's rules: a reason code a caller can act on, and the words. */
export interface TicketsProblem {
  code: string;
  message: string;
}
export const ticketsProblem = (code: string, message: string): TicketsProblem => ({ code, message });

const HOUR = 3_600_000;

/**
 * When a showing starts, in the world's time. Every city keeps the world's one clock, so a local "19:30" is the
 * same moment everywhere and the hours before it are plain arithmetic.
 */
export const ticketsStartMs = (showing: Pick<TicketsShowing, "date" | "time">): number => Date.parse(`${showing.date}T${showing.time}:00Z`);

/** Hours from `now` (the scenario's clock, never the wall clock) to the showing's start; negative once it has begun. */
export const ticketsHoursUntil = (showing: Pick<TicketsShowing, "date" | "time">, now: string = CUJ2_NOW): number => (ticketsStartMs(showing) - Date.parse(now)) / HOUR;

/** The moment `hours` before a showing starts, as the site states a deadline ("2027-03-05T17:30:00Z"). */
export const ticketsHoursBefore = (showing: Pick<TicketsShowing, "date" | "time">, hours: number): string => new Date(ticketsStartMs(showing) - hours * HOUR).toISOString().replace(".000Z", "Z");

/** Whether the showing has begun by `now`. */
export const ticketsHasStarted = (showing: Pick<TicketsShowing, "date" | "time">, now: string = CUJ2_NOW): boolean => ticketsHoursUntil(showing, now) <= 0;

/** "HH:MM" moved by a number of minutes, within the day. */
export function ticketsShiftTime(time: string, minutes: number): string {
  const [h, m] = time.split(":").map(Number) as [number, number];
  const t = Math.max(0, Math.min(23 * 60 + 59, h * 60 + m + minutes));
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

/** A date moved by a number of days. */
export function ticketsAddDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 0 for Sunday … 6 for Saturday. */
export const ticketsWeekday = (date: string): number => new Date(`${date}T00:00:00Z`).getUTCDay();
