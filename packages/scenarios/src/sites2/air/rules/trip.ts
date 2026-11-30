import type { AirRows, Direction, Trip } from "../types.js";
import { AirRefusal, isoOf, momentOf, momentOfIso } from "./clock.js";
import { cancellationProblem, refundOf } from "./cancel.js";
import { disruptedSegments, minutesUntil, operationOf } from "./status.js";

/** Where a trip is in its life, against the scenario's clock. */
export type TripState = "upcoming" | "in-progress" | "completed" | "cancelled";

export function tripState(rows: AirRows, trip: Trip): TripState {
  if (trip.status === "cancelled") return "cancelled";
  const now = momentOfIso(rows.clock.now);
  const last = trip.itineraries[trip.itineraries.length - 1]!;
  if (now >= momentOf(last.date, last.arrives)) return "completed";
  return minutesUntil(rows, trip.itineraries[0]!) > 0 ? "upcoming" : "in-progress";
}

export interface TripDisruption {
  direction: Direction;
  flightNumber: string;
  date: string;
  status: "cancelled" | "delayed";
  delayMinutes: number;
  reason: string;
}

/** The flights of a trip, still to leave, that are cancelled or badly delayed. */
export function disruptionsOf(rows: AirRows, trip: Trip): TripDisruption[] {
  if (trip.status === "cancelled") return [];
  return trip.itineraries
    .filter((it) => minutesUntil(rows, it) > 0)
    .flatMap((it) =>
      disruptedSegments(rows, it).map((s) => {
        const op = operationOf(rows, s.flightNumber, s.date)!;
        return { direction: it.direction, flightNumber: s.flightNumber, date: s.date, status: op.status, delayMinutes: op.delayMinutes, reason: op.reason };
      }),
    );
}

/** A trip as the site shows it: the booking, and what the clock and operations make of it now. */
export type TripView = Trip & {
  state: TripState;
  tripType: "one-way" | "round-trip";
  origin: string;
  destination: string;
  /** The first flight's date. */
  departureDate: string;
  /** Until when cancelling refunds everything: 24 hours after it was booked. */
  freeCancellationUntil: string;
  disruptions: TripDisruption[];
  /** What cancelling now would give back, or why it cannot be cancelled online. */
  cancellation: { allowed: true; method: "card" | "credit" | "none"; amount: number; rule: string } | { allowed: false; code: string; message: string };
};

export function tripView(rows: AirRows, trip: Trip): TripView {
  const first = trip.itineraries[0]!;
  const problem = cancellationProblem(rows, trip);
  const refund = problem ? null : refundOf(rows, trip);
  return {
    ...trip,
    state: tripState(rows, trip),
    tripType: trip.itineraries.length > 1 ? "round-trip" : "one-way",
    origin: first.origin,
    destination: first.destination,
    departureDate: first.date,
    freeCancellationUntil: isoOf(momentOfIso(trip.bookedAt) + rows.policy.freeCancellationHours * 60),
    disruptions: disruptionsOf(rows, trip),
    cancellation: refund ? { allowed: true, method: refund.method, amount: refund.amount, rule: refund.rule } : { allowed: false, code: (problem as AirRefusal).code, message: (problem as AirRefusal).message },
  };
}

/** Trips in the order an account lists them: those still to fly first, soonest first; then the rest, latest first. */
export function sortTrips(rows: AirRows, trips: readonly Trip[]): Trip[] {
  const ahead = (t: Trip) => tripState(rows, t) === "upcoming" || tripState(rows, t) === "in-progress";
  const when = (t: Trip) => momentOf(t.itineraries[0]!.date, t.itineraries[0]!.departs);
  return [...trips].sort((a, b) => Number(ahead(b)) - Number(ahead(a)) || (ahead(a) ? when(a) - when(b) : when(b) - when(a)) || a.id.localeCompare(b.id));
}
