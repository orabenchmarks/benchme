/**
 * Tallowmere Air's part of a plan, through the airline module's own kit (../air/kit.mjs: the site's rules, priced
 * with what the seeded trips have sold, and the departures a journey claims), with every call said to be made on
 * the airline: a plan's calls name their site.
 */
import { row } from "../../kit.mjs";
import { CHARGES, SITE as AIR, TRIPS, air, book, bookedChecks, claimsOf, clearOf, indexAir, priced, quote, search, self } from "../air/kit.mjs";
import { call } from "../../kit.mjs";

export { AIR, CHARGES as AIR_CHARGES, TRIPS, air, claimsOf, clearOf, indexAir, priced, search, self };

/** The calls of a booking on the airline: a search, a quote of the trip, and the booking made against it. */
export const searchFlights = (a, query, label) => call("search_flights", { ...query, origin: a.cityOf(query.origin) ?? query.origin, destination: a.cityOf(query.destination) ?? query.destination }, { site: AIR, ...(label ? { label } : {}) });
export const quoteTrip = (request, label = "trip quote") => quote(request, { label, site: AIR });
export const bookTrip = (methodId, quoteLabel = "trip quote") => book({ methodId }, { quoteLabel, site: AIR });

/**
 * Every round trip of the itineraries given, priced on one fare family for the persona alone, cheapest first. An
 * itinerary pair the rules refuse is left out.
 */
export function roundTrips(a, persona, outs, backs, fareFamily) {
  const trips = [];
  for (const out of outs) {
    for (const back of backs) {
      const request = { outboundItineraryId: out.itineraryId, returnItineraryId: back.itineraryId, fareFamily, passengers: [self(persona)] };
      const draft = priced(a, persona, request);
      if (draft) trips.push({ out, back, request, draft, total: draft.total });
    }
  }
  return trips.sort((x, y) => x.total - y.total || x.out.departs.localeCompare(y.out.departs) || x.back.departs.localeCompare(y.back.departs));
}

/**
 * The checks of a round trip booked by the persona: the trip (route, day, fare, total, the outbound flights), its
 * return flights, made as them in its own turn, and the charge to the card it was paid with.
 */
export function roundTripChecks(me, persona, trip, card, name = "flights booked") {
  return [
    ...bookedChecks(me, persona, trip.draft, { name, card, expect: { itineraries: { direction: "outbound", itineraryId: trip.out.itineraryId } } }),
    row(`${name}: the return`, AIR, me.mine(TRIPS), { where: { status: "confirmed", origin: trip.draft.itineraries[0].origin, departureDate: trip.draft.itineraries[0].date }, expect: { itineraries: { direction: "return", itineraryId: trip.back.itineraryId } } }),
  ];
}
