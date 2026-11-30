import { int, type Rng } from "../../../prng.js";
import { AIRLINE } from "../policy.js";
import { addDays, daysBetween, minutesOf, timeOf, weekdayOf } from "../rules/clock.js";
import type { Aircraft, Cabin, Departure, Flight } from "../types.js";
import { ROUTES, type RoutePlan } from "./network.js";

/** How far back the schedule goes, for the personas' past trips, and how far ahead flights are sold. */
export const HISTORY_DAYS = 45;
export const WINDOW_DAYS = 120;

const FIRST_DEPARTURE = minutesOf("06:05");
/** The latest any flight lands: late enough for an evening bank, early enough that a delay stays inside the day. */
const LAST_ARRIVAL = minutesOf("22:40");
const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];

const fiveMinutes = (minutes: number) => Math.round(minutes / 5) * 5;

/** A route's departure times one way: spread over the day, each moved a little by the seed, never two within 40 minutes. */
function departureTimes(rng: Rng, route: RoutePlan, shift: number): number[] {
  // Two flights a day are a morning one and a late-afternoon one, not the first and the last of the day.
  if (route.daily === 2) return [minutesOf("07:20"), minutesOf("17:30")].map((at) => at + shift + int(rng, -6, 6) * 5);
  const last = LAST_ARRIVAL - route.minutes;
  const first = FIRST_DEPARTURE + shift;
  const step = route.daily > 1 ? (last - first) / (route.daily - 1) : 0;
  const times: number[] = [];
  for (let i = 0; i < route.daily; i++) {
    const jitter = int(rng, -4, 4) * 5;
    const at = Math.min(last, Math.max(first, fiveMinutes(first + i * step + jitter)));
    times.push(times.length > 0 ? Math.max(at, times[times.length - 1]! + 40) : at);
  }
  return times;
}

/**
 * The flights: for each route, `daily` flights each way, numbered in the route's hundred (odd out, even back). The
 * base fare follows the block time; a nonstop that skips the hub is priced half as much again, which is what lets a
 * connection undercut it on some days.
 */
export function flightsOf(rng: Rng): Flight[] {
  const flights: Flight[] = [];
  for (const route of ROUTES) {
    const economy = Math.round((38 + 0.95 * route.minutes) * (route.pointToPoint ? 1.5 : 1));
    const baseFare = { economy, business: Math.round(economy * 2.4) };
    for (const [way, [origin, destination]] of ([[route.a, route.b], [route.b, route.a]] as const).entries()) {
      // The way back starts a little later, so the two directions are not mirror images of each other.
      for (const [i, departs] of departureTimes(rng, route, way * 25).entries()) {
        flights.push({
          flightNumber: `${AIRLINE.code}${route.series + i * 2 + 1 + way}`,
          origin,
          destination,
          departs: timeOf(departs),
          arrives: timeOf(departs + route.minutes),
          durationMinutes: route.minutes,
          aircraft: route.aircraft,
          days: [...(route.days ?? EVERY_DAY)],
          baseFare,
        });
      }
    }
  }
  return flights;
}

/** How full a weekday and an hour make a flight, before the seed's own noise. */
const WEEKDAY_LOAD = [0, 0.62, 0.5, 0.52, 0.64, 0.82, 0.48, 0.78];
function hourLoad(departs: string): number {
  const at = minutesOf(departs);
  if (at < minutesOf("07:30")) return 0.9;
  if (at < minutesOf("09:30")) return 1.15;
  if (at < minutesOf("16:30")) return 0.9;
  if (at < minutesOf("19:30")) return 1.15;
  return 0.85;
}
/** Flights fill as their day comes nearer. */
function nearnessLoad(daysOut: number): number {
  if (daysOut < 3) return 0.18;
  if (daysOut < 7) return 0.1;
  if (daysOut < 21) return 0;
  if (daysOut < 60) return -0.08;
  return -0.2;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/**
 * Every flight on every day it runs, from `HISTORY_DAYS` before today to the end of the window, with how many seats
 * are already sold: by the weekday, the hour, how near the day is, and the seed. About one departure in fifty is sold
 * out in economy. `skipped` are dates a flight does not run although its weekday says it would.
 */
export function departuresOf(rng: Rng, flights: readonly Flight[], aircraft: readonly Aircraft[], today: string, skipped: ReadonlySet<string>): Departure[] {
  const capacity = new Map(aircraft.map((a) => [a.type, { economy: a.fillOrder.economy.length, business: a.fillOrder.business.length }]));
  const departures: Departure[] = [];
  const first = addDays(today, -HISTORY_DAYS);
  // The calendar once, not once a flight: every flight walks the same days.
  const days = Array.from({ length: HISTORY_DAYS + WINDOW_DAYS }, (_, d) => {
    const date = addDays(first, d);
    return { date, weekday: weekdayOf(date), near: nearnessLoad(Math.max(0, daysBetween(today, date))) };
  });
  for (const flight of flights) {
    const seats = capacity.get(flight.aircraft)!;
    const hour = hourLoad(flight.departs);
    for (const { date, weekday, near } of days) {
      // Drawn for every date, run or not, so a flight's loads do not move when another day is skipped.
      const noise = { economy: rng(), business: rng(), full: rng(), offset: int(rng, 0, 999) };
      if (!flight.days.includes(weekday) || skipped.has(`${flight.flightNumber}@${date}`)) continue;
      const load = WEEKDAY_LOAD[weekday]! * hour + near;
      const sold = (cabin: Cabin, ease: number, draw: number) => clamp(Math.round((load - ease + (draw - 0.5) * 0.3) * seats[cabin]), 0, seats[cabin] - 3);
      departures.push({
        flightNumber: flight.flightNumber,
        date,
        sold: { economy: noise.full < 0.02 ? seats.economy : sold("economy", 0, noise.economy), business: clamp(Math.round((load - 0.2 + (noise.business - 0.5) * 0.5) * seats.business), 0, seats.business) },
        fillOffset: noise.offset,
      });
    }
  }
  return departures;
}

/**
 * Dates a flight is taken off the schedule: up to two a flight, after the first week (so the days a journey is most
 * likely to be about keep their whole schedule), plus the days the generator plants a route with no service at all.
 */
export function skippedDates(rng: Rng, flights: readonly Flight[], today: string): Set<string> {
  const skipped = new Set<string>();
  for (const flight of flights) {
    for (let n = int(rng, 0, 2); n > 0; n--) skipped.add(`${flight.flightNumber}@${addDays(today, int(rng, 8, WINDOW_DAYS - 1))}`);
  }
  return skipped;
}
