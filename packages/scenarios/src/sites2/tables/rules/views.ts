import type { Reservation, Restaurant, WaitlistEntry } from "../types.js";
import { TABLES_CLOCK, clockOf, minutesOf, type Clock } from "./clock.js";
import { cancellationOutcome, standingProblem, type CancellationOutcome } from "./cancellation.js";
import { areasOf, largestParty } from "./seating.js";
import { positionOf } from "./waitlist.js";

/**
 * What the site shows of its rows, through every door: the same shape a tool answers with, a REST route returns and
 * a page renders. Field names here are the contract with the corpus (docs/scenarios/cuj-v2-build.md, A site).
 */

/**
 * A restaurant as its own page shows it. The facts a listing prints as badges are fields (hours, dietary provision,
 * features, areas, set menus); what decides a booking is in `houseRules`, in the restaurant's words, as on the page.
 */
export type RestaurantView = Omit<Restaurant, "policy" | "turnTimes" | "serviceCharge" | "corkage" | "areas"> & {
  areas: { kind: string; name: string; largestTable: number; covered?: boolean; heated?: boolean; opensOn?: string; minParty?: number }[];
};

export function restaurantView(r: Restaurant): RestaurantView {
  const { policy: _policy, turnTimes: _turnTimes, serviceCharge: _serviceCharge, corkage: _corkage, areas: _areas, ...shown } = r;
  return {
    ...shown,
    areas: areasOf(r).map((a) => ({
      kind: a.kind,
      name: a.name,
      largestTable: largestParty(a),
      ...(a.covered !== undefined ? { covered: a.covered } : {}),
      ...(a.heated !== undefined ? { heated: a.heated } : {}),
      ...(a.opensOn ? { opensOn: a.opensOn } : {}),
      ...(a.minParty ? { minParty: a.minParty } : {}),
    })),
  };
}

/** A reservation as its owner reads it: the row, the restaurant's name, when the table ends, and what cancelling now would do. */
export type ReservationView = Reservation & {
  restaurantName: string;
  until: string;
  /** For a reservation that still stands: what cancelling now gives back and keeps. Null once it is past or cancelled. */
  cancellation: CancellationOutcome | null;
};

export function reservationView(reservation: Reservation, restaurant: Restaurant, clock: Clock = TABLES_CLOCK): ReservationView {
  return {
    ...reservation,
    restaurantName: restaurant.name,
    until: clockOf(minutesOf(reservation.time) + reservation.minutes),
    cancellation: standingProblem(reservation, clock) ? null : cancellationOutcome(restaurant, reservation, clock),
  };
}

/** A waitlist entry as its owner reads it, with its place in line (1 is next; null once it has left the line). */
export type WaitlistView = Omit<WaitlistEntry, "seq" | "email"> & { email: string; restaurantName: string; position: number | null };

export function waitlistView(entry: WaitlistEntry & { email: string }, restaurant: Restaurant, line: readonly WaitlistEntry[]): WaitlistView {
  const { seq: _seq, ...shown } = entry;
  return { ...shown, restaurantName: restaurant.name, position: positionOf(line, entry) };
}
