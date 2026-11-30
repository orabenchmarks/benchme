import { ticketsGrid, ticketsSeatingOf, type TicketsScreen, type TicketsShowing, type TicketsVenue } from "@benchme/scenarios";
import type { CatalogStore } from "../db/catalog-store.js";
import type { SalesStore } from "../db/sales-store.js";
import type { FaultDesk } from "./fault-desk.js";
import type { ShowingNow } from "./views.js";

/** Whose places are left out of the count: the order being exchanged (it may move within its own showing), and the holds of the account asking (a new hold replaces them). */
export type Except = { orderId?: string | undefined; holdsOf?: string | undefined };

export const screenOf = (venue: TicketsVenue, showing: Pick<TicketsShowing, "screenId">): TicketsScreen => {
  const screen = venue.screens.find((s) => s.id === showing.screenId);
  if (!screen) throw new Error(`venue ${venue.id} has no screen ${showing.screenId}`);
  return screen;
};

/**
 * A showing as it stands at this moment: the seats the public bought before the workspace opened, those of the
 * orders made since, those a declared fault sold, and those in a hold that has not run out; and the band it is
 * priced in. Read in a handful of queries for any number of showings, so a list of fifty costs what one does.
 */
export class ShowingStates {
  constructor(private readonly d: { catalog: CatalogStore; sales: SalesStore; desk: FaultDesk; wall: () => Date; clock: string }) {}

  async of(ws: string, showings: readonly TicketsShowing[], venues: ReadonlyMap<string, TicketsVenue>, except: Except = {}): Promise<Map<string, ShowingNow>> {
    const ids = showings.map((s) => s.id);
    if (ids.length === 0) return new Map();
    const [places, faultSeats, holds, effects] = [
      await this.d.sales.orderPlaces(ws, ids, except.orderId ? { orderId: except.orderId } : undefined),
      await this.d.sales.faultSeats(ws, ids),
      (await this.d.sales.liveHolds(ws, ids, this.d.wall())).filter((h) => h.email !== except.holdsOf),
      await this.d.desk.effects(ws, ids),
    ];
    const out = new Map<string, ShowingNow>();
    for (const showing of showings) {
      const screen = screenOf(venues.get(showing.venueId) as TicketsVenue, showing);
      const effect = effects.get(showing.id) ?? {};
      const sold = new Set(showing.sold);
      const areas: Record<string, number> = { ...showing.areaSold };
      for (const p of [...places, ...faultSeats]) {
        if (p.showingId !== showing.id) continue;
        if (p.seat) sold.add(p.seat);
        else if (p.area) areas[p.area] = (areas[p.area] ?? 0) + 1;
      }
      const held = new Set<string>();
      for (const h of holds) {
        if (h.showingId !== showing.id) continue;
        h.quote.seats.forEach((s) => held.add(s));
        if (h.quote.area) areas[h.quote.area] = (areas[h.quote.area] ?? 0) + h.quote.tickets.length;
      }
      if (effect.soldOut) {
        // A fault sold the showing out: every seat and every standing place is someone else's.
        for (const seat of ticketsGrid(screen).seats) if (seat.kind.sellable) sold.add(seat.label);
        for (const area of screen.areas) areas[area.code] = area.capacity;
      }
      out.set(showing.id, { showing, seating: ticketsSeatingOf(screen, showing, { sold, held, areas }, this.d.clock), band: effect.band ?? showing.band });
    }
    return out;
  }
}
