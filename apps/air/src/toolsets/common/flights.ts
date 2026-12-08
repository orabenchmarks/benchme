import type { air } from "@benchme/scenarios";
import { CHARGE_ERRORS, DomainError, EVERY_PAGE, NO_PAYMENT_METHOD_CODE, QUOTE_ERRORS, chargeWith, listed, listedShape, paginate, paymentMethodFor, writerOf, type ToolRegistry } from "@benchme/site-kit";
import { z } from "zod";
import type { ToolContext } from "../../mcp/tools.js";
import { CHOICE_ERRORS, OFFER_QUOTE_ERRORS, PARTY_ERRORS, QUOTES, READS, STILL_GOOD_ERRORS, WRITES, also, fixesMore, freeSeats, quoteOffer, type AirCommonDeps } from "./booking.js";
import { EXAMPLE_OFFER, EXAMPLE_OFFERS, EXAMPLE_QUOTE, EXAMPLE_RESERVATION, EXAMPLE_STATUS } from "./examples.js";
import { SORT_OF, fareIdOf, offersOf, placesOf, quoteOf, reservationOf, statusOf } from "./map.js";
import { readOfferId } from "./offer-id.js";
import { choicesShape, flightDateShape, flightOfferShape, flightQuoteShape, flightReservationShape, flightSearchShape, flightStatusShape, includeShape, partyShape } from "./shapes.js";

/** Every itinerary of a search: the airline pages its answer, and the offers made of it are paged again here, by fare. */
async function everyItinerary(c: ToolContext, query: air.FlightQuery): Promise<air.FlightOffer[]> {
  const found: air.FlightOffer[] = [];
  for (let cursor: string | undefined; ; ) {
    const page = await c.catalog.search(c.workspaceId, { ...query, limit: 50, cursor });
    found.push(...page.items);
    if (page.nextCursor === null) return found;
    cursor = page.nextCursor;
  }
}

/** What a quote that is about to be booked leaves to pay, when it can be read; null for one the booking itself will refuse. */
async function dueOf(c: ToolContext, email: string, quoteId: string): Promise<number | null> {
  try {
    return (await c.trips.peekQuote(c.workspaceId, email, quoteId)).due;
  } catch (err) {
    if (err instanceof DomainError) return null;
    throw err;
  }
}

/** The flight tools of the catalog's transportation domain, and the quote this airline's journeys ask for beside them. */
export function registerFlightTools(tools: ToolRegistry<ToolContext>, d: AirCommonDeps): ToolRegistry<ToolContext> {
  return tools
    .register({
      name: "search_flights",
      title: "Search flights",
      description: "Search flight offers one way for a route and date; a round trip is a search each way. Each offer carries flightOfferId, the all-in totalPrice for the travellers, segments with times, and fare conditions (refundable, changeable, bags), one offer per fare, so reserve_flight can be called directly.",
      schemaOrg: { action: "SearchAction", object: "Flight" },
      effect: "read",
      hints: READS,
      consequential: false,
      untrustedContent: false,
      errors: ["UNKNOWN_AIRPORT", "SAME_AIRPORT", "BAD_DATE", "BAD_TIME", "OUTSIDE_SCHEDULE", ...PARTY_ERRORS, "BAD_CURSOR"],
      pages: [EVERY_PAGE],
      input: flightSearchShape(),
      output: listedShape("offers", flightOfferShape()),
      examples: [{ input: { departureAirport: "Ostrand", arrivalAirport: "VLM", departureDate: "2027-03-22", maxStops: 0, sort: "departure_time" }, output: { offers: EXAMPLE_OFFERS } }],
      handler: async (a, c) => {
        const party = { adults: a.numAdults, children: a.numChildren, infants: a.numInfants };
        const found = await everyItinerary(c, { origin: a.departureAirport, destination: a.arrivalAirport, date: a.departureDate, ...party, cabin: a.cabinClass, maxStops: a.maxStops, departAfter: a.departAfter, departBefore: a.departBefore, arriveBy: a.arriveBy, sort: SORT_OF[a.sort] });
        const fare = a.fareName !== undefined ? fareIdOf(a.fareName) : undefined;
        const offers = found.flatMap((itinerary) => offersOf({ ...itinerary, fares: itinerary.fares.filter((f) => fare === undefined || f.fareFamily === fare) }, party)).filter((offer) => a.maxPrice === undefined || offer.totalPrice <= a.maxPrice);
        // The airline orders itineraries; by price, the offers of all of them are put in one order, cheapest first.
        if (a.sort === "price_asc") offers.sort((x, y) => x.totalPrice - y.totalPrice);
        return listed("offers", paginate(offers, a));
      },
    })
    .register({
      name: "get_flight_quote",
      title: "Price a trip exactly",
      description: "The exact price of an offer with the seats, bags, extras and travel credit the user wants, itemised and fixed for fifteen minutes; with include availableSeats, the free seats to choose from. Use when the user asks what a trip would cost, and before reserving with anything added. Nothing is booked or charged. The answer's flightOfferId reserves exactly this.",
      schemaOrg: { action: null, object: "PriceSpecification" },
      nounRationale: "A quote is the price of a FlightReservation before it is made; the catalog's verb for a computed quote is get.",
      effect: "quote",
      hints: QUOTES,
      consequential: false,
      untrustedContent: false,
      requiresAuth: true,
      errors: also(OFFER_QUOTE_ERRORS, ...CHOICE_ERRORS, "SEAT_MAP_UNAVAILABLE"),
      pages: [EVERY_PAGE],
      input: { flightOfferId: z.string().min(1), ...partyShape(), ...choicesShape(), include: includeShape() },
      output: flightQuoteShape(),
      examples: [{ input: { flightOfferId: EXAMPLE_OFFER, checkedBags: [{ passengerName: "Goran Grigoryan", numBags: 1 }], seats: [{ passengerName: "Goran Grigoryan", flightNumber: "TM102", seatNumber: "15A" }] }, output: EXAMPLE_QUOTE }],
      handler: async (a, c) => {
        const quote = await quoteOffer(c, d, a);
        const seats = a.include?.includes("availableSeats") ? await freeSeats(c, quote) : undefined;
        return quoteOf(quote, placesOf(await c.catalog.listAirports(c.workspaceId)), seats);
      },
    })
    .register({
      name: "reserve_flight",
      title: "Reserve flight",
      description: "Book a flight offer for the signed-in user, paid with a saved payment method (the default unless paymentMethodId names another): an offer from search_flights as it is, or one from get_flight_quote with the seats, bags and extras it priced. Only call when the user explicitly asked to book. Returns the reservation and the booking reference.",
      schemaOrg: { action: "ReserveAction", object: "FlightReservation" },
      effect: "commit",
      hints: WRITES,
      consequential: true,
      untrustedContent: false,
      requiresAuth: true,
      errors: also(OFFER_QUOTE_ERRORS, ...QUOTE_ERRORS, ...CHARGE_ERRORS, NO_PAYMENT_METHOD_CODE, ...STILL_GOOD_ERRORS, "CREDIT_CHANGED", "TRY_AGAIN"),
      pages: [EVERY_PAGE],
      input: { flightOfferId: z.string().min(1), ...partyShape(), paymentMethodId: z.string().min(1).optional().describe("A saved method from list_payment_methods; left out, the default.") },
      output: { reservation: z.object(flightReservationShape()), confirmationNumber: z.string().describe("The booking reference.") },
      examples: [{ input: { flightOfferId: EXAMPLE_OFFER }, output: { reservation: EXAMPLE_RESERVATION, confirmationNumber: EXAMPLE_RESERVATION.reservationId } }],
      handler: async (a, c) => {
        const read = readOfferId(a.flightOfferId);
        if ("quoteId" in read && fixesMore(a)) throw new DomainError("OFFER_ALREADY_QUOTED", "A quoted offer already fixes its travellers and its flights back. Leave them out, or get a new quote with them.", 422);
        const email = await writerOf(c.callers);
        // An offer that was not quoted is priced now and booked at that price: the airline's same two steps, in one call.
        const [quoteId, due] = "quoteId" in read ? [read.quoteId, await dueOf(c, email, read.quoteId)] : await quoteOffer(c, d, a).then((quote) => [quote.quoteId, quote.due] as const);
        // A trip the travel credit pays for whole charges no card, and needs none saved.
        const method = due === 0 ? { methodId: "" } : await paymentMethodFor({ callers: c.callers, payments: d.kit.payments }, c.workspaceId, a.paymentMethodId);
        const trip = await c.trips.bookTrip(c.workspaceId, email, quoteId, chargeWith(method));
        return { reservation: reservationOf(trip, placesOf(await c.catalog.listAirports(c.workspaceId))), confirmationNumber: trip.id };
      },
    })
    .register({
      name: "get_flight_status",
      title: "Get flight status",
      description: "How a flight is running, by flight number and date: on time, delayed (with the delay, the new times and the reason), cancelled, departed or landed. No sign-in or reservation needed.",
      schemaOrg: { action: null, object: "Flight" },
      effect: "read",
      hints: READS,
      consequential: false,
      untrustedContent: false,
      errors: ["NOT_FOUND"],
      pages: [EVERY_PAGE],
      input: { flightNumber: z.string().min(1).describe("Carrier code and number, e.g. TM204."), departureDate: flightDateShape().optional().describe("YYYY-MM-DD. Defaults to today.") },
      output: flightStatusShape(),
      examples: [{ input: { flightNumber: "TM408", departureDate: "2027-03-01" }, output: EXAMPLE_STATUS }],
      handler: async (a, c) => {
        const date = a.departureDate ?? d.today;
        const status = await c.catalog.getFlightStatus(c.workspaceId, a.flightNumber, date);
        if (!status) throw new DomainError("NOT_FOUND", `no flight ${a.flightNumber} on ${date}`, 404);
        return statusOf(status);
      },
    });
}
