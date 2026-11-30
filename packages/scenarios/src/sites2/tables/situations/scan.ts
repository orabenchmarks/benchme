import { TABLES_CLOCK, addDays, hoursUntil, type Clock } from "../rules/clock.js";
import { offerFor, type DayState, type Offer, type TableRequest } from "../rules/offer.js";
import { findTables, type DaySlots } from "../rules/slots.js";
import type { AreaKind, Block, Reservation, Restaurant, TablesRows } from "../types.js";

/**
 * The rows, indexed for looking situations up: what is taken at a restaurant on a date is found without reading
 * every block again. Every finder reads the rows through one of these and asks the site's own rules, so a situation
 * it reports is one the site will act out.
 */
export class Scan {
  private readonly blocks = new Map<string, Block[]>();
  private readonly booked = new Map<string, Reservation[]>();
  readonly restaurants: ReadonlyMap<string, Restaurant>;
  /** The restaurants a declared fault is about: left out of every situation that is not about a fault. */
  readonly faulty: ReadonlySet<string>;

  constructor(
    readonly rows: TablesRows,
    readonly clock: Clock = TABLES_CLOCK,
  ) {
    const put = <T extends { restaurantId: string; date: string }>(into: Map<string, T[]>, x: T) => {
      const key = `${x.restaurantId} ${x.date}`;
      const list = into.get(key);
      if (list) list.push(x);
      else into.set(key, [x]);
    };
    for (const b of rows.blocks) put(this.blocks, b);
    for (const r of rows.reservations) put(this.booked, r);
    this.restaurants = new Map(rows.restaurants.map((r) => [r.id, r]));
    this.faulty = new Set(rows.faults.map((f) => f.restaurantId));
  }

  /** The restaurants a situation may be about, in id order. */
  ordinary(): Restaurant[] {
    return this.rows.restaurants.filter((r) => !this.faulty.has(r.id));
  }

  restaurant(id: string): Restaurant {
    const r = this.restaurants.get(id);
    if (!r) throw new Error(`no restaurant ${id}`);
    return r;
  }

  /** What is taken at a restaurant on a date, as the workspace starts. */
  day(restaurantId: string, date: string): DayState {
    const key = `${restaurantId} ${date}`;
    return { blocks: this.blocks.get(key) ?? [], reservations: this.booked.get(key) ?? [] };
  }

  /** The date `offset` days from the world's today. */
  date(offset: number): string {
    return addDays(this.clock.today, offset);
  }

  /** The dates from `first` to `last` days out. */
  dates(first: number, last: number): string[] {
    return Array.from({ length: last - first + 1 }, (_, i) => this.date(first + i));
  }

  offer(r: Restaurant, ask: Partial<TableRequest> & Pick<TableRequest, "date" | "time" | "partySize">, except?: string): Offer | null {
    const request: TableRequest = { restaurantId: r.id, children: 0, area: "dining-room", menuId: null, pairing: false, ...ask };
    const offered = offerFor(r, request, this.day(r.id, ask.date), this.clock, except);
    return offered.ok ? offered.offer : null;
  }

  /** The reason code the site refuses a request with, or null when it offers a table. */
  refusal(r: Restaurant, ask: Partial<TableRequest> & Pick<TableRequest, "date" | "time" | "partySize">): string | null {
    const request: TableRequest = { restaurantId: r.id, children: 0, area: "dining-room", menuId: null, pairing: false, ...ask };
    const offered = offerFor(r, request, this.day(r.id, ask.date), this.clock);
    return offered.ok ? null : offered.problem.code;
  }

  /** The areas that have a table for the party at that time. */
  areasFree(r: Restaurant, ask: Pick<TableRequest, "date" | "time" | "partySize"> & { children?: number }): AreaKind[] {
    return r.areas.map((a) => a.kind).filter((area) => this.offer(r, { ...ask, area }) !== null);
  }

  slots(r: Restaurant, date: string, partySize: number, children = 0): DaySlots | null {
    const found = findTables(r, { date, partySize, children }, this.day(r.id, date), this.clock);
    return found.ok ? found.day : null;
  }

  /** A persona's bookings that still stand and are still to come. */
  upcoming(): Reservation[] {
    return this.rows.reservations.filter((b) => b.status === "confirmed" && hoursUntil(b.date, b.time, this.clock) > 0);
  }
}
