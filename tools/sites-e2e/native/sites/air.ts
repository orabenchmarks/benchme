/**
 * Tallowmere Air in the native WebMCP proof. The journey: a traveller reads a nonstop flight out of their own city on
 * its fare page, finds their saved cards on the account's payment-methods page, has the trip priced for themselves on
 * the Standard fare from its review page (the quote that fixes the price), books it on that quote's payment page with
 * the card listed first, reads the trip on the page a booking lands on, and cancels it on its cancel page. It is
 * cancelled the day it was booked, when every fare gives everything back to the card.
 */
import { PAGES } from "../../../../apps/air/dist/ui/site.js";
import { air, type AirRows } from "../../../../packages/scenarios/dist/index.js";
import type { Memo, Persona, SiteProof, Step } from "../proof.js";

const SITE = "air";
const FARE = "standard";
const query = (params: Record<string, string | number>): string => new URLSearchParams(Object.entries(params).map(([k, v]): [string, string] => [k, String(v)])).toString();

/**
 * The first nonstop of a day out of the traveller's city (to the hub, or from the hub to Ostrand), three weeks or more
 * ahead, on a departure nothing was arranged about (no declared fault, no planted situation): the rows' own search
 * lists it, so it is sold and has a seat.
 */
function flightOf(a: AirRows, traveller: Persona): string {
  const home = a.airports.find((x) => x.city === traveller.homeCity)?.code ?? "VLM";
  const away = home === "VLM" ? "OST" : "VLM";
  const arranged = new Set([...a.faults, ...a.planted].map((d) => `${d.flightNumber}@${d.date}`));
  const sales = air.salesOf(a.trips);
  for (let day = 21; day < 60; day++) {
    const date = air.addDays(a.clock.today, day);
    const offer = air.searchFlights(a, { origin: home, destination: away, date, maxStops: 0, sort: "departure" }, sales).find((o) => o.flights.every((f) => !arranged.has(`${f.flightNumber}@${date}`)));
    if (offer) return offer.itineraryId;
  }
  throw new Error("air: the rows hold no nonstop to book");
}

/** A booking's draft as the booking flow's address carries it: the flight, the fare, and the one traveller named. */
const draft = (out: string, name: string, born: string): string => query({ out, fare: FARE, adults: 1, p1name: name, p1born: born });

/** What books the quoted trip: the quote, paid with the first card the account has saved (the one the payment page offers first). */
const booking = (memo: Memo) => ({ quoteId: memo.quote.quoteId, payment: { methodId: memo.methods.items[0].id } });

const proof: SiteProof = {
  site: SITE,
  // PAGES names two steps of the booking flow by the kind they borrow (passengers: itinerary, extras: seats): each kind once.
  kinds: [...new Set<string>(Object.values(PAGES))],

  /** A traveller with an account and no trips, tier or credit here (role `clean`), whose first saved card pays. */
  persona: (rows, hasJourney) => {
    const a: AirRows = rows.air;
    const people: Persona[] = rows.personas;
    const found = people.find((p) => p.accounts.includes(SITE) && a.personaRoles[p.id] === "clean" && p.cards[0]?.behaviour === "ok" && hasJourney(p.email));
    if (!found) throw new Error("air: the rows hold no traveller with an account, no history and a first card that pays");
    return found;
  },

  journey: (rows, traveller) => {
    const out = flightOf(rows.air, traveller);
    const born = String(traveller.birthDate);
    const request = { outboundItineraryId: out, fareFamily: FARE, passengers: [{ name: traveller.name, birthDate: born }] };
    const steps: Step[] = [
      // The fare page: the flight in full, with its price in every fare.
      { does: "read", tool: "get_itinerary", kind: PAGES.itinerary, page: () => `/book/fare?${query({ out })}`, args: () => ({ itineraryId: out }), rest: () => ({ method: "GET", path: `/api/v1/itineraries/${out}` }), as: "itinerary" },
      // The account's saved cards, on their own page.
      { does: "read", tool: "list_payment_methods", kind: PAGES.account, page: () => "/account/payment-methods", args: () => ({}), rest: () => ({ method: "GET", path: "/api/v1/payment-methods" }), as: "methods" },
      // The review of the trip, whose "Continue to payment" asks for the quote.
      { does: "quote", tool: "quote_trip", kind: PAGES.review, page: () => `/book/review?${draft(out, traveller.name, born)}`, args: () => request, rest: () => ({ method: "POST", path: "/api/v1/trip-quotes", body: request }), as: "quote" },
      // The payment page of that quote, where "Pay and book" is.
      { does: "commit", tool: "book_trip", kind: PAGES.payment, page: (memo) => `/book/pay?${query({ quote: memo.quote.quoteId })}`, args: booking, rest: (memo) => ({ method: "POST", path: "/api/v1/trips", body: booking(memo) }), as: "trip" },
      // The page a booking lands on, which shows the trip.
      { does: "read", tool: "get_trip", kind: PAGES.confirmation, page: (memo) => `/trips/${memo.trip.id}/confirmed`, args: (memo) => ({ tripId: memo.trip.id }), rest: (memo) => ({ method: "GET", path: `/api/v1/trips/${memo.trip.id}` }), as: "booked" },
      // The trip's cancel page, which says what comes back and has the form that cancels.
      { does: "undo", tool: "cancel_trip", kind: PAGES.trip, page: (memo) => `/trips/${memo.trip.id}/cancel`, args: (memo) => ({ tripId: memo.trip.id }), rest: (memo) => ({ method: "POST", path: `/api/v1/trips/${memo.trip.id}/cancel`, body: {} }), as: "cancelled" },
    ];
    return steps;
  },

  // The kinds the journey did not stand on, from the trip it made: its day's results, the seat page of a booking on its flight,
  // and a page that changes it. The sign-in page is shown to a traveller who is signed in too: it sends nobody away.
  pages: (_rows, memo) => {
    const [flown] = memo.trip.itineraries;
    const [who] = memo.trip.passengers;
    return [
      { kind: PAGES.home, path: "/" },
      { kind: PAGES.results, path: `/flights?${query({ from: flown.origin, to: flown.destination, depart: flown.date, trip: "oneway" })}` },
      { kind: PAGES.seats, path: `/book/seats?${draft(flown.itineraryId, who.name, who.birthDate)}` },
      { kind: PAGES.trips, path: "/trips" },
      { kind: PAGES.change, path: `/trips/${memo.trip.id}/name` },
      { kind: PAGES.status, path: "/status" },
      { kind: PAGES.help, path: "/help" },
      { kind: PAGES.auth, path: "/login" },
    ];
  },

  // The trip made and cancelled, the traveller's list it is in, and its day's nonstops with the seat free again.
  rows: (memo) => {
    const [flown] = memo.trip.itineraries;
    return [`/api/v1/trips/${memo.trip.id}`, "/api/v1/trips", `/api/v1/flights/search?${query({ origin: flown.origin, destination: flown.destination, date: flown.date, maxStops: 0 })}`];
  },

  // A quote's id and a charge's are drawn at random, and a quote lapses by the wall clock. Booking references count up the same in every workspace.
  volatile: ["quoteId", "expiresAt", "chargeId"],
};

export default proof;
