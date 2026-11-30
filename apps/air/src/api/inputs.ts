import { air } from "@benchme/scenarios";
import { listShape, paymentShape } from "@benchme/site-kit";
import { z } from "zod";

/**
 * What the site takes in, as the REST API, the tools and (in phase B) the pages' forms all take it: one shape per
 * request, so every door accepts the same thing. Each is a factory: a fresh schema per use, so a tool that carries
 * two of them advertises no "$ref". Numbers are coerced, so a query string reads as a JSON body does.
 *
 * The shapes say what a request looks like, not what the airline allows: how many passengers a booking takes, how
 * many bags a passenger checks and who may sit where are the rules' to refuse, with a reason, not the schema's.
 */

const FARE_FAMILIES = ["basic", "standard", "flex", "business"] as const satisfies readonly air.FareFamilyId[];
const EXTRAS = ["priority", "lounge", "insurance"] as const satisfies readonly air.ExtraId[];
const CABINS = ["economy", "business"] as const satisfies readonly air.Cabin[];
const STATES = ["upcoming", "in-progress", "completed", "cancelled"] as const satisfies readonly air.TripState[];

export const dateOf = (what: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a date as YYYY-MM-DD").describe(`${what}, YYYY-MM-DD`);
export const timeOf = (what: string) => z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "a time as HH:MM").describe(`${what}, HH:MM in 24-hour time`);
const flightNumberOf = () => z.string().min(1).describe('a flight number, e.g. "TM204"');
const itineraryIdOf = (what: string) => z.string().min(1).describe(`${what}: an itinerary id from search_flights`);
const tripIdOf = () => z.string().min(1).describe("the trip's booking reference, from list_trips or book_trip");
const passengerIdOf = () => z.string().min(1).describe('a passenger of the trip by id, e.g. "p1", from get_trip');

/** Who travels, by count: what a search and an itinerary are priced for before anyone is named. */
export const partyShape = () => ({
  adults: z.coerce.number().int().min(0).max(20).default(1).describe("passengers aged 12 or over; 1 unless given"),
  children: z.coerce.number().int().min(0).max(20).default(0).describe("passengers aged 2 to 11"),
  infants: z.coerce.number().int().min(0).max(20).default(0).describe("infants under 2, travelling on a lap"),
});

export const searchShape = () => ({
  origin: z.string().min(1).describe("where from: a city name or an airport code"),
  destination: z.string().min(1).describe("where to: a city name or an airport code"),
  date: dateOf("the date to fly"),
  ...partyShape(),
  cabin: z.enum(CABINS).default("economy").describe("the cabin to price; economy unless given"),
  maxStops: z.coerce.number().int().min(0).max(1).optional().describe("0 for nonstop flights only"),
  departAfter: timeOf("leave at this time or later").optional(),
  departBefore: timeOf("leave at this time or earlier").optional(),
  arriveBy: timeOf("arrive at this time or earlier").optional(),
  sort: z.enum(air.SEARCH_SORTS).default("price").describe("the order of the results; cheapest first unless given"),
  ...listShape(),
});

export const itineraryShape = () => ({ itineraryId: itineraryIdOf("the itinerary"), ...partyShape() });
export const departureShape = () => ({ flightNumber: flightNumberOf(), date: dateOf("the date the flight leaves") });
export const policyShape = () => ({ policyId: z.string().min(1).describe("a policy page's id, from list_policies") });

const seatChoice = () => z.object({ flightNumber: flightNumberOf(), seat: z.string().min(1).describe('a seat from get_seat_map, e.g. "12A"') }).strict();

const passenger = () =>
  z
    .object({
      name: z.string().describe("the passenger's full name"),
      birthDate: dateOf("the passenger's date of birth"),
      assistance: z.boolean().optional().describe("true for a passenger who needs assistance at the airport or on board"),
      checkedBags: z.coerce.number().int().min(0).max(9).optional().describe("checked bags to bring on each direction; none unless given"),
      seats: z.array(seatChoice()).max(8).optional().describe("seats to choose, one per flight; none unless given"),
    })
    .strict();

export const tripRequestShape = () => ({
  outboundItineraryId: itineraryIdOf("the flights out"),
  returnItineraryId: itineraryIdOf("the flights back, for a round trip").optional(),
  fareFamily: z.enum(FARE_FAMILIES).describe("the fare to buy: basic, standard or flex in economy, or business"),
  passengers: z.array(passenger()).max(20).describe("everyone travelling, each with their name and date of birth"),
  extras: z.array(z.enum(EXTRAS)).max(3).optional().describe("extras to add for everyone on the trip; none unless given"),
  applyCredit: z.boolean().optional().describe("true to spend the account's travel credit on the trip, as far as it goes"),
});

export const bookShape = () => ({ quoteId: z.string().min(1).describe("the quote to book, from quote_trip"), payment: paymentShape() });

export const listTripsShape = () => ({ state: z.enum(STATES).optional().describe("only trips in this state; every trip unless given"), ...listShape() });
export const tripShape = () => ({ tripId: tripIdOf() });

/** What to change about a trip: any of these, together or alone. */
export const changeRequestShape = () => ({
  rebook: z
    .object({ direction: z.enum(["outbound", "return"]).describe("which direction of the trip to move"), itineraryId: itineraryIdOf("the flights to move to") })
    .strict()
    .optional()
    .describe("move one direction of the trip to other flights"),
  seats: z
    .array(z.object({ passengerId: passengerIdOf(), flightNumber: flightNumberOf(), seat: z.string().min(1).describe('a seat from get_seat_map, e.g. "12A"') }).strict())
    .max(40)
    .optional()
    .describe("seats to choose or change"),
  addBags: z
    .array(z.object({ passengerId: passengerIdOf(), count: z.coerce.number().int().min(1).max(9).describe("how many more checked bags") }).strict())
    .max(20)
    .optional()
    .describe("more checked bags, per passenger"),
  addExtras: z.array(z.enum(EXTRAS)).max(3).optional().describe("extras to add for everyone on the trip"),
  correctName: z.object({ passengerId: passengerIdOf(), name: z.string().describe("the passenger's name, spelled correctly") }).strict().optional().describe("correct the spelling of a passenger's name"),
});

export const changeQuoteShape = () => ({ tripId: tripIdOf(), ...changeRequestShape() });
export const changeShape = () => ({
  quoteId: z.string().min(1).describe("the change to make, from quote_trip_change"),
  payment: paymentShape().optional().describe("what to pay with, for a change that costs something: { methodId } for a saved method, or { card } for a card typed in"),
});
