import { isoOf, momentOfIso } from "./rules/clock.js";
import type { AirRows, Cabin, Operation } from "./types.js";

/**
 * The rows with one thing different, for a test that varies one thing: another moment on the clock, another count
 * of seats sold on one departure, another line from operations. Each answers with new rows and leaves the ones it
 * was given as they were, so a case cannot leak into the next.
 */

/** The same rows `minutes` later (or earlier, when negative) on the scenario's clock. */
export function atClock(rows: AirRows, minutes: number): AirRows {
  const now = isoOf(momentOfIso(rows.clock.now) + minutes);
  return { ...rows, clock: { today: now.slice(0, 10), now } };
}

/** The same rows with a departure's cabin sold to `sold` seats. */
export function withSold(rows: AirRows, flightNumber: string, date: string, sold: number, cabin: Cabin = "economy"): AirRows {
  return { ...rows, departures: rows.departures.map((d) => (d.flightNumber === flightNumber && d.date === date ? { ...d, sold: { ...d.sold, [cabin]: sold } } : d)) };
}

/** The same rows with operations saying this about a departure, in place of whatever they said. */
export function withOperation(rows: AirRows, operation: Operation): AirRows {
  return { ...rows, operations: [...rows.operations.filter((o) => !(o.flightNumber === operation.flightNumber && o.date === operation.date)), operation] };
}

/** The same rows with nothing from operations about a departure: it runs on time. */
export function onTime(rows: AirRows, flightNumber: string, date: string): AirRows {
  return { ...rows, operations: rows.operations.filter((o) => !(o.flightNumber === flightNumber && o.date === date)) };
}
