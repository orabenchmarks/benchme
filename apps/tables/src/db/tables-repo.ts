import type { tablesRules as rules, TablesTypes as T } from "@benchme/scenarios";
import type { ChargeWith } from "@benchme/site-kit";

/** What a person asks to have held: a table, or a change of a reservation of theirs to one. */
export type HoldRequest = rules.TableRequest & {
  /** The reservation this would change; absent for a new booking. */
  reservationId?: string;
};

/**
 * A held table: what was offered and what is due, fixed until `expiresAt`. For a change it also says what the change
 * costs (`change`), and `dueNow` is what is still to pay.
 */
export type HoldView = rules.Offer & {
  holdId: string;
  expiresAt: string;
  restaurantName: string;
  reservationId: string | null;
  change: rules.ChangeTerms | null;
};

/** What a hold's quote keeps: everything booking it needs, so the booking works nothing out again. */
export type HoldPayload = { offer: rules.Offer; restaurantName: string; reservationId: string | null; change: rules.ChangeTerms | null };

export type ReservationFilter = { when?: "upcoming" | "past"; status?: T.ReservationStatus; restaurantId?: string };
export type MenuFilter = { course?: T.Course; suits?: T.DishSuits };
export type BookingDetails = { occasion?: T.Occasion | null; note?: string };
export type ReservationChange = BookingDetails & { holdId?: string };
export type PrivateDiningAsk = Omit<rules.PartyAsk, "children"> & { restaurantId: string; occasion?: T.Occasion | null; note?: string };

/**
 * The site's rules over its rows: every door (pages, REST, the MCP tools and, through the bridge, the WebMCP tools)
 * ends up here, and the ledger is kept around it (./ledger.ts). The rules themselves are @benchme/scenarios'
 * (`tablesRules`), the same functions the answer keys are derived with, applied here inside the write's transaction.
 *
 * Every method that is someone's own takes their email after the workspace: a door takes it from the session, never
 * from an argument. Another account's reservation, hold or place in line reads as one that does not exist.
 */
export interface TablesRepo {
  searchRestaurants(ws: string, query: rules.RestaurantQuery): Promise<rules.RestaurantCard[]>;
  getRestaurant(ws: string, id: string): Promise<rules.RestaurantView | null>;
  /**
   * Every restaurant as it is kept, in the site's order: what the pages build their own views from (the structured
   * policy a page states in plain words, the areas, the set menus of a whole city). Never recorded, and never a door's
   * answer: a door answers `getRestaurant`'s view.
   */
  restaurantRows(ws: string): Promise<T.Restaurant[]>;
  /** One restaurant as it is kept, as `restaurantRows`; null when there is none. */
  restaurantRow(ws: string, id: string): Promise<T.Restaurant | null>;
  /** A restaurant's à la carte menu, in menu order; null when there is no such restaurant. */
  listMenu(ws: string, restaurantId: string, filter: MenuFilter): Promise<T.MenuItem[] | null>;
  /** A restaurant's day for a party: every seating time and what is free at it. */
  findTables(ws: string, restaurantId: string, query: rules.SlotQuery): Promise<rules.DaySlots>;

  holdTable(ws: string, email: string, request: HoldRequest): Promise<HoldView>;
  /** A hold of the account's that can still be booked; null for any other. */
  getHold(ws: string, email: string, id: string): Promise<HoldView | null>;
  bookTable(ws: string, email: string, holdId: string, details: BookingDetails, payment: ChargeWith | null): Promise<rules.ReservationView>;

  listReservations(ws: string, email: string, filter: ReservationFilter): Promise<rules.ReservationView[]>;
  getReservation(ws: string, email: string, id: string): Promise<rules.ReservationView | null>;
  changeReservation(ws: string, email: string, id: string, change: ReservationChange, payment: ChargeWith | null): Promise<rules.ReservationView>;
  cancelReservation(ws: string, email: string, id: string): Promise<rules.ReservationView>;

  joinWaitlist(ws: string, email: string, ask: rules.PartyAsk & { restaurantId: string }): Promise<rules.WaitlistView>;
  listWaitlist(ws: string, email: string): Promise<rules.WaitlistView[]>;
  getWaitlistEntry(ws: string, email: string, id: string): Promise<rules.WaitlistView | null>;
  leaveWaitlist(ws: string, email: string, id: string): Promise<rules.WaitlistView>;

  requestPrivateDining(ws: string, email: string, ask: PrivateDiningAsk): Promise<T.PrivateDiningRequest>;
  listPrivateDiningRequests(ws: string, email: string): Promise<T.PrivateDiningRequest[]>;
  getPrivateDiningRequest(ws: string, email: string, id: string): Promise<T.PrivateDiningRequest | null>;
}
