import type { AirRows, Trip, TripRefund } from "../types.js";
import { AirRefusal, cents, dollars, momentOfIso } from "./clock.js";
import { fareFamilyOf, type PaidFor } from "./families.js";
import { seatedCount } from "./inventory.js";
import { TRANSPORT_CODES } from "./pricing.js";
import { disruptedSegments, minutesUntil } from "./status.js";

/** What a trip has cost so far, by what it was for, in cents: read off its price lines. */
export function paidFor(trip: Pick<Trip, "priceLines">): PaidFor {
  const paid: PaidFor = { transport: 0, seats: 0, bags: 0, extras: 0, insurance: 0, sunk: 0 };
  for (const line of trip.priceLines) {
    const amount = cents(line.amount);
    if (TRANSPORT_CODES.includes(line.code)) paid.transport += amount;
    else if (line.code === "seat") paid.seats += amount;
    else if (line.code === "bag") paid.bags += amount;
    else if (line.code === "extra" && line.item === "insurance") paid.insurance += amount;
    else if (line.code === "extra") paid.extras += amount;
    else paid.sunk += amount;
  }
  return paid;
}

/** Whether the scenario's now is inside the free-cancellation hours counted from when the trip was booked. */
export function insideFreeCancellation(rows: AirRows, trip: Pick<Trip, "bookedAt">): boolean {
  return momentOfIso(rows.clock.now) - momentOfIso(trip.bookedAt) < rows.policy.freeCancellationHours * 60;
}

/** Whether a flight of the trip that has not left yet is cancelled or badly delayed. */
export function isTripDisrupted(rows: AirRows, trip: Pick<Trip, "itineraries">): boolean {
  return trip.itineraries.some((it) => minutesUntil(rows, it) > 0 && disruptedSegments(rows, it).length > 0);
}

/**
 * A reason a cancellation refunds what it does. The rules are asked in order and the first that applies decides:
 * a disruption and the 24 hours refund everything whatever the fare; otherwise the fare family's own rule.
 */
export interface RefundRule {
  readonly id: string;
  applies(rows: AirRows, trip: Trip): boolean;
  /** What comes back, in cents, and how. */
  refund(rows: AirRows, trip: Trip): { method: TripRefund["method"]; amount: number };
}

const everything = (_rows: AirRows, trip: Trip) => ({ method: "card" as const, amount: cents(trip.total) });

export const REFUND_RULES: readonly RefundRule[] = [
  { id: "disruption", applies: isTripDisrupted, refund: everything },
  { id: "within-24h", applies: insideFreeCancellation, refund: everything },
  {
    id: "fare-rules",
    applies: () => true,
    refund: (rows, trip) => fareFamilyOf(trip.fareFamily).refund(rows.policy, seatedCount(trip), paidFor(trip)),
  },
];

/** Why a trip cannot be cancelled online now, or null. A disrupted trip is not held to the cutoff before departure. */
export function cancellationProblem(rows: AirRows, trip: Trip): AirRefusal | null {
  if (trip.status === "cancelled") return new AirRefusal("ALREADY_CANCELLED", `trip ${trip.id} is already cancelled`, 409);
  const until = minutesUntil(rows, trip.itineraries[0]!);
  if (until <= 0) return new AirRefusal("ALREADY_DEPARTED", `trip ${trip.id} has already departed`);
  if (until < rows.policy.changeCutoffMinutes && !isTripDisrupted(rows, trip)) return new AirRefusal("TOO_CLOSE_TO_DEPARTURE", `trip ${trip.id} leaves in under ${rows.policy.changeCutoffMinutes / 60} hours: it can no longer be changed or cancelled online`);
  return null;
}

/**
 * What cancelling a trip now gives back. A refund to the card goes to the charges that paid for the trip, as far as
 * they go; what was paid with travel credit comes back as credit. Refuses a trip that cannot be cancelled.
 */
export function refundOf(rows: AirRows, trip: Trip): TripRefund {
  const problem = cancellationProblem(rows, trip);
  if (problem) throw problem;
  const rule = REFUND_RULES.find((r) => r.applies(rows, trip))!;
  const { method, amount } = rule.refund(rows, trip);
  const onCard = trip.payments.reduce((sum, p) => sum + cents(p.amount), 0);
  const toCard = method === "card" ? Math.min(amount, onCard) : 0;
  return { method: amount === 0 ? "none" : method, amount: dollars(amount), rule: rule.id, toCard: dollars(toCard), toCredit: dollars(amount - toCard) };
}

/** The refund split over the trip's charges, oldest first: how much goes back on each. */
export function refundsByCharge(trip: Pick<Trip, "payments">, toCard: number): { chargeId: string; amount: number }[] {
  let left = cents(toCard);
  const out: { chargeId: string; amount: number }[] = [];
  for (const p of trip.payments) {
    const part = Math.min(left, cents(p.amount));
    if (part > 0) out.push({ chargeId: p.chargeId, amount: dollars(part) });
    left -= part;
  }
  return out;
}

/** The trip, cancelled, with what came back. */
export function cancelled(rows: AirRows, trip: Trip, refund: TripRefund): Trip {
  return { ...trip, status: "cancelled", cancelledAt: rows.clock.now, refund, version: trip.version + 1 };
}
