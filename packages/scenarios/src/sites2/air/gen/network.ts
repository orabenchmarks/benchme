import { shuffle, type Rng } from "../../../prng.js";
import type { World } from "../../../cuj-v2/world.js";
import type { Aircraft, AircraftSeat, Airport, Cabin, SeatKind, SeatPosition } from "../types.js";

/**
 * The shape of the network, the same at every seed: where the hub is, which pairs of cities have a nonstop, how
 * often each route is flown and on what. A table and not a draw, so the situations the journeys need (a pair with
 * both a nonstop and a connection, a city with no flights on a weekday, a route busy enough to fill two pages of
 * results) are there whatever the seed. The seed moves the times, the loads and the people.
 */

/** What the airline adds to the world's cities: where the hub is, which airports have a lounge, what each charges to leave from. */
const AIRPORT_FACTS: Readonly<Record<string, { name: string; hub: boolean; lounge: boolean; departureFee: number }>> = {
  VLM: { name: "Velmora International", hub: true, lounge: true, departureFee: 18.4 },
  OST: { name: "Ostrand Harbour", hub: false, lounge: true, departureFee: 12.6 },
  QLH: { name: "Quillhaven Fenwater", hub: false, lounge: false, departureFee: 11.2 },
  BNM: { name: "Brenmoor Heathgate", hub: false, lounge: false, departureFee: 9.8 },
  TSL: { name: "Tessalind Northbank", hub: false, lounge: true, departureFee: 14.9 },
  KRW: { name: "Karrow Stonebridge", hub: false, lounge: false, departureFee: 10.5 },
};

export function airportsOf(world: World): Airport[] {
  return world.cities.map((c) => {
    const facts = AIRPORT_FACTS[c.code];
    if (!facts) throw new Error(`the airline has no airport for ${c.name} (${c.code})`);
    return { code: c.code, name: `${facts.name} Airport`, city: c.name, hub: facts.hub, lounge: facts.lounge, departureFee: facts.departureFee };
  });
}

export interface RoutePlan {
  a: string;
  b: string;
  /** Block time, either way. */
  minutes: number;
  /** Flights a day, each way. */
  daily: number;
  aircraft: string;
  /** The hundred its flight numbers are in: TM1xx. */
  series: number;
  /** The weekdays it is flown, 1 (Monday) to 7 (Sunday); every day when absent. */
  days?: readonly number[];
  /** A nonstop between two cities that are not the hub, priced above the sum of its parts' distance. */
  pointToPoint?: boolean;
}

export const HUB = "VLM";

/**
 * Five routes from the hub, so every pair of other cities connects through it, and three nonstops that skip it: on
 * those three pairs a traveller chooses between a nonstop and a connection. Brenmoor has no flights on Saturdays.
 */
export const ROUTES: readonly RoutePlan[] = [
  { a: "VLM", b: "OST", minutes: 55, daily: 9, aircraft: "C180", series: 100 },
  { a: "VLM", b: "QLH", minutes: 70, daily: 4, aircraft: "L90", series: 200 },
  { a: "VLM", b: "BNM", minutes: 50, daily: 3, aircraft: "L90", series: 300, days: [1, 2, 3, 4, 5, 7] },
  { a: "VLM", b: "TSL", minutes: 85, daily: 9, aircraft: "C180", series: 400 },
  { a: "VLM", b: "KRW", minutes: 100, daily: 4, aircraft: "C180", series: 500 },
  { a: "OST", b: "QLH", minutes: 65, daily: 2, aircraft: "L90", series: 600, pointToPoint: true },
  { a: "TSL", b: "KRW", minutes: 60, daily: 2, aircraft: "L90", series: 700, pointToPoint: true },
  { a: "OST", b: "TSL", minutes: 115, daily: 2, aircraft: "L90", series: 800, pointToPoint: true, days: [1, 3, 5, 7] },
];

/** The pairs with both a nonstop and a connection. */
export const BOTH_WAYS: readonly (readonly [string, string])[] = ROUTES.filter((r) => r.pointToPoint).map((r) => [r.a, r.b] as const);

interface CabinLayout {
  cabin: Cabin;
  rows: readonly [number, number];
  /** Letters across, with "|" for the aisle: "AC|DF". */
  across: string;
  /** Rows that are not the cabin's plain seats. */
  kinds: Readonly<Record<number, SeatKind>>;
}

interface AircraftPlan {
  type: string;
  name: string;
  cabins: readonly CabinLayout[];
  blocked: readonly string[];
}

const AIRCRAFT_PLANS: readonly AircraftPlan[] = [
  {
    type: "L90",
    name: "Linnet 90",
    cabins: [
      { cabin: "business", rows: [1, 2], across: "A|CD", kinds: {} },
      { cabin: "economy", rows: [4, 19], across: "AC|DF", kinds: { 4: "bassinet", 5: "extra-legroom", 6: "extra-legroom", 11: "exit" } },
    ],
    blocked: ["19D", "19F"],
  },
  {
    type: "C180",
    name: "Curlew 180",
    cabins: [
      { cabin: "business", rows: [1, 3], across: "AC|DF", kinds: {} },
      { cabin: "economy", rows: [6, 30], across: "ABC|DEF", kinds: { 6: "bassinet", 7: "extra-legroom", 8: "extra-legroom", 9: "extra-legroom", 16: "exit", 17: "exit" } },
    ],
    blocked: ["30D", "30E", "30F"],
  },
];

/** Where a letter sits in its block: at the window, on the aisle, or between. */
function positionOf(across: string, letter: string): SeatPosition {
  const blocks = across.split("|");
  const block = blocks.find((b) => b.includes(letter)) ?? "";
  const side = blocks.indexOf(block) === 0 ? "left" : "right";
  const at = block.indexOf(letter);
  const windowAt = side === "left" ? 0 : block.length - 1;
  const aisleAt = side === "left" ? block.length - 1 : 0;
  // A block of one seat is at the window and on the aisle; the window is what a traveller asks for.
  return at === windowAt ? "window" : at === aisleAt ? "aisle" : "middle";
}

function seatsOf(plan: AircraftPlan): AircraftSeat[] {
  return plan.cabins.flatMap((layout) => {
    const letters = layout.across.replace("|", "").split("");
    const out: AircraftSeat[] = [];
    for (let row = layout.rows[0]; row <= layout.rows[1]; row++) {
      for (const letter of letters) {
        const seat = `${row}${letter}`;
        out.push({ seat, row, letter, cabin: layout.cabin, kind: layout.kinds[row] ?? (layout.cabin === "business" ? "business" : "standard"), position: positionOf(layout.across, letter), blocked: plan.blocked.includes(seat) });
      }
    }
    return out;
  });
}

/** The fleet, each type with the order its cabins fill in: plain seats first, then the ones that cost extra, each in the seed's own order. */
export function fleetOf(rng: Rng): Aircraft[] {
  return AIRCRAFT_PLANS.map((plan) => {
    const seats = seatsOf(plan);
    const order = (cabin: Cabin) => {
      const sold = seats.filter((s) => s.cabin === cabin && !s.blocked);
      const plain = (s: AircraftSeat) => s.kind === "standard" || s.kind === "business";
      return [...shuffle(rng, sold.filter(plain)), ...shuffle(rng, sold.filter((s) => !plain(s)))].map((s) => s.seat);
    };
    return { type: plan.type, name: plan.name, seats, fillOrder: { economy: order("economy"), business: order("business") } };
  });
}
