import { z } from "zod";

/**
 * What the tools answer with, as shapes for the catalog (`output`). Factories, as every shared shape is: a fresh
 * schema wherever one is used, so no published schema carries a "$ref". A result is not held to these at call time;
 * they are what a reader of compose/specs/tools/tickets.json is told to expect.
 */
const money = (what: string) => z.number().describe(`${what}, in dollars`);
const venueRef = () => z.object({ id: z.string(), name: z.string(), city: z.string() });
const change = () => z.object({ kind: z.enum(["cancelled", "rescheduled"]), reason: z.string(), announcedOn: z.string(), from: z.object({ date: z.string(), time: z.string() }).optional() }).nullable().describe("set when the showing was cancelled or moved; a moved one says where it was before");

const eventCore = () => ({
  id: z.string(),
  kind: z.string(),
  title: z.string(),
  genre: z.string(),
  ageRule: z.string().describe("the film's rating or the live event's age rule"),
  runtimeMinutes: z.number(),
  language: z.string(),
  subtitles: z.string().nullable(),
  formats: z.array(z.string()),
});

export const eventSummaryShape = () => ({
  ...eventCore(),
  cities: z.array(z.string()).describe("where it is on, among the showings the search kept"),
  showings: z.number().describe("how many showings the search kept"),
  next: z.object({ showingId: z.string(), date: z.string(), time: z.string(), city: z.string() }).nullable(),
  fromPrice: money("the cheapest adult ticket among them").nullable(),
});

export const eventShape = () => ({
  ...eventCore(),
  tagline: z.string(),
  synopsis: z.string(),
  interval: z.boolean(),
  people: z.array(z.object({ role: z.string(), name: z.string() })),
  ageLabel: z.string(),
  ageStatement: z.string().describe("who may come, as the site states it"),
  ticketTypes: z.array(z.string()),
  ticketTypeDetails: z.array(z.object({ type: z.string(), label: z.string(), share: z.number().describe("the share of the adult price"), whoFor: z.string(), atTheDoor: z.string().nullable().describe("what is checked at the door") })),
  venues: z.array(z.object({ id: z.string(), name: z.string(), city: z.string(), showings: z.number(), firstDate: z.string(), lastDate: z.string() })).describe("where it is on from now"),
});

export const showtimeShape = () => ({
  id: z.string().describe("the showtime's id, for get_seat_map and hold_seats"),
  eventId: z.string(),
  title: z.string(),
  kind: z.string(),
  ageRule: z.string(),
  runtimeMinutes: z.number(),
  venue: z.object({ id: z.string(), name: z.string(), city: z.string(), neighbourhood: z.string() }),
  screen: z.string(),
  date: z.string().describe("YYYY-MM-DD"),
  time: z.string().describe("HH:MM, when the programme or the performance starts"),
  doorsTime: z.string().describe("HH:MM"),
  format: z.string(),
  language: z.string(),
  subtitles: z.string().nullable(),
  access: z.array(z.string()).describe("captioned, audio-described, relaxed"),
  band: z.string(),
  bandLabel: z.string(),
  adultFrom: money("the cheapest adult ticket on general sale"),
  memberFrom: money("the same for a Reel Club member").nullable(),
  status: z.enum(["on-sale", "sold-out", "cancelled", "started"]),
  change: change(),
  seatsLeft: z.number(),
});

const priceList = () => z.record(z.number()).describe("ticket type to price, in dollars");

export const seatMapShape = () => ({
  showing: z.object(showtimeShape()),
  legend: z.record(z.string()).describe("what each character of a row's layout is"),
  rows: z.array(
    z.object({
      row: z.string(),
      section: z.string(),
      tier: z.string().describe("the tier of the row's ordinary seats; premium, recliner and restricted-view seats are in their own"),
      layout: z.string().describe("one character a place, left to right; seats are numbered from 1 along it, skipping the aisles (_)"),
      free: z.string().describe('seat numbers on general sale, as ranges, e.g. "1-4,7"'),
      taken: z.string().describe("seat numbers sold or held"),
      kept: z.string().describe("seat numbers kept for wheelchair users and their companions"),
    }),
  ),
  areas: z.array(z.object({ code: z.string(), name: z.string(), tier: z.string(), capacity: z.number(), free: z.number() })).describe("standing areas"),
  tiers: z.array(z.object({ tier: z.string(), name: z.string(), onRequest: z.boolean(), free: z.number(), largestBlock: z.number().describe("the most free seats side by side in one row"), prices: priceList(), memberPrices: priceList().nullable() })),
  wheelchairSpaces: z.array(z.object({ space: z.string(), companion: z.string().nullable(), status: z.string() })),
  bookingFee: z.object({ perTicket: z.number(), cap: z.number() }),
  flexSupplement: z.number().nullable(),
  extras: z.array(z.object({ code: z.string(), name: z.string(), detail: z.string(), price: z.number(), per: z.enum(["each", "order", "ticket"]) })).describe("what can be added to an order here; nothing is added unless asked for"),
  maxTickets: z.number(),
  holdMinutes: z.number(),
});

const ticketLine = () => z.object({ seat: z.string().nullable(), area: z.string().nullable().describe("the standing area, for a standing place"), tier: z.string(), type: z.string(), price: z.number() });
const extraLine = () => z.object({ code: z.string(), name: z.string(), quantity: z.number(), unitPrice: z.number(), total: z.number() });
const sums = () => ({
  ticketsTotal: money("the tickets"),
  flexTotal: money("the flex supplement"),
  bookingFee: money("the booking fee"),
  extrasTotal: money("the extras"),
  total: money("all of the above"),
});

export const holdOutputShape = () => ({
  id: z.string().describe("the hold's id, for buy_tickets or exchange_tickets"),
  status: z.enum(["active", "expired", "used", "released"]),
  expiresAt: z.string().describe("when the hold runs out (ISO 8601)"),
  showingId: z.string(),
  eventId: z.string(),
  title: z.string(),
  venue: venueRef(),
  screen: z.string(),
  date: z.string(),
  time: z.string(),
  doorsTime: z.string(),
  seats: z.array(z.string()),
  area: z.string().nullable(),
  tickets: z.array(ticketLine()),
  extras: z.array(extraLine()),
  fare: z.string(),
  member: z.boolean().describe("whether it was priced for a Reel Club member"),
  ...sums(),
  exchange: z
    .object({ orderId: z.string(), credit: z.number(), newTickets: z.number(), difference: z.number(), forfeited: z.number(), fee: z.number(), free: z.boolean(), due: z.number() })
    .nullable()
    .describe("the exchange's sums, when the hold is for one"),
  due: money("what paying for the hold charges"),
  terms: z.object({ exchangeableUntil: z.string(), refundableUntil: z.string().nullable() }).describe("the deadlines the tickets are sold on (ISO 8601)"),
});

export const orderShape = () => ({
  id: z.string(),
  email: z.string(),
  status: z.enum(["confirmed", "refunded"]),
  placedAt: z.string(),
  event: z.object({ id: z.string(), title: z.string(), kind: z.string(), ageRule: z.string() }),
  showing: z.object({ id: z.string(), date: z.string(), time: z.string(), doorsTime: z.string(), format: z.string(), status: z.enum(["scheduled", "cancelled", "rescheduled"]), change: change(), venue: venueRef(), screen: z.string() }),
  upcoming: z.boolean().describe("whether the showing has yet to start"),
  fare: z.string(),
  member: z.boolean(),
  seats: z.array(z.string()),
  tickets: z.array(ticketLine()),
  extras: z.array(extraLine()),
  ...sums(),
  paid: money("everything charged for the order"),
  payments: z.array(z.object({ chargeId: z.string(), kind: z.enum(["purchase", "exchange"]), amount: z.number() })),
  exchanges: z.array(z.object({ fromShowingId: z.string(), toShowingId: z.string(), fee: z.number(), difference: z.number(), free: z.boolean(), on: z.string() })),
  refund: z.object({ amount: z.number(), reason: z.string(), on: z.string() }).nullable(),
  terms: z.object({ canExchange: z.boolean(), exchangeableUntil: z.string().nullable(), canRefund: z.boolean(), refundableUntil: z.string().nullable(), refundAmount: z.number().nullable() }).describe("what can still be done with the order, as of now"),
});

export const venueSummaryShape = () => ({
  id: z.string(),
  name: z.string(),
  kind: z.enum(["cinema", "live"]),
  city: z.string(),
  neighbourhood: z.string(),
  address: z.string(),
  about: z.string(),
  access: z.object({ stepFree: z.boolean(), lift: z.boolean(), accessibleToilets: z.boolean(), hearingLoop: z.boolean(), notes: z.string() }),
  parking: z.object({ price: z.number(), note: z.string() }).nullable(),
  extras: z.array(z.string()),
});

export const membershipShape = () => ({
  member: z.boolean(),
  name: z.string(),
  monthly: z.number(),
  joinedOn: z.string().nullable(),
  month: z.object({ from: z.string(), to: z.string() }).nullable().describe("the membership month today is in"),
  freeExchangesPerMonth: z.number(),
  freeExchangesLeft: z.number(),
});
