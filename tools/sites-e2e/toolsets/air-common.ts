/**
 * Tallowmere Air's two toolsets of the WebMCP common-tools catalog for the toolset proof: `common@1`, which every
 * page registers whole, and `common-per-page@1`, the same definitions placed page by page. The journey is one: a
 * traveller searches the nonstops out of their own city on a day weeks ahead and takes the Standard offer of a flight
 * nothing was arranged about, has it priced exactly (the quote), books that price with their default saved card,
 * finds the reservation in their list, and cancels it: the day it was booked, when every fare gives everything back.
 * What differs is the page each call is made on: anywhere for the first set, and for the second the page a traveller
 * does that thing on (the fare page prices, only the payment page books, only a trip's own page cancels it).
 */
import { PAGES } from "../../../apps/air/dist/mcp/pages.js";
import { air, type AirRows } from "../../../packages/scenarios/dist/index.js";
import type { Memo, Persona, Rows, ToolsetProof } from "./proof.js";

const SITE = "air";
const FARE = "standard";
const query = (params: Record<string, string | number>): string => new URLSearchParams(Object.entries(params).map(([k, v]): [string, string] => [k, String(v)])).toString();

type Flight = { itineraryId: string; flightNumber: string; origin: string; destination: string; date: string };

/**
 * The first nonstop of a day out of the traveller's city (to the hub, or from the hub to Ostrand), three weeks or more
 * ahead, on a departure nothing was arranged about (no declared fault, no planted situation): the rows' own search
 * lists it, so it is sold and has a seat.
 */
function flightOf(rows: Rows, traveller: Persona): Flight {
  const a: AirRows = rows.air;
  const home = a.airports.find((x) => x.city === traveller.homeCity)?.code ?? "VLM";
  const away = home === "VLM" ? "OST" : "VLM";
  const arranged = new Set([...a.faults, ...a.planted].map((d) => `${d.flightNumber}@${d.date}`));
  const sales = air.salesOf(a.trips);
  for (let day = 21; day < 60; day++) {
    const date = air.addDays(a.clock.today, day);
    const offer = air.searchFlights(a, { origin: home, destination: away, date, maxStops: 0, sort: "departure" }, sales).find((o) => o.flights.every((f) => !arranged.has(`${f.flightNumber}@${date}`)));
    if (offer) return { itineraryId: offer.itineraryId, flightNumber: offer.flights[0]?.flightNumber ?? "", origin: home, destination: away, date };
  }
  throw new Error("air: the rows hold no nonstop to book");
}

/** The pages of the booking flow are addressed by the flight, the fare and who flies. */
const draft = (out: string, traveller: Persona): string => query({ out, fare: FARE, adults: 1, p1name: traveller.name, p1born: String(traveller.birthDate) });
const results = (flight: Flight): string => `/flights?${query({ from: flight.origin, to: flight.destination, depart: flight.date, trip: "oneway" })}`;

/** Where the journey makes the calls that one set registers everywhere and the other on one kind of page. */
type Where = { reserve: (flight: Flight, quoteId: string) => string; cancel: (tripId: string) => string };

const proofOf = (toolset: string, where: Where, more: Pick<ToolsetProof, "signedOut">): ToolsetProof => ({
  site: SITE,
  toolset,
  ...more,
  // What the airline's own set calls these, and what it does through a tool that this set leaves to the pages.
  absent: ["get_itinerary", "get_seat_map", "quote_trip", "book_trip", "list_trips", "get_trip", "quote_trip_change", "change_trip", "cancel_trip", "list_policies", "get_policy", "get_membership", "list_travel_credits", "sign_in", "sign_up", "verify_email", "sign_out", "add_payment_method", "whoami"],
  persona: (rows, hasJourney) => {
    const people: Persona[] = rows.personas;
    const found = people.find((p) => p.accounts.includes(SITE) && rows.air.personaRoles[p.id] === "clean" && p.cards[0]?.behaviour === "ok" && hasJourney(p.email));
    if (!found) throw new Error("air: the rows hold no traveller with an account, no history and a first card that pays");
    return found;
  },
  pages: (rows) => {
    // The pages do not depend on who is looking: a flight out of the hub, and a traveller of no one's for the booking flow's steps.
    const anyone = { name: "A Traveller", birthDate: "1990-01-01", homeCity: "Velmora" } as unknown as Persona;
    const flight = flightOf(rows, anyone);
    return [
      { kind: PAGES.home, path: "/" },
      { kind: PAGES.results, path: results(flight) },
      { kind: PAGES.itinerary, path: `/book/fare?${query({ out: flight.itineraryId })}` },
      { kind: PAGES.seats, path: `/book/seats?${draft(flight.itineraryId, anyone)}` },
      { kind: PAGES.review, path: `/book/review?${draft(flight.itineraryId, anyone)}` },
      { kind: PAGES.trips, path: "/trips" },
      { kind: PAGES.status, path: "/status" },
      // The account's payment methods, not its front page: that one reads a membership, which a traveller without one
      // is refused, and the proof counts what the ledger kept refused.
      { kind: PAGES.account, path: "/account/payment-methods" },
      { kind: PAGES.help, path: "/help" },
    ];
  },
  journey: async (call, rows, traveller) => {
    const want = flightOf(rows, traveller);
    const found = await call(results(want), "search_flights", { departureAirport: want.origin, arrivalAirport: want.destination, departureDate: want.date, maxStops: 0, fareName: "Standard", sort: "departure_time" });
    const offer = (found.offers as Memo[]).find((o) => o.itineraries[0].segments[0].flightNumber === want.flightNumber);
    if (!offer) throw new Error(`search_flights did not find ${want.flightNumber}: ${JSON.stringify(found).slice(0, 300)}`);
    const quote = await call(`/book/fare?${query({ out: want.itineraryId })}`, "get_flight_quote", { flightOfferId: offer.flightOfferId });
    // A quoted offer's id is the quote's, which is what the payment page is addressed by.
    const reserved = await call(where.reserve(want, String(quote.flightOfferId).replace(/^foq_/, "")), "reserve_flight", { flightOfferId: quote.flightOfferId });
    const listed = await call("/trips", "list_reservations", { timeframe: "upcoming" });
    const cancelled = await call(where.cancel(String(reserved.confirmationNumber)), "cancel_reservation", { reservationId: reserved.confirmationNumber });
    return { want, offer, quote, reserved, listed, cancelled, tripId: reserved.confirmationNumber as string };
  },
  rest: async (call, rows, traveller) => {
    const want = flightOf(rows, traveller);
    const quote = await call("POST", "/api/v1/trip-quotes", { outboundItineraryId: want.itineraryId, fareFamily: FARE, passengers: [{ name: traveller.name, birthDate: String(traveller.birthDate) }] });
    const methods = await call("GET", "/api/v1/payment-methods");
    const trip = await call("POST", "/api/v1/trips", { quoteId: quote.quoteId, payment: { methodId: methods.items[0].id } });
    const cancelled = await call("POST", `/api/v1/trips/${trip.id}/cancel`, {});
    return { want, quote, trip, cancelled, tripId: trip.id as string };
  },
  // The trip made and cancelled, the traveller's list it is in, and its day's nonstops with the seat free again.
  rows: (memo) => [`/api/v1/trips/${memo.tripId}`, "/api/v1/trips", `/api/v1/flights/search?${query({ origin: memo.want.origin, destination: memo.want.destination, date: memo.want.date, maxStops: 0 })}`],
  // A quote's id and a charge's are drawn at random, and a quote lapses by the wall clock. Booking references count up the same in every workspace.
  volatile: ["quoteId", "expiresAt", "chargeId"],
});

/** Every page has every tool: the flight is booked from its fare page and cancelled from the list of trips. */
export const airCommon = proofOf("common@1", { reserve: (flight) => `/book/fare?${query({ out: flight.itineraryId })}`, cancel: () => "/trips" }, {});

/**
 * Each page has its own: the flight is booked on the payment page of its quote and cancelled on the trip's own page.
 * The front page has no tool that lists reservations, so the call by nobody is of one it has: the account's.
 */
export const airCommonPerPage = proofOf(
  "common-per-page@1",
  { reserve: (_flight, quoteId) => `/book/pay?${query({ quote: quoteId })}`, cancel: (tripId) => `/trips/${tripId}` },
  { signedOut: { path: "/", tool: "get_account", args: {} } },
);
