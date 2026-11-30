import type { AirRows, Operation, TripItinerary, TripSegment } from "../types.js";
import { minutesOf, momentOf, momentOfIso, timeOf } from "./clock.js";
import { departureKey, indexOf } from "./index-of.js";

export interface FlightStatus {
  flightNumber: string;
  date: string;
  origin: string;
  destination: string;
  scheduledDeparture: string;
  scheduledArrival: string;
  /** "on-time", "delayed", "cancelled" before it leaves; "departed" and "arrived" after. */
  status: "on-time" | "delayed" | "cancelled" | "departed" | "arrived";
  delayMinutes: number;
  /** Null for a cancelled flight. */
  estimatedDeparture: string | null;
  estimatedArrival: string | null;
  reason: string | null;
}

/** A time pushed back by a delay, kept inside the day: the latest flights leave early enough that a delay does not cross midnight. */
const later = (time: string, minutes: number): string => timeOf(Math.min(23 * 60 + 59, minutesOf(time) + minutes));

export const operationOf = (rows: AirRows, flightNumber: string, date: string): Operation | undefined => indexOf(rows).operation.get(departureKey(flightNumber, date));

/** How a flight is running on a date, against the scenario's clock. Null when it does not run that day. */
export function flightStatus(rows: AirRows, flightNumber: string, date: string): FlightStatus | null {
  const ix = indexOf(rows);
  const flight = ix.flight.get(flightNumber);
  if (!flight || !ix.departure.has(departureKey(flightNumber, date))) return null;
  const op = ix.operation.get(departureKey(flightNumber, date));
  const base = { flightNumber, date, origin: flight.origin, destination: flight.destination, scheduledDeparture: flight.departs, scheduledArrival: flight.arrives };
  if (op?.status === "cancelled") return { ...base, status: "cancelled", delayMinutes: 0, estimatedDeparture: null, estimatedArrival: null, reason: op.reason };
  const delay = op?.delayMinutes ?? 0;
  const [departure, arrival] = [later(flight.departs, delay), later(flight.arrives, delay)];
  const now = momentOfIso(rows.clock.now);
  const status = now >= momentOf(date, arrival) ? "arrived" : now >= momentOf(date, departure) ? "departed" : delay > 0 ? "delayed" : "on-time";
  return { ...base, status, delayMinutes: delay, estimatedDeparture: departure, estimatedArrival: arrival, reason: op?.reason ?? null };
}

/** Whether a flight is cancelled, or delayed long enough to count as a disruption: free rebooking or a full refund, whatever the fare. */
export function isDisrupted(rows: AirRows, segment: Pick<TripSegment, "flightNumber" | "date">): boolean {
  const op = operationOf(rows, segment.flightNumber, segment.date);
  return op !== undefined && (op.status === "cancelled" || op.delayMinutes >= rows.policy.badDelayMinutes);
}

/** When a flight leaves, or left: its scheduled time and any delay. A cancelled flight never leaves. */
export function departureMoment(rows: AirRows, segment: Pick<TripSegment, "flightNumber" | "date" | "departs">): number {
  const op = operationOf(rows, segment.flightNumber, segment.date);
  if (op?.status === "cancelled") return Number.POSITIVE_INFINITY;
  return momentOf(segment.date, segment.departs) + (op?.delayMinutes ?? 0);
}

/** Minutes from the scenario's now until a direction's first flight leaves; negative once it has. */
export function minutesUntil(rows: AirRows, itinerary: Pick<TripItinerary, "segments">): number {
  return departureMoment(rows, itinerary.segments[0]!) - momentOfIso(rows.clock.now);
}

/** The flights of a direction that are disrupted. */
export const disruptedSegments = (rows: AirRows, itinerary: Pick<TripItinerary, "segments">): TripSegment[] => itinerary.segments.filter((s) => isDisrupted(rows, s));
