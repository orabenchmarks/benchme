import type { air } from "@benchme/scenarios";
import type { ChargeWith, Page } from "@benchme/site-kit";

/**
 * The site's rules, as the two objects every door calls: what the airline offers (`AirCatalog`) and what an account
 * does with it (`AirTrips`). Pages, REST and the tools all end up here and nowhere else, so the ledger kept around
 * these two (./ledger.ts) records every door. Every method takes the workspace first; a method of `AirTrips` takes
 * the account next, which a door reads from the session and from nowhere else.
 */

export type SearchRequest = air.FlightQuery & { limit?: number | undefined; cursor?: string | undefined };
/** A page of a search, and how many itineraries the search found in all. */
export type SearchPage = Page<air.FlightOffer> & { total: number };

export type SeatMapView = air.SeatMap & {
  /** What a seat of each kind costs per flight, by fare family, before any tier. */
  seatFees: { kind: air.SeatKind; label: string; basic: number; standard: number; flex: number; business: number }[];
};

export type PolicySummary = Pick<air.PolicyArticle, "id" | "title" | "summary">;

export interface AirCatalog {
  listAirports(ws: string): Promise<air.Airport[]>;
  search(ws: string, request: SearchRequest): Promise<SearchPage>;
  getItinerary(ws: string, id: string, party: air.PartyCounts): Promise<air.ItineraryDetail>;
  getSeatMap(ws: string, flightNumber: string, date: string): Promise<SeatMapView | null>;
  getFlightStatus(ws: string, flightNumber: string, date: string): Promise<air.FlightStatus | null>;
  listPolicies(ws: string): Promise<PolicySummary[]>;
  getPolicy(ws: string, id: string): Promise<air.PolicyArticle | null>;
}

/** What a fare was bought under, in the fare table's words, and where the rules behind them are written. */
export type Terms = { fareFamily: air.FareFamilyId; changes: string; refunds: string; policies: string[] };

/** A trip priced for fifteen minutes. `due` is what the card is charged when it is booked. */
export type TripQuote = Omit<air.TripDraft, "fares"> & { quoteId: string; expiresAt: string; currency: "USD"; terms: Terms };

/** A change to a trip priced for fifteen minutes: what it costs, and the trip as it would leave it. */
export type ChangeQuote = {
  quoteId: string;
  expiresAt: string;
  currency: "USD";
  tripId: string;
  kinds: string[];
  priceLines: air.PriceLine[];
  /** What the card is charged; 0 for a change that costs nothing. */
  due: number;
  /** Travel credit the change gives back. */
  credit: number;
  after: Pick<air.Trip, "itineraries" | "passengers" | "extras" | "total">;
};

export type Membership = { memberNumber: string; tier: air.TierId; tierName: string; since: number; benefits: string[] };
export type CreditBalance = { balance: number; credits: air.TravelCredit[] };

export interface AirTrips {
  quoteTrip(ws: string, email: string, request: air.TripRequest): Promise<TripQuote>;
  bookTrip(ws: string, email: string, quoteId: string, payment: ChargeWith): Promise<air.TripView>;
  listTrips(ws: string, email: string, state?: air.TripState): Promise<air.TripView[]>;
  getTrip(ws: string, email: string, id: string): Promise<air.TripView | null>;
  quoteTripChange(ws: string, email: string, tripId: string, request: air.TripChangeRequest): Promise<ChangeQuote>;
  changeTrip(ws: string, email: string, quoteId: string, payment: ChargeWith | null): Promise<air.TripView>;
  cancelTrip(ws: string, email: string, id: string): Promise<air.TripView>;
  getMembership(ws: string, email: string): Promise<Membership | null>;
  listCredits(ws: string, email: string): Promise<CreditBalance>;
}
