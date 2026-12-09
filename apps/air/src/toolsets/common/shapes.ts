import { air } from "@benchme/scenarios";
import { commonListShape, priceSpecificationShape, reservationSummaryShape } from "@benchme/site-kit";
import { z } from "zod";

/**
 * What Tallowmere Air's `common` tools take and answer with: the flight tools of the WebMCP common-tools catalog's
 * transportation domain in its own names (departureAirport, flightOfferId, numAdults, cabinClass, flightNumber),
 * with the few fields this airline adds, each named the same way. Factories, as every shared shape is.
 */
export const CABIN_CLASSES = ["economy", "business"] as const satisfies readonly air.Cabin[];
export const FLIGHT_SORTS = ["price_asc", "departure_time", "arrival_time", "duration"] as const;
export const EXTRA_IDS = ["priority", "lounge", "insurance"] as const satisfies readonly air.ExtraId[];
export const SEATING_TYPES = ["standard", "extra-legroom", "exit", "bassinet", "business"] as const satisfies readonly air.SeatKind[];
export const FLIGHT_STATUSES = ["on_time", "delayed", "cancelled", "departed", "landed"] as const;
export const DIRECTIONS = ["outbound", "return"] as const satisfies readonly air.Direction[];
export const INCLUDES = ["availableSeats"] as const;
/** The fares by the names a fare table shows them under: Basic, Standard, Flex, Business. */
export const FARE_NAMES = air.FARE_FAMILY_INFO.map((fare) => fare.name) as [string, ...string[]];

const date = () => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a date as YYYY-MM-DD");
const time = () => z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "a time as HH:MM");
const extraIds = (what: string) => z.array(z.enum(EXTRA_IDS)).optional().describe(what);
const seatChoices = (what: string) => z.array(z.object({ passengerName: z.string(), flightNumber: z.string(), seatNumber: z.string() }).strict()).optional().describe(what);
const bagChoices = (what: string) => z.array(z.object({ passengerName: z.string(), numBags: z.coerce.number().int().min(1) }).strict()).optional().describe(what);

export const reservationIdShape = () => z.string().min(1).describe("The booking reference shown to the user.");
export const flightDateShape = date;
export const includeShape = () => z.array(z.enum(INCLUDES)).optional().describe("availableSeats: also the free seats of each flight, and what each kind costs.");

export const flightSearchShape = () => ({
  departureAirport: z.string().min(1).describe("City name or airport code."),
  arrivalAirport: z.string().min(1).describe("City name or airport code."),
  departureDate: date().describe("YYYY-MM-DD."),
  numAdults: z.coerce.number().int().min(0).default(1).describe("Aged 12 or over."),
  numChildren: z.coerce.number().int().min(0).default(0).describe("Aged 2 to 11."),
  numInfants: z.coerce.number().int().min(0).default(0).describe("Under 2, on a lap."),
  cabinClass: z.enum(CABIN_CLASSES).default("economy"),
  fareName: z.enum(FARE_NAMES).optional().describe("Only offers on this fare."),
  maxStops: z.coerce.number().int().min(0).max(1).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  departAfter: time().optional().describe("HH:MM, 24-hour."),
  departBefore: time().optional(),
  arriveBy: time().optional(),
  sort: z.enum(FLIGHT_SORTS).default("price_asc"),
  ...commonListShape(),
});

/** Who a trip is for, and its way back: what a quote and a reservation both take beside the offer. */
export const partyShape = () => ({
  returnFlightOfferId: z.string().min(1).optional().describe("Round trip: an offer of the flights back, from a second search, on the same fare for the same travellers."),
  passengerNames: z.array(z.string()).optional().describe("Who travels, by name as get_account gives them (the account holder, the people they live with). Left out: the account holder alone. Must match the offer's passenger count."),
});

/** What the travellers choose: what a quote prices, and fixes for the reservation made of it. */
export const choicesShape = () => ({
  seats: seatChoices("Seats to choose, e.g. 12A. None unless the user asked."),
  checkedBags: bagChoices("Checked bags on each direction. None unless the user asked."),
  extraIds: extraIds("Priority boarding, a lounge pass or travel insurance, for everyone. None unless the user asked."),
  useTravelCredit: z.boolean().optional().describe("Spend the account's travel credit on it, as far as it goes."),
});

/** What can be changed about a reservation: any of these, together or alone. A change quote and a change take the same. */
export const changeOptionsShape = () => ({
  reservationId: reservationIdShape(),
  flightOfferId: z.string().min(1).optional().describe("Move one direction to this offer's flights (search_flights, same route). The fare and the passengers stay the reservation's."),
  direction: z.enum(DIRECTIONS).default("outbound").describe("The direction flightOfferId moves."),
  seats: seatChoices("Seats to choose or change, e.g. 12A."),
  addCheckedBags: bagChoices("More checked bags, on each direction still to fly."),
  extraIds: extraIds("Extras to add, for everyone."),
});

export const flightSegmentShape = () => ({
  flightNumber: z.string(),
  departureAirport: z.string().describe("Airport code."),
  arrivalAirport: z.string().describe("Airport code."),
  departureTime: z.string().describe("Local, YYYY-MM-DDTHH:MM."),
  arrivalTime: z.string(),
});

export const flightItineraryShape = () => ({
  duration: z.string().describe("ISO 8601, e.g. PT1H25M."),
  stops: z.number().int(),
  layoverMinutes: z.number().int().optional().describe("Time to change planes."),
  segments: z.array(z.object(flightSegmentShape())),
});

/** A fare's conditions, as an offer and a quote state them. */
export const fareShape = () => ({
  cabinClass: z.enum(CABIN_CLASSES),
  fareName: z.string().describe("Basic, Standard, Flex or Business."),
  refundable: z.boolean().describe("Cancelling gives money back to the card, not travel credit or nothing."),
  changeable: z.boolean().describe("The flights can be moved."),
  checkedBagsIncluded: z.number().int().describe("Per passenger."),
});

export const flightOfferShape = () => ({
  flightOfferId: z.string(),
  totalPrice: z.number().describe("All passengers, taxes and fees included. Seats, bags and extras are on top."),
  priceCurrency: z.string(),
  ...fareShape(),
  seatsLeft: z.number().int().describe("Seats left at this price."),
  itineraries: z.array(z.object(flightItineraryShape())).describe("One per direction."),
});

export const priceLineShape = () => ({ name: z.string(), price: z.number() });

export const passengerShape = () => ({
  passengerName: z.string(),
  passengerType: z.enum(["adult", "child", "infant"]),
  numCheckedBags: z.number().int().describe("On each direction."),
  seats: z.array(z.object({ flightNumber: z.string(), seatNumber: z.string(), seatingType: z.enum(SEATING_TYPES) })).describe("Chosen seats; a flight with none is seated at check-in."),
});

export const availableSeatsShape = () => ({
  flightNumber: z.string(),
  departureDate: z.string(),
  seats: z.array(z.object({ seatNumber: z.string(), seatingType: z.enum(SEATING_TYPES), position: z.enum(["window", "middle", "aisle"]) })).describe("Free seats in the fare's cabin, from the front."),
  seatFees: z.array(z.object({ seatingType: z.enum(SEATING_TYPES), name: z.string(), price: z.number() })).describe("What a seat of each kind costs on this fare, before any membership benefit."),
});

export const flightQuoteShape = () => ({
  flightOfferId: z.string().describe("Reserve exactly this price with reserve_flight."),
  name: z.string(),
  totalPrice: z.number(),
  priceCurrency: z.string(),
  priceBreakdown: z.array(z.object(priceLineShape())).describe("Every line of the total."),
  travelCreditApplied: z.number().optional(),
  amountDue: z.number().describe("What the saved payment method is charged when it is reserved."),
  validUntil: z.string().describe("The price is fixed until then."),
  ...fareShape(),
  fareConditions: z.string().describe("The fare's terms for changes and refunds."),
  loyaltyTier: z.string().optional().describe("The membership the price was made with."),
  passengers: z.array(z.object(passengerShape())),
  itineraries: z.array(z.object(flightItineraryShape())),
  extraIds: z.array(z.enum(EXTRA_IDS)),
  availableSeats: z.array(z.object(availableSeatsShape())).optional(),
});

export const flightReservationShape = () => ({
  ...reservationSummaryShape(),
  name: z.string().describe("The route and the flights out, e.g. 'Ostrand (OST) → Velmora (VLM), TM102'."),
  freeCancellationUntil: z.string().optional().describe("Until when cancelling gives everything back: 24 hours after booking, ISO 8601."),
  fareName: z.string().optional(),
  tripType: z.enum(["one-way", "round-trip"]).optional(),
  numPassengers: z.number().int().optional(),
  changeable: z.boolean().optional().describe("Whether the fare lets the flights be moved."),
  refundIfCancelledNow: z.number().optional().describe("What cancelling now would give back."),
  refundMethod: z.enum(["card", "credit", "none"]).optional().describe("card: to the card that paid. credit: as travel credit."),
  disrupted: z.boolean().optional().describe("A flight of it is cancelled or badly delayed."),
});

export const reservationDetailShape = () => ({
  reservation: z.object(flightReservationShape()),
  underName: z.string().optional().describe("The first passenger."),
  passengers: z.array(z.object(passengerShape())),
  itineraries: z.array(z.object({ direction: z.enum(DIRECTIONS), ...flightItineraryShape() })),
  extraIds: z.array(z.enum(EXTRA_IDS)).optional(),
  cancellationPolicy: z.string().optional().describe("What cancelling now gives back and how, or why it cannot be cancelled online."),
  priceBreakdown: z.array(z.object(priceLineShape())).optional(),
  travelCreditApplied: z.number().optional(),
  disruptions: z.array(z.object({ flightNumber: z.string(), departureDate: z.string(), flightStatus: z.enum(["cancelled", "delayed"]), delayMinutes: z.number().int(), delayReason: z.string() })).optional(),
  availableSeats: z.array(z.object(availableSeatsShape())).optional(),
});

export const changeQuoteShape = () => ({
  reservationId: z.string(),
  changes: z.array(z.string()).describe("What would change: rebook, seats, bags, extras, name."),
  priceBreakdown: z.array(z.object(priceLineShape())).describe("Every line of the change; money back is negative."),
  changeFee: z.number(),
  priceDifference: z.object(priceSpecificationShape()).describe("Positive: charged to a saved payment method. Negative: given back as travel credit."),
  newTotalPrice: z.number(),
  startTime: z.string().describe("The reservation as the change would leave it."),
  endTime: z.string(),
  validUntil: z.string(),
});

export const flightStatusShape = () => ({
  flightNumber: z.string(),
  flightStatus: z.enum(FLIGHT_STATUSES),
  departureAirport: z.string(),
  departureTime: z.string().describe("Scheduled, local, YYYY-MM-DDTHH:MM."),
  estimatedDepartureTime: z.string().optional(),
  arrivalAirport: z.string(),
  arrivalTime: z.string().describe("Scheduled."),
  estimatedArrivalTime: z.string().optional(),
  delayMinutes: z.number().int(),
  delayReason: z.string().optional(),
});

export const cancellationShape = () => ({
  reservationId: z.string(),
  reservationStatus: z.enum(["ReservationCancelled"]),
  refund: z.object(priceSpecificationShape()),
  penalty: z.object(priceSpecificationShape()).describe("What was kept."),
  refundMethod: z.enum(["card", "credit", "none"]).describe("card: to the card that paid. credit: as travel credit."),
  refundToCard: z.number(),
  refundToTravelCredit: z.number(),
});
