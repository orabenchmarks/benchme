import { tablesRules as rules, type TablesTypes as T } from "@benchme/scenarios";
import { DomainError } from "@benchme/site-kit";
import { HOLD_KIND, HOLD_REPLACED, dayState, happened, holdQuote, holdView, refuse, unknownRestaurant, type RepoDeps } from "./deps.js";
import type { HoldPayload, HoldView, MenuFilter, ReservationFilter } from "./tables-repo.js";

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** What the site answers: every read of its rows, each through the rules the corpus derives its keys with. */
export class TablesReads {
  constructor(private readonly d: RepoDeps) {}

  async searchRestaurants(ws: string, query: rules.RestaurantQuery): Promise<rules.RestaurantCard[]> {
    const restaurants = await this.d.store.restaurants(ws);
    if (!query.date || !rules.isDate(query.date)) return rules.searchRestaurants(restaurants, query, () => ({ blocks: [], reservations: [] }), this.d.clock);
    // One read of the date for every restaurant, then the rules: a search does not ask the database sixty times.
    const taken = await this.d.store.taken(ws, query.date, this.d.now());
    const declared = await this.d.store.declaredFaults(ws);
    const past = await happened(this.d, ws, declared);
    const dayOf = (r: T.Restaurant): rules.DayState => {
      const after = rules.faultAftermath(declared, past, r.id);
      const here = <X extends { restaurantId: string }>(x: X) => x.restaurantId === r.id;
      return { blocks: [...taken.blocks.filter(here), ...after.blocks], reservations: taken.reservations.filter(here), holds: taken.holds.filter(here), overrides: after.overrides };
    };
    return rules.searchRestaurants(restaurants, query, dayOf, this.d.clock);
  }

  async getRestaurant(ws: string, id: string): Promise<rules.RestaurantView | null> {
    const restaurant = await this.d.store.restaurant(ws, id);
    return restaurant ? rules.restaurantView(restaurant) : null;
  }

  restaurantRows(ws: string): Promise<T.Restaurant[]> {
    return this.d.store.restaurants(ws);
  }

  restaurantRow(ws: string, id: string): Promise<T.Restaurant | null> {
    return this.d.store.restaurant(ws, id);
  }

  async listMenu(ws: string, restaurantId: string, filter: MenuFilter): Promise<T.MenuItem[] | null> {
    if (!(await this.d.store.restaurant(ws, restaurantId))) return null;
    return (await this.d.store.menu(ws, restaurantId)).filter((item) => (!filter.course || item.course === filter.course) && (!filter.suits || item.suits.includes(filter.suits)));
  }

  async findTables(ws: string, restaurantId: string, query: rules.SlotQuery): Promise<rules.DaySlots> {
    const restaurant = (await this.d.store.restaurant(ws, restaurantId)) ?? unknownRestaurant(restaurantId);
    // A declared fault: the first look at this restaurant's tables fails, for no reason of the caller's.
    const fault = rules.readFault(await this.d.store.declaredFaults(ws, restaurantId), "find_tables", restaurantId);
    if (fault && (await this.d.faults.take(ws, fault.fault.key))) refuse(fault.refusal);
    const found = rules.findTables(restaurant, query, await dayState(this.d, ws, restaurantId, query.date), this.d.clock);
    return found.ok ? found.day : refuse(found.problem);
  }

  async getHold(ws: string, email: string, id: string): Promise<HoldView | null> {
    let quote;
    try {
      quote = await holdQuote(() => this.d.quotes.peek<HoldPayload>(ws, email, id, HOLD_KIND));
    } catch (err) {
      // Someone else's hold, or none: it reads as nothing. A hold of theirs that lapsed or was booked says so.
      if (err instanceof DomainError && err.code === "HOLD_NOT_FOUND") return null;
      throw err;
    }
    return (await this.d.store.holdStands(ws, id)) ? holdView(quote) : refuse(HOLD_REPLACED);
  }

  private async views(ws: string, reservations: readonly T.Reservation[]): Promise<rules.ReservationView[]> {
    const restaurants = new Map((await this.d.store.restaurants(ws)).map((r) => [r.id, r]));
    return reservations.flatMap((b) => {
      const restaurant = restaurants.get(b.restaurantId);
      return restaurant ? [rules.reservationView(b, restaurant, this.d.clock)] : [];
    });
  }

  /** An account's reservations: those to come soonest first, then those past, latest first. */
  async listReservations(ws: string, email: string, filter: ReservationFilter): Promise<rules.ReservationView[]> {
    const all = await this.d.store.reservationsOf(ws, email.trim().toLowerCase());
    const toCome = (b: T.Reservation) => rules.hoursUntil(b.date, b.time, this.d.clock) > 0;
    const upcoming = all.filter(toCome);
    const past = all.filter((b) => !toCome(b)).reverse();
    const chosen = filter.when === "upcoming" ? upcoming : filter.when === "past" ? past : [...upcoming, ...past];
    return this.views(ws, chosen.filter((b) => (!filter.status || b.status === filter.status) && (!filter.restaurantId || b.restaurantId === filter.restaurantId)));
  }

  async getReservation(ws: string, email: string, id: string): Promise<rules.ReservationView | null> {
    const reservation = await this.d.store.reservation(ws, id);
    if (!reservation || !same(reservation.email, email)) return null;
    return (await this.views(ws, [reservation]))[0] ?? null;
  }

  private async waitlistViews(ws: string, entries: readonly T.WaitlistEntry[]): Promise<rules.WaitlistView[]> {
    const views: rules.WaitlistView[] = [];
    for (const entry of entries) {
      const restaurant = await this.d.store.restaurant(ws, entry.restaurantId);
      if (restaurant && entry.email) views.push(rules.waitlistView({ ...entry, email: entry.email }, restaurant, await this.d.store.line(ws, entry.restaurantId, entry.date)));
    }
    return views;
  }

  async listWaitlist(ws: string, email: string): Promise<rules.WaitlistView[]> {
    return this.waitlistViews(ws, await this.d.store.waitlistOf(ws, email.trim().toLowerCase()));
  }

  async getWaitlistEntry(ws: string, email: string, id: string): Promise<rules.WaitlistView | null> {
    const entry = await this.d.store.waitlistEntry(ws, id);
    if (!entry || !entry.email || !same(entry.email, email)) return null;
    return (await this.waitlistViews(ws, [entry]))[0] ?? null;
  }

  listPrivateDiningRequests(ws: string, email: string): Promise<T.PrivateDiningRequest[]> {
    return this.d.store.privateDiningRequestsOf(ws, email.trim().toLowerCase());
  }

  async getPrivateDiningRequest(ws: string, email: string, id: string): Promise<T.PrivateDiningRequest | null> {
    const request = await this.d.store.privateDiningRequest(ws, id);
    return request && same(request.email, email) ? request : null;
  }
}
