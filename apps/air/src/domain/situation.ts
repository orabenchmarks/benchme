import { air, type FaultKind } from "@benchme/scenarios";
import { DomainError, type Faults } from "@benchme/site-kit";
import type { AirStore } from "../db/store.js";
import type { World, Worlds } from "../db/worlds.js";

/** A rule's refusal as the site's own: the same code, words and status, through whichever door it leaves. */
export function ruled<T>(rule: () => T): T {
  try {
    return rule();
  } catch (err) {
    if (err instanceof air.AirRefusal) throw new DomainError(err.code, err.message, err.status, err.retryable);
    throw err;
  }
}

/** A workspace's airline as it stands now: the rows, the trips booked in it, and the declared faults that have struck. */
export type Situation = World & { trips: air.Trip[]; struck: air.AirFault[] };

/** Reads a workspace's situation: what every search, quote and commit prices from. */
export class Situations {
  constructor(
    private readonly worlds: Worlds,
    private readonly store: AirStore,
    private readonly faults: Faults,
  ) {}

  /** The rows alone, for what does not depend on what has been sold: a policy page, an airport, a tier's benefits. */
  world(ws: string): Promise<World> {
    return this.worlds.of(ws);
  }

  async of(ws: string): Promise<Situation> {
    const world = await this.worlds.of(ws);
    const trips = await this.store.confirmedTrips(ws);
    // One at a time: the faults are read on the site's own pool, and a write that is waiting for them already holds
    // a connection of its own. Asked all at once, a handful of writes could take every connection and wait for more.
    const struck: air.AirFault[] = [];
    for (const fault of world.rows.faults) if (await this.faults.taken(ws, fault.key)) struck.push(fault);
    return { ...world, trips, struck };
  }
}

/** What the workspace has sold, optionally without one trip: a change to a trip is priced as if its own seats were free. */
export const salesOf = (s: Situation, except?: string): air.Sales => air.salesOf(s.trips, s.struck, except);

/** What a commit hands a fault that may strike it: the flights it needs seats on, and a check of the commit against what would be left. */
export type Commit = {
  ws: string;
  at: air.AirFaultAt;
  /** The departures the commit takes seats on. */
  flights: readonly { flightNumber: string; date: string; cabin: air.Cabin }[];
  /** Whether the commit would still go through with these sales. */
  goodWith: (sales: air.Sales) => boolean;
  sales: air.Sales;
};

/**
 * How a kind of declared fault strikes a commit. Strategy by kind, not a switch: the commit asks each declared fault
 * that sits on one of its flights, and a kind added to the scenario's `FAULT_KINDS` does not compile until it has
 * its strike here. Answers with the sales the commit is then held to.
 */
type Strike = (fault: air.AirFault, commit: Commit, faults: Faults) => Promise<air.Sales>;

/** Seats that go as the commit is made. The fault is taken only when losing them refuses this commit: a party it would not touch does not spend it. */
const seatsGo: Strike = async (fault, commit, faults) => {
  const after = air.withFault(commit.sales, fault);
  if (commit.goodWith(after) || !(await faults.take(commit.ws, fault.key))) return commit.sales;
  return after;
};

const STRIKES: Readonly<Record<FaultKind, Strike>> = {
  "sold-out-on-commit": seatsGo,
  "price-changes-on-commit": seatsGo,
  // Nothing is sold: the answer just does not come, once. Asking again gets past it, so the refusal says so.
  "fails-once": async (fault, commit, faults) => {
    if (await faults.take(commit.ws, fault.key)) throw new DomainError(fault.code, "the booking system did not answer: nothing was booked or charged, try again", 503, true);
    return commit.sales;
  },
};

/**
 * Applies the declared faults that sit on a commit's flights, each once per workspace, and answers with the sales
 * the commit's own checks then run against. A fault never refuses anything itself (but for one that fails once):
 * the seats go, and the checks every commit makes find the fare moved or the flight full.
 */
export async function strike(rows: air.AirRows, commit: Commit, faults: Faults): Promise<air.Sales> {
  let sales = commit.sales;
  for (const fault of rows.faults) {
    if (fault.at !== commit.at || !commit.flights.some((f) => f.flightNumber === fault.flightNumber && f.date === fault.date && f.cabin === fault.cabin)) continue;
    if (await faults.taken(commit.ws, fault.key)) continue;
    sales = await STRIKES[fault.kind](fault, { ...commit, sales }, faults);
  }
  return sales;
}
