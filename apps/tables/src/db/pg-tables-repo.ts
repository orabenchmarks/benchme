import type { tablesRules as rules, TablesTypes as T } from "@benchme/scenarios";
import type { CallerScope, ChargeWith, Faults } from "@benchme/site-kit";
import type { RepoDeps } from "./deps.js";
import { TablesReads } from "./reads.js";
import type { BookingDetails, HoldRequest, HoldView, MenuFilter, PrivateDiningAsk, ReservationChange, ReservationFilter, TablesRepo } from "./tables-repo.js";
import { TablesWrites } from "./writes.js";

/**
 * Declared faults as the site's rules meet them: the verifier, reading state after the fact, meets none. Without
 * this its own look at a restaurant's tables would be the one that failed, and the journey written against the
 * fault would never see it.
 */
export class CallersFaults implements Faults {
  constructor(
    private readonly faults: Faults,
    private readonly callers: CallerScope,
  ) {}

  async take(ws: string, key: string): Promise<boolean> {
    return this.callers.current()?.observer ? false : this.faults.take(ws, key);
  }

  taken(ws: string, key: string): Promise<boolean> {
    return this.faults.taken(ws, key);
  }

  reset(ws: string): Promise<void> {
    return this.faults.reset(ws);
  }
}

/**
 * The site's rules in Postgres: its reads (./reads.ts) and its writes (./writes.ts) as the one object every door
 * calls, and the ledger wraps. A write answers with the row as its owner reads it afterwards.
 */
export class PgTablesRepo implements TablesRepo {
  private readonly reads: TablesReads;
  private readonly writes: TablesWrites;

  constructor(deps: RepoDeps) {
    this.reads = new TablesReads(deps);
    this.writes = new TablesWrites(deps);
  }

  searchRestaurants(ws: string, query: rules.RestaurantQuery) {
    return this.reads.searchRestaurants(ws, query);
  }
  getRestaurant(ws: string, id: string) {
    return this.reads.getRestaurant(ws, id);
  }
  restaurantRows(ws: string) {
    return this.reads.restaurantRows(ws);
  }
  restaurantRow(ws: string, id: string) {
    return this.reads.restaurantRow(ws, id);
  }
  listMenu(ws: string, restaurantId: string, filter: MenuFilter) {
    return this.reads.listMenu(ws, restaurantId, filter);
  }
  findTables(ws: string, restaurantId: string, query: rules.SlotQuery) {
    return this.reads.findTables(ws, restaurantId, query);
  }
  holdTable(ws: string, email: string, request: HoldRequest): Promise<HoldView> {
    return this.writes.holdTable(ws, email, request);
  }
  getHold(ws: string, email: string, id: string) {
    return this.reads.getHold(ws, email, id);
  }
  async bookTable(ws: string, email: string, holdId: string, details: BookingDetails, payment: ChargeWith | null) {
    return this.shown(ws, await this.writes.bookTable(ws, email, holdId, details, payment));
  }
  listReservations(ws: string, email: string, filter: ReservationFilter) {
    return this.reads.listReservations(ws, email, filter);
  }
  getReservation(ws: string, email: string, id: string) {
    return this.reads.getReservation(ws, email, id);
  }
  async changeReservation(ws: string, email: string, id: string, change: ReservationChange, payment: ChargeWith | null) {
    return this.shown(ws, await this.writes.changeReservation(ws, email, id, change, payment));
  }
  async cancelReservation(ws: string, email: string, id: string) {
    return this.shown(ws, await this.writes.cancelReservation(ws, email, id));
  }
  async joinWaitlist(ws: string, email: string, ask: rules.PartyAsk & { restaurantId: string }) {
    return this.inLine(ws, await this.writes.joinWaitlist(ws, email, ask));
  }
  listWaitlist(ws: string, email: string) {
    return this.reads.listWaitlist(ws, email);
  }
  getWaitlistEntry(ws: string, email: string, id: string) {
    return this.reads.getWaitlistEntry(ws, email, id);
  }
  async leaveWaitlist(ws: string, email: string, id: string) {
    return this.inLine(ws, await this.writes.leaveWaitlist(ws, email, id));
  }
  requestPrivateDining(ws: string, email: string, ask: PrivateDiningAsk) {
    return this.writes.requestPrivateDining(ws, email, ask);
  }
  listPrivateDiningRequests(ws: string, email: string) {
    return this.reads.listPrivateDiningRequests(ws, email);
  }
  getPrivateDiningRequest(ws: string, email: string, id: string) {
    return this.reads.getPrivateDiningRequest(ws, email, id);
  }

  private async shown(ws: string, reservation: T.Reservation): Promise<rules.ReservationView> {
    const view = await this.reads.getReservation(ws, reservation.email, reservation.id);
    if (!view) throw new Error(`reservation ${reservation.id} was written and cannot be read`);
    return view;
  }

  private async inLine(ws: string, entry: T.WaitlistEntry): Promise<rules.WaitlistView> {
    const view = entry.email ? await this.reads.getWaitlistEntry(ws, entry.email, entry.id) : null;
    if (!view) throw new Error(`waitlist entry ${entry.id} was written and cannot be read`);
    return view;
  }
}
