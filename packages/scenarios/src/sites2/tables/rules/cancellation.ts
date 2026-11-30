import { usd } from "../../../cuj-v2/world.js";
import type { Reservation, Restaurant } from "../types.js";
import { TABLES_CLOCK, hoursBefore, hoursUntil, problem, type Clock, type Problem } from "./clock.js";
import { windowHours, type Offer } from "./offer.js";

/** Whether a reservation is still to come and still stands: the only kind that can be changed or cancelled. */
export function standingProblem(reservation: Reservation, clock: Clock = TABLES_CLOCK): Problem | null {
  if (reservation.status === "cancelled") return problem("ALREADY_CANCELLED", `reservation ${reservation.id} is already cancelled`, 409);
  if (reservation.status !== "confirmed" || hoursUntil(reservation.date, reservation.time, clock) <= 0) return problem("ALREADY_PAST", `reservation ${reservation.id} has already taken place`, 409);
  return null;
}

/**
 * Whether a reservation is inside its cancellation window: fewer hours to go than the restaurant (or the set menu)
 * asks. At exactly that many hours it is still outside: "free until 24 hours before" includes the 24th hour.
 */
export function insideWindow(restaurant: Restaurant, reservation: Pick<Reservation, "date" | "time" | "menuId">, clock: Clock = TABLES_CLOCK): boolean {
  return hoursUntil(reservation.date, reservation.time, clock) < windowHours(restaurant, reservation.menuId);
}

/** What cancelling now would do: everything paid comes back outside the window, and none of it inside. */
export interface CancellationOutcome {
  freeUntil: string;
  insideWindow: boolean;
  refund: number;
  kept: number;
}
export function cancellationOutcome(restaurant: Restaurant, reservation: Reservation, clock: Clock = TABLES_CLOCK): CancellationOutcome {
  const inside = insideWindow(restaurant, reservation, clock);
  return {
    freeUntil: hoursBefore(reservation.date, reservation.time, windowHours(restaurant, reservation.menuId)),
    insideWindow: inside,
    refund: inside ? 0 : usd(reservation.paid),
    kept: inside ? usd(reservation.paid) : 0,
  };
}

/** What moving a reservation to an offer costs: more to pay, some to get back, or neither. */
export interface ChangeTerms {
  /** What the changed booking must carry (its deposit, or its menu's prepayment). */
  due: number;
  /** Already held by the restaurant. */
  paid: number;
  toPay: number;
  toRefund: number;
  /** Paid, no longer due, and not given back: a change made inside the window. */
  kept: number;
}

/** Whether an offer is the reservation as it already is. */
export const sameTable = (r: Reservation, o: Offer): boolean => r.date === o.date && r.time === o.time && r.partySize === o.partySize && r.children === o.children && r.area === o.area && r.menuId === o.menuId && r.pairing === o.pairing;

/**
 * The terms of changing a reservation to an offer, or why it cannot be. Outside the cancellation window the money
 * follows the booking: what is newly due is paid, what is no longer due comes back. Inside it the restaurant's own
 * policy decides: no change at all, or a change with nothing given back.
 */
export function changeTerms(restaurant: Restaurant, reservation: Reservation, offer: Offer, clock: Clock = TABLES_CLOCK): { ok: true; terms: ChangeTerms } | { ok: false; problem: Problem } {
  const refuse = (p: Problem) => ({ ok: false as const, problem: p });
  const standing = standingProblem(reservation, clock);
  if (standing) return refuse(standing);
  if (sameTable(reservation, offer)) return refuse(problem("NO_CHANGE", "that is the reservation as it already is"));
  const inside = insideWindow(restaurant, reservation, clock);
  if (inside && restaurant.policy.changes.insideWindow === "refused") {
    return refuse(problem("CHANGE_WINDOW_CLOSED", `${restaurant.name} changes a booking up to ${windowHours(restaurant, reservation.menuId)} hours before the table, and this one is closer than that`, 409));
  }
  const paid = usd(reservation.paid);
  const toPay = usd(Math.max(0, offer.dueNow - paid));
  const over = usd(Math.max(0, paid - offer.dueNow));
  return { ok: true, terms: { due: offer.dueNow, paid, toPay, toRefund: inside ? 0 : over, kept: inside ? over : 0 } };
}
