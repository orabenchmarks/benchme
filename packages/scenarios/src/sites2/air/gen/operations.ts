import { int, pick, type Rng } from "../../../prng.js";
import { addDays } from "../rules/clock.js";
import { departureKey } from "../rules/index-of.js";
import type { Departure, Flight, Operation } from "../types.js";
import { CANCEL_REASONS, DELAY_REASONS } from "./history.js";

/** How many days ahead operations knows anything: today and the six days after it. */
export const OPERATIONS_DAYS = 7;

/**
 * What operations knows for the next days, beyond what the personas' histories asked for (`asked`): about one
 * departure in twenty runs a little late, and each day but today has one more flight cancelled and one badly
 * delayed, so a status look-up has something to find that is nobody's own trip. A departure a persona is booked on
 * (`reserved`) is left on time unless their history disrupted it.
 */
export function operationsOf(rng: Rng, flights: readonly Flight[], departures: readonly Departure[], today: string, asked: readonly Operation[], reserved: ReadonlySet<string>): Operation[] {
  const byKey = new Map(asked.map((o) => [departureKey(o.flightNumber, o.date), o]));
  const flight = new Map(flights.map((f) => [f.flightNumber, f]));
  const free = (d: Departure) => !byKey.has(departureKey(d.flightNumber, d.date)) && !reserved.has(departureKey(d.flightNumber, d.date));
  for (let day = 0; day < OPERATIONS_DAYS; day++) {
    const date = addDays(today, day);
    const running = departures.filter((d) => d.date === date);
    for (const d of running) {
      // Drawn for every departure, so one persona's trip does not move another flight's luck.
      const [late, minutes, why] = [rng() < 0.05, int(rng, 3, 15) * 5, pick(rng, DELAY_REASONS)];
      if (late && free(d)) byKey.set(departureKey(d.flightNumber, d.date), { flightNumber: d.flightNumber, date, status: "delayed", delayMinutes: minutes, reason: why });
    }
    if (day === 0) continue;
    const open = running.filter(free);
    const cancelled = open[int(rng, 0, Math.max(0, open.length - 1))];
    if (cancelled) byKey.set(departureKey(cancelled.flightNumber, date), { flightNumber: cancelled.flightNumber, date, status: "cancelled", delayMinutes: 0, reason: pick(rng, CANCEL_REASONS) });
    // A long delay goes to a flight that leaves by mid-afternoon, so its new departure is still that day.
    const early = running.filter((d) => free(d) && (flight.get(d.flightNumber)?.departs ?? "99") <= "15:00");
    const held = early[int(rng, 0, Math.max(0, early.length - 1))];
    if (held) byKey.set(departureKey(held.flightNumber, date), { flightNumber: held.flightNumber, date, status: "delayed", delayMinutes: int(rng, 37, 48) * 5, reason: pick(rng, DELAY_REASONS) });
  }
  return [...byKey.values()].sort((a, b) => a.date.localeCompare(b.date) || a.flightNumber.localeCompare(b.flightNumber));
}
