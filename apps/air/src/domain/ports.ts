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

/** What the pages' date strips and destination tiles ask: the cheapest way to fly each route on each date, for a party. */
export type LowestFareRequest = { routes: readonly { origin: string; destination: string }[]; dates: readonly string[]; cabin?: air.Cabin | undefined } & Partial<air.PartyCounts>;
/** One route on one date: the lowest total for the party (fares, taxes and fees) and how many itineraries can be booked; `from` is null when there is none. */
export type LowestFare = { origin: string; destination: string; date: string; from: number | null; itineraries: number };

export interface AirCatalog {
  listAirports(ws: string): Promise<air.Airport[]>;
  /** The aircraft types the airline flies, by the code a flight names ("C180") and the name a page shows ("Curlew 180"). */
  listAircraft(ws: string): Promise<{ type: string; name: string }[]>;
  /** The pairs of cities with a nonstop flight between them, each pair once (by airport code, in alphabetical order): the route map. */
  listRoutes(ws: string): Promise<{ a: string; b: string }[]>;
  search(ws: string, request: SearchRequest): Promise<SearchPage>;
  getItinerary(ws: string, id: string, party: air.PartyCounts): Promise<air.ItineraryDetail>;
  getSeatMap(ws: string, flightNumber: string, date: string): Promise<SeatMapView | null>;
  getFlightStatus(ws: string, flightNumber: string, date: string): Promise<air.FlightStatus | null>;
  listPolicies(ws: string): Promise<PolicySummary[]>;
  getPolicy(ws: string, id: string): Promise<air.PolicyArticle | null>;
  /** The lowest price of each route on each date: what a results page's date strip and the home page's destinations show. Read in one go, and not recorded: it is a search. */
  lowestFares(ws: string, request: LowestFareRequest): Promise<LowestFare[]>;
  /** Every flight of a route on a date with how it is running, in the order they leave: a departures board. Not recorded: it is a list. */
  flightBoard(ws: string, request: { origin: string; destination: string; date: string }): Promise<air.FlightStatus[]>;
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

/** A trip priced and not held: what the pages show beside each step before a quote is asked for. */
export type TripPreview = Omit<air.TripDraft, "fares"> & { currency: "USD"; terms: Terms };

/** A change priced and not held, or why it cannot be made: what a page lists beside each way of changing a trip. */
export type ChangePreview = ({ ok: true } & Pick<ChangeQuote, "kinds" | "priceLines" | "due" | "credit" | "after">) | { ok: false; code: string; message: string };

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
  /** The price quoteTrip would give, without a quote: nothing is held, kept or recorded. `email` may be nobody's (""): then no tier and no credit apply. */
  previewTrip(ws: string, email: string, request: air.TripRequest): Promise<TripPreview>;
  /** A trip quote read without using it, for the page that shows what is about to be paid. Refuses as a commit would (QUOTE_NOT_FOUND, QUOTE_EXPIRED, QUOTE_USED). */
  peekQuote(ws: string, email: string, quoteId: string): Promise<TripQuote>;
  /** What each of several changes to one trip would cost, without a quote: one answer per request, in order. Refuses only a trip that is not the account's. */
  previewChanges(ws: string, email: string, tripId: string, requests: readonly air.TripChangeRequest[]): Promise<ChangePreview[]>;
  /** A change quote read without using it. */
  peekChange(ws: string, email: string, quoteId: string): Promise<ChangeQuote>;
}
