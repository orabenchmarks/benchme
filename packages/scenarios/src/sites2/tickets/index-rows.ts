import { CUJ2_TODAY } from "../../cuj-v2/world.js";
import { ticketsFreeExchangesLeft, type TicketsOrderFacts } from "./after-sale.js";
import type { TicketsHoldContext } from "./hold.js";
import type { TicketsOccupancy } from "./seating.js";
import type { TicketsEvent, TicketsOrder, TicketsRows, TicketsScreen, TicketsShowing, TicketsVenue } from "./types.js";

/**
 * The rows with their lookups made once: what the situations, the corpus and the tests read the generated rows
 * through. It holds no rule; it only finds things.
 */
export interface TicketsIndex {
  readonly rows: TicketsRows;
  venue(id: string): TicketsVenue;
  event(id: string): TicketsEvent;
  showing(id: string): TicketsShowing;
  screen(showing: Pick<TicketsShowing, "venueId" | "screenId">): TicketsScreen;
  /** The showings of an event, in the rows' order (by date, then time). */
  showingsOf(eventId: string): readonly TicketsShowing[];
  /** The orders on a showing, refunded ones included. */
  ordersOn(showingId: string): readonly TicketsOrder[];
  ordersOf(personaId: string): readonly TicketsOrder[];
}

const found = <T>(what: string, id: string, value: T | undefined): T => {
  if (value === undefined) throw new Error(`no ${what} ${id}`);
  return value;
};
const groupBy = <T>(items: readonly T[], key: (item: T) => string): Map<string, T[]> => {
  const out = new Map<string, T[]>();
  for (const item of items) out.set(key(item), [...(out.get(key(item)) ?? []), item]);
  return out;
};

const indexes = new WeakMap<TicketsRows, TicketsIndex>();

export function ticketsIndex(rows: TicketsRows): TicketsIndex {
  const cached = indexes.get(rows);
  if (cached) return cached;
  const venues = new Map(rows.venues.map((v) => [v.id, v]));
  const screens = new Map(rows.venues.flatMap((v) => v.screens.map((s) => [s.id, s] as const)));
  const events = new Map(rows.events.map((e) => [e.id, e]));
  const showings = new Map(rows.showings.map((s) => [s.id, s]));
  const byEvent = groupBy(rows.showings, (s) => s.eventId);
  const ordersByShowing = groupBy(rows.orders, (o) => o.showingId);
  const ordersByPersona = groupBy(rows.orders, (o) => o.personaId);
  const index: TicketsIndex = {
    rows,
    venue: (id) => found("venue", id, venues.get(id)),
    event: (id) => found("event", id, events.get(id)),
    showing: (id) => found("showing", id, showings.get(id)),
    screen: (showing) => found("screen", showing.screenId, screens.get(showing.screenId)),
    showingsOf: (eventId) => byEvent.get(eventId) ?? [],
    ordersOn: (showingId) => ordersByShowing.get(showingId) ?? [],
    ordersOf: (personaId) => ordersByPersona.get(personaId) ?? [],
  };
  indexes.set(rows, index);
  return index;
}

/** What is taken at a showing as a workspace opens: the seats sold to the public and those of the personas' confirmed orders. Nothing is held. */
export function ticketsOccupancyOf(index: TicketsIndex, showingId: string, except?: { orderId: string }): TicketsOccupancy {
  const showing = index.showing(showingId);
  const sold = new Set(showing.sold);
  const areas: Record<string, number> = { ...showing.areaSold };
  for (const order of index.ordersOn(showingId)) {
    if (order.status !== "confirmed" || order.id === except?.orderId) continue;
    for (const t of order.tickets) {
      if (t.seat) sold.add(t.seat);
      else if (t.area) areas[t.area] = (areas[t.area] ?? 0) + 1;
    }
  }
  return { sold, held: new Set(), areas };
}

/** An order row as the rules read one. */
export const ticketsOrderFacts = (order: TicketsOrder): TicketsOrderFacts => order;

/** The days of a persona's free exchanges, for counting what their membership month has left. */
export const ticketsFreeExchangeDays = (orders: readonly Pick<TicketsOrder, "exchanges">[]): string[] => orders.flatMap((o) => o.exchanges.filter((x) => x.free).map((x) => x.on));

export interface TicketsContextOptions {
  /** Who is asking, when it is a persona: their membership decides the price, and their order may be exchanged. */
  personaId?: string;
  /** The order being exchanged into this showing. */
  exchangeOrderId?: string;
  now?: string;
}

/** The context a hold on `showingId` is decided in, straight from the rows: what the corpus prices its answers with. */
export function ticketsContextOf(index: TicketsIndex, showingId: string, options: TicketsContextOptions = {}): TicketsHoldContext {
  const showing = index.showing(showingId);
  const membership = options.personaId ? index.rows.memberships.find((m) => m.personaId === options.personaId) : undefined;
  const order = options.exchangeOrderId ? found("order", options.exchangeOrderId, index.rows.orders.find((o) => o.id === options.exchangeOrderId)) : undefined;
  const from = order ? index.showing(order.showingId) : undefined;
  return {
    event: index.event(showing.eventId),
    venue: index.venue(showing.venueId),
    screen: index.screen(showing),
    showing,
    // An order's own seats are free to its exchange: it may move within the showing it is on.
    occupancy: ticketsOccupancyOf(index, showingId, order ? { orderId: order.id } : undefined),
    extras: index.rows.extras,
    member: membership !== undefined,
    now: options.now,
    exchange:
      order && from
        ? { order, from, fromEvent: index.event(from.eventId), freeExchangesLeft: ticketsFreeExchangesLeft(membership?.joinedOn ?? null, ticketsFreeExchangeDays(index.ordersOf(order.personaId)), (options.now ?? `${CUJ2_TODAY}T`).slice(0, 10)) }
        : undefined,
  };
}
