import { pageShape } from "@benchme/site-kit";
import { z } from "zod";

/**
 * What the tools answer with, for the tool catalog: each tool's `output`. Factories, as every shared shape is, so no
 * tool's schema carries a "$ref". Money is dollars with two decimals; dates are YYYY-MM-DD and times HH:MM.
 */

const money = (what: string) => z.number().describe(`${what}, in dollars`);
const cabin = () => z.enum(["economy", "business"]);
const fareFamily = () => z.enum(["basic", "standard", "flex", "business"]);
const direction = () => z.enum(["outbound", "return"]);
const extra = () => z.enum(["priority", "lounge", "insurance"]);
const seatKind = () => z.enum(["standard", "extra-legroom", "exit", "bassinet", "business"]);

const route = () => ({ origin: z.string().describe("airport code"), destination: z.string().describe("airport code"), date: z.string(), departs: z.string(), arrives: z.string(), durationMinutes: z.number().int(), stops: z.number().int() });
const connection = () => ({ via: z.string().nullable().describe("the airport a connection is made at"), layoverMinutes: z.number().int().nullable() });

const fareOffer = () => ({
  fareFamily: fareFamily(),
  perAdult: money("the fare per adult, before taxes and fees"),
  fare: money("the fares of the whole party"),
  taxes: money("the taxes and fees of the whole party"),
  total: money("fares, taxes and fees for the whole party; seats, bags and extras are on top"),
  seatsLeftAtPrice: z.number().int().describe("how many seats are left at this fare"),
});

const offer = () => ({
  itineraryId: z.string().describe("what get_itinerary and quote_trip take"),
  ...route(),
  ...connection(),
  flights: z.array(z.object({ flightNumber: z.string(), origin: z.string(), destination: z.string(), departs: z.string(), arrives: z.string(), aircraft: z.string() })),
  cabin: cabin(),
  seatsLeft: z.number().int().describe("seats left in the cabin on its fullest flight"),
  fares: z.array(z.object(fareOffer())).describe("the price in each fare family of the cabin, cheapest first"),
});

export const searchOutput = () => ({ ...pageShape(offer()), total: z.number().int().describe("how many itineraries the search found in all") });

export const itineraryOutput = () => ({
  itineraryId: z.string(),
  ...route(),
  ...connection(),
  flights: z.array(z.object({ flightNumber: z.string(), origin: z.string(), destination: z.string(), departs: z.string(), arrives: z.string(), durationMinutes: z.number().int(), aircraft: z.string(), aircraftName: z.string() })),
  bookable: z.boolean().describe("whether it can still be booked"),
  fares: z.array(z.object({ ...fareOffer(), name: z.string(), cabin: cabin(), checkedBags: z.number().int().describe("checked bags included"), seats: z.string(), changes: z.string(), refunds: z.string(), available: z.boolean().describe("whether the party can be seated at this fare") })),
  checkedBagFees: z.array(z.number()).describe("what a checked bag costs when added with the booking: the first, the second, the third"),
  extras: z.array(z.object({ extra: extra(), name: z.string(), price: z.number(), per: z.string(), includedIn: z.array(fareFamily()) })),
});

export const seatMapOutput = () => ({
  flightNumber: z.string(),
  date: z.string(),
  aircraft: z.object({ type: z.string(), name: z.string() }),
  cabins: z.array(
    z.object({
      cabin: cabin(),
      freeSeats: z.number().int(),
      rows: z.array(z.object({ row: z.number().int(), seats: z.array(z.object({ seat: z.string(), kind: seatKind(), position: z.enum(["window", "middle", "aisle"]), status: z.enum(["free", "taken", "blocked"]) })) })),
    }),
  ),
  seatFees: z.array(z.object({ kind: seatKind(), label: z.string(), basic: z.number(), standard: z.number(), flex: z.number(), business: z.number() })).describe("what a seat of each kind costs per flight, by fare family"),
});

export const flightStatusOutput = () => ({
  flightNumber: z.string(),
  date: z.string(),
  origin: z.string(),
  destination: z.string(),
  scheduledDeparture: z.string(),
  scheduledArrival: z.string(),
  status: z.enum(["on-time", "delayed", "cancelled", "departed", "arrived"]),
  delayMinutes: z.number().int(),
  estimatedDeparture: z.string().nullable(),
  estimatedArrival: z.string().nullable(),
  reason: z.string().nullable(),
});

const priceLine = () =>
  z.object({ code: z.string().describe("what the line is for: fare, tax, airport-fee, security-fee, infant, seat, bag, extra, change-fee, fare-difference, forfeit or waiver"), item: z.string().optional(), label: z.string(), amount: z.number(), quantity: z.number().optional(), direction: direction().optional(), flightNumber: z.string().optional(), passengerId: z.string().optional() });

const tripItinerary = () =>
  z.object({
    direction: direction(),
    itineraryId: z.string(),
    ...route(),
    segments: z.array(z.object({ flightNumber: z.string(), date: z.string(), origin: z.string(), destination: z.string(), departs: z.string(), arrives: z.string(), durationMinutes: z.number().int(), aircraft: z.string() })),
    fare: money("this direction's fares for everyone"),
    taxes: money("this direction's taxes and fees for everyone"),
  });

const tripPassenger = () =>
  z.object({
    id: z.string().describe('the passenger\'s id on the trip, e.g. "p1"'),
    name: z.string(),
    birthDate: z.string(),
    type: z.enum(["adult", "child", "infant"]),
    assistance: z.boolean(),
    lapOf: z.string().nullable().describe("for a lap infant, the passenger whose lap it is"),
    seats: z.array(z.object({ flightNumber: z.string(), date: z.string(), seat: z.string(), kind: seatKind(), fee: z.number() })).describe("seats chosen; a flight with none is seated at check-in"),
    checkedBags: z.number().int().describe("checked bags on each direction"),
  });

const loyalty = () => z.object({ memberNumber: z.string(), tier: z.enum(["breeze", "gale"]) }).nullable().describe("the membership the trip is priced with, if any");

export const quoteOutput = () => ({
  quoteId: z.string().describe("what book_trip takes"),
  expiresAt: z.string().describe("when the quote stops being good, ISO 8601"),
  currency: z.literal("USD"),
  cabin: cabin(),
  fareFamily: fareFamily(),
  itineraries: z.array(tripItinerary()),
  passengers: z.array(tripPassenger()),
  extras: z.array(extra()),
  loyalty: loyalty(),
  priceLines: z.array(priceLine()),
  total: money("everything the trip costs"),
  creditApplied: money("travel credit taken off"),
  due: money("what the card is charged when it is booked"),
  terms: z.object({ fareFamily: fareFamily(), changes: z.string(), refunds: z.string(), policies: z.array(z.string()).describe("the policy pages the terms are written on") }),
});

export const tripOutput = () => ({
  id: z.string().describe("the booking reference"),
  email: z.string(),
  status: z.enum(["confirmed", "cancelled"]),
  state: z.enum(["upcoming", "in-progress", "completed", "cancelled"]),
  tripType: z.enum(["one-way", "round-trip"]),
  origin: z.string(),
  destination: z.string(),
  departureDate: z.string(),
  bookedAt: z.string(),
  cancelledAt: z.string().nullable(),
  freeCancellationUntil: z.string(),
  cabin: cabin(),
  fareFamily: fareFamily(),
  itineraries: z.array(tripItinerary()),
  passengers: z.array(tripPassenger()),
  extras: z.array(extra()),
  loyalty: loyalty(),
  priceLines: z.array(priceLine()),
  total: money("everything the trip has cost"),
  creditApplied: money("travel credit spent on it"),
  payments: z.array(z.object({ chargeId: z.string(), amount: z.number(), for: z.enum(["booking", "change"]) })),
  changes: z.array(z.object({ at: z.string(), kinds: z.array(z.string()), charged: z.number(), credited: z.number(), lines: z.array(priceLine()) })),
  refund: z.object({ method: z.enum(["card", "credit", "none"]), amount: z.number(), rule: z.string(), toCard: z.number(), toCredit: z.number() }).nullable().describe("what cancelling gave back; null while the trip stands"),
  disruptions: z.array(z.object({ direction: direction(), flightNumber: z.string(), date: z.string(), status: z.enum(["cancelled", "delayed"]), delayMinutes: z.number().int(), reason: z.string() })).describe("flights of the trip that are cancelled or badly delayed"),
  cancellation: z
    .object({ allowed: z.boolean(), method: z.enum(["card", "credit", "none"]).optional(), amount: z.number().optional(), rule: z.string().optional(), code: z.string().optional(), message: z.string().optional() })
    .describe("what cancelling now would give back and how, or why the trip cannot be cancelled online"),
  version: z.number().int(),
});

export const changeQuoteOutput = () => ({
  quoteId: z.string().describe("what change_trip takes"),
  expiresAt: z.string(),
  currency: z.literal("USD"),
  tripId: z.string(),
  kinds: z.array(z.string()).describe("what the change is: rebook, seats, bags, extras, name"),
  priceLines: z.array(priceLine()),
  due: money("what the card is charged; 0 for a change that costs nothing"),
  credit: money("travel credit the change gives back"),
  after: z.object({ itineraries: z.array(tripItinerary()), passengers: z.array(tripPassenger()), extras: z.array(extra()), total: z.number() }).describe("the trip as the change would leave it"),
});

export const policySummary = () => ({ id: z.string(), title: z.string(), summary: z.string() });
export const policyOutput = () => ({ ...policySummary(), sections: z.array(z.object({ heading: z.string(), body: z.array(z.string()) })) });
export const membershipOutput = () => ({ memberNumber: z.string(), tier: z.enum(["breeze", "gale"]), tierName: z.string(), since: z.number().int(), benefits: z.array(z.string()) });
export const creditsOutput = () => ({
  ...pageShape({ id: z.string(), email: z.string(), amount: z.number(), remaining: z.number(), reason: z.string(), tripId: z.string().nullable(), issuedAt: z.string() }),
  balance: money("travel credit the account can spend"),
});
