import { TICKETS_ACCESS_FEATURES, TICKETS_FARES, TICKETS_TICKET_TYPES } from "@benchme/scenarios";
import { priceSpecificationShape, reservationSummaryShape } from "@benchme/site-kit";
import { z } from "zod";

/**
 * What Orrowen's `common` tools take and answer with: the events-and-ticketing domain of the WebMCP common-tools
 * catalog in its own names (eventId, offerId, startDate, venueName, eventStatus, seatSection), with the fields this
 * site adds, each named the same way. An event of the catalog is one showing here: a film or a show at one venue at
 * one time. Factories, as every shared shape is.
 */
export const EVENT_CATEGORIES = ["film", "music", "theater", "comedy", "family"] as const;
export const EVENT_STATUSES = ["EventScheduled", "EventRescheduled", "EventCancelled"] as const;
export const EVENT_SORTS = ["date", "price_asc"] as const;
export const VIDEO_FORMATS = ["2d", "3d", "large"] as const;

const count = () => z.coerce.number().int().min(0).optional();
const typePrices = () => z.record(z.number()).describe("Ticket type to its price.");

/** Who the tickets are for and where they sit: said in the call that holds or buys, never in a step of its own. */
export const partyShape = () => ({
  ticketTypes: z
    .object({ adult: count(), child: count(), student: count(), senior: count(), family: count() })
    .strict()
    .optional()
    .describe("Tickets by type when not all adult, e.g. {adult: 2, child: 1}; family is sold four seats at a time. Left out: the offer's quantity as adults."),
  seats: z.array(z.string().min(1)).optional().describe("Seats by name (F7) in place of the best seats together: one per ticket, in the order adult, child, student, senior, family."),
  wheelchairUsers: z.coerce.number().int().min(0).optional().describe("How many of the party use a wheelchair."),
});

/** What a purchase adds to its tickets. An exchange keeps the order's own. */
export const addOnsShape = () => ({
  fare: z.enum(TICKETS_FARES).optional().describe("Default standard."),
  extras: z
    .array(z.object({ extraId: z.string().min(1), quantity: z.coerce.number().int().min(1).optional() }).strict())
    .optional()
    .describe("Extras to add, of those get_ticket_offers lists. None unless the user asked."),
});

export const ticketOfferShape = () => ({
  offerId: z.string(),
  name: z.string().describe("The section's name, e.g. 'Standard', 'Stalls'."),
  seatSection: z.string(),
  price: z.number().describe("One adult ticket there, before the booking fee."),
  memberPrice: z.number().optional().describe("The same for a Reel Club member."),
  priceCurrency: z.string(),
  seatsTogether: z.number().int().describe("The most free places side by side there."),
  wheelchairSpaces: z.number().int().optional().describe("In an offer for wheelchair users: the wheelchair spaces on sale there, each with its companion seat."),
});

export const eventSummaryShape = () => ({
  eventId: z.string().describe("One showing: a film or a show at one venue at one time."),
  name: z.string(),
  startDate: z.string().describe("Local to the venue, YYYY-MM-DDTHH:MM."),
  venueName: z.string(),
  addressLocality: z.string().describe("City."),
  eventStatus: z.enum(EVENT_STATUSES),
  previousStartDate: z.string().optional().describe("Where a moved showing was before."),
  availability: z.enum(["InStock", "SoldOut"]).optional(),
  remainingAttendeeCapacity: z.number().int().optional(),
  lowPrice: z.number().optional().describe("The cheapest adult ticket; the booking fee is added to an order."),
  memberLowPrice: z.number().optional(),
  priceCurrency: z.string().optional(),
  category: z.enum(EVENT_CATEGORIES),
  typicalAgeRange: z.string().describe("The film's rating or the show's age rule, e.g. 'PG', '16+'."),
  durationMinutes: z.number().int(),
  inLanguage: z.string(),
  subtitleLanguage: z.string().optional(),
  videoFormat: z.enum(VIDEO_FORMATS).optional().describe("Films only; large is the Vista screen."),
  accessibilityFeature: z.array(z.enum(TICKETS_ACCESS_FEATURES)).optional(),
  showtimeCount: z.number().int().optional().describe("Set when several titles matched: how many showings of this one match. This is its next."),
  offers: z.array(z.object(ticketOfferShape())).optional().describe("Present when quantity was given: up to three sections that seat the party together, cheapest first."),
});

export const eventDetailShape = () => ({
  event: z.object(eventSummaryShape()),
  description: z.string().describe("The film's or the show's own text."),
  genre: z.string(),
  performers: z.array(z.string()),
  doorTime: z.string(),
  ageRestriction: z.string().describe("Who may come, as the site states it."),
  interval: z.boolean(),
  eventStatusReason: z.string().optional().describe("Why it was cancelled or moved."),
  ticketTypes: z.array(z.object({ ticketType: z.enum(TICKETS_TICKET_TYPES), name: z.string(), priceShare: z.number().describe("Its share of the adult price."), eligibility: z.string(), atTheDoor: z.string().optional().describe("What is checked at the door.") })),
  address: z.object({ streetAddress: z.string(), addressLocality: z.string() }),
  venue: z.object({
    venueId: z.string(),
    name: z.string(),
    screen: z.string(),
    stepFree: z.boolean(),
    lift: z.boolean(),
    accessibleToilets: z.boolean(),
    hearingLoop: z.boolean(),
    accessibilityNotes: z.string(),
    parking: z.object({ price: z.number(), note: z.string() }).optional(),
  }),
  alsoAt: z.array(z.object({ venueName: z.string(), addressLocality: z.string(), showtimeCount: z.number().int(), firstDate: z.string(), lastDate: z.string() })).describe("Every venue it is on at from now."),
});

export const extraShape = () => ({ extraId: z.string(), name: z.string(), description: z.string(), price: z.number(), per: z.enum(["each", "order", "ticket"]) });

export const ticketOffersShape = () => ({
  eventId: z.string(),
  offers: z.array(z.object(ticketOfferShape())).describe("One for each section that seats the party together, cheapest first."),
  sections: z.array(z.object({ seatSection: z.string(), name: z.string(), onRequest: z.boolean().describe("Never chosen unless asked for by name."), availableSeats: z.number().int(), seatsTogether: z.number().int(), ticketPrices: typePrices(), memberTicketPrices: typePrices().optional() })).describe("Every section, with or without room."),
  seatRows: z.array(z.object({ seatRow: z.string(), seatSection: z.string(), layout: z.string().describe("One character a place, left to right; seats are numbered from 1 along it, skipping aisles (_)."), freeSeats: z.string().describe("Seat numbers on sale, as ranges: '1-4,7'.") })),
  layoutLegend: z.record(z.string()).describe("What each character of a layout is."),
  standingAreas: z.array(z.object({ name: z.string(), seatSection: z.string(), availablePlaces: z.number().int() })),
  wheelchairSpaces: z.array(z.object({ seat: z.string(), companionSeat: z.string().optional(), status: z.string() })),
  bookingFee: z.object({ perTicket: z.number(), maxPerOrder: z.number() }).describe("Added to an order; begin_checkout gives the exact total."),
  flexFareSupplement: z.number().optional().describe("Per ticket, where the flex fare is sold."),
  extras: z.array(z.object(extraShape())).describe("What can be added to an order here."),
  maxTickets: z.number().int(),
});

export const priceLineShape = () => ({ name: z.string(), price: z.number() });
export const ticketLineShape = () => ({ ticketType: z.enum(TICKETS_TICKET_TYPES), seat: z.string().optional(), standingArea: z.string().optional(), seatSection: z.string(), price: z.number() });
const extraLineShape = () => ({ extraId: z.string(), name: z.string(), quantity: z.number().int(), price: z.number().describe("For that quantity.") });

/** What an order or a hold is made of, line by line. */
const itemisedShape = () => ({
  tickets: z.array(z.object(ticketLineShape())),
  extras: z.array(z.object(extraLineShape())).optional(),
  priceBreakdown: z.array(z.object(priceLineShape())).describe("Every line of the total."),
  fare: z.enum(TICKETS_FARES),
  memberPrice: z.boolean().describe("Whether it was priced for a Reel Club member."),
});

export const checkoutShape = () => ({
  offerId: z.string().describe("The held offer: reserve_tickets buys exactly this, update_reservation makes the exchange."),
  reservationStatus: z.enum(["ReservationHold"]),
  eventId: z.string(),
  name: z.string(),
  startDate: z.string(),
  venueName: z.string(),
  ...itemisedShape(),
  totalPrice: z.number(),
  priceCurrency: z.string(),
  amountDue: z.number().describe("What paying charges: the total, or for an exchange the difference and the fee."),
  exchange: z
    .object({ reservationId: z.string(), credit: z.number().describe("What the tickets given up are worth."), priceDifference: z.number(), forfeited: z.number().describe("Credit above the new tickets, which is not paid back."), changeFee: z.number(), freeExchange: z.boolean() })
    .optional(),
  validUntil: z.string().describe("The places are held and the price fixed until then."),
  exchangeableUntil: z.string(),
  refundableUntil: z.string().optional(),
  checkoutPath: z.string().describe("The hold's payment page, as a path on this site."),
});

export const eventReservationShape = () => ({
  ...reservationSummaryShape(),
  name: z.string().describe("The film or the show."),
  eventId: z.string().optional(),
  eventStatus: z.enum(EVENT_STATUSES).optional(),
  venueName: z.string().optional(),
  addressLocality: z.string().optional(),
  seats: z.array(z.string()).optional(),
  numTickets: z.number().int().optional(),
  fare: z.enum(TICKETS_FARES).optional(),
  refundIfCancelledNow: z.number().optional().describe("What cancelling now would give back."),
  refundableUntil: z.string().optional(),
  modifiable: z.boolean().optional().describe("Whether it can still be exchanged."),
  exchangeableUntil: z.string().optional(),
});

export const reservationDetailShape = () => ({
  reservation: z.object(eventReservationShape()),
  ...itemisedShape(),
  totalPaid: z.number().describe("Everything charged: the purchase and each exchange."),
  doorTime: z.string(),
  screen: z.string(),
  previousStartDate: z.string().optional(),
  eventStatusReason: z.string().optional(),
  exchanges: z.array(z.object({ fromEventId: z.string(), toEventId: z.string(), changeFee: z.number(), priceDifference: z.number(), freeExchange: z.boolean(), date: z.string() })).optional(),
  refund: z.object({ ...priceSpecificationShape(), reason: z.string(), date: z.string() }).optional(),
  cancellationPolicy: z.string(),
  instructions: z.string(),
});
