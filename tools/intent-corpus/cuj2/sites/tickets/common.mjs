/**
 * Orrowen's reference solutions in its `common@1` toolset (apps/tickets/src/toolsets/common): how each of the site's
 * own calls is made with the WebMCP common-tools catalog's event, ticket and reservation tools. One entry per tool of
 * the site's own that a journey calls; ../stays/common.mjs is the worked example, ../../toolsets.mjs the contract.
 *
 * What differs from the site's own tools, and so from a rename:
 *   - an event of the catalog is one SHOWING (its `eventId` is a showing's id). The site's own search, its event and
 *     its list of showtimes are all `search_events`, by a title, a venue or a city and dates; what a film or a show
 *     is (its rating, running time, language) is `get_event` of one of its showings;
 *   - places in one section of a showing for a party are ONE opaque `offerId` (apps/tickets/src/toolsets/common/offer-id.ts),
 *     which carries exactly what `hold_seats` took as fields. A hold is `begin_checkout`, and `reserve_tickets` and
 *     `update_reservation` take an offer as it was read or as a checkout held it, so a hold is a call a run may make
 *     and need not: it is made here, as the site's own solution makes it, and never published (`expected: false`);
 *   - a payment that names no method uses the first saved, so a run paying with the person's first card need not
 *     name it: the key then leaves `paymentMethodId` out;
 *   - a refusal answers with a standard code, with the site's own reason beside it: the reason is what a solution
 *     names, in both toolsets;
 *   - what a rating means is in every event's details (`ageRestriction`), and what a member's exchange costs is in
 *     the checkout of it: the help page about ratings and the membership need no call of their own;
 *   - nobody signs in, signs up or types a card through a tool: those calls have no counterpart (NONE).
 *
 * The events' titles and the venues' names are the scenario's catalogues', the same at every seed, and an id is its
 * name made a slug (`ticketsSlug`), so a call of the site's own that names an event or a venue by id is made here by
 * its title or name, as a person says them.
 */
import { ticketsSlug } from "../../../../../packages/scenarios/dist/index.js";
import { ticketsEvents } from "../../../../../packages/scenarios/dist/sites2/tickets/generate-events.js";
import { ticketsVenues } from "../../../../../packages/scenarios/dist/sites2/tickets/generate-venues.js";
import { toolsets } from "../../../../../apps/tickets/dist/mcp/tools.js";
import { offerIdOf, readOfferId } from "../../../../../apps/tickets/dist/toolsets/common/offer-id.js";
import { made, present } from "../../../calls.mjs";
import { again, call, pattern } from "../../solution.mjs";
import { NONE, defineTranslation, paymentAs } from "../../toolsets.mjs";
import { toolsFromRegistry } from "../../tools.mjs";
import { SITE } from "./kit.mjs";

const TOOLSET = "common@1";
const common = toolsets().list().find((set) => set.id === TOOLSET);
if (!common) throw new Error(`sites/tickets/common.mjs: the site publishes no ${TOOLSET} toolset`);

// Who and where a call names by id: the same at every seed (packages/scenarios/src/sites2/tickets).
const EVENTS = new Map(ticketsEvents(0).map((e) => [e.id, e]));
const VENUES = new Map(ticketsVenues(0).map((v) => [v.id, v]));
const eventOf = (id) => EVENTS.get(id) ?? fail(`no event ${id} in the scenario's catalogue`);
const venueOf = (id) => VENUES.get(id) ?? fail(`no venue ${id} in the scenario's catalogue`);
function fail(message) {
  throw new Error(message);
}

/** The site's kinds of event and its sorts in the catalog's words (apps/tickets/src/toolsets/common/map.ts). */
const CATEGORY_OF = { film: "film", concert: "music", theatre: "theater", comedy: "comedy", family: "family" };
const KIND_OF = Object.fromEntries(Object.entries(CATEGORY_OF).map(([kind, category]) => [category, kind]));
const SORT_OF = { soonest: "date", "price-low": "price_asc" };
const TICKET_TYPES = ["adult", "child", "student", "senior", "family"];
const only = (fields) => Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
/** An offer as a search or a showing's ticket offers answer it, or a held one: what `reserve_tickets` and `update_reservation` take. */
const OFFER = pattern("^(?:of|h)_");

/** The day or days a search or a listing is for, in the catalog's names. */
const days = (a) => only({ startDate: a.date ?? a.dateFrom, endDate: a.date ?? a.dateTo });
/** The format of a film's showing; a live one is said by what is on. */
const videoFormat = (format) => (["2d", "3d", "large"].includes(format) ? format : undefined);

/** What a search of the site's own asks, in the catalog's filters: a kind is a category, a city the location, a genre words of the query. */
const searchOf = (a) =>
  only({ query: [a.query, a.genre].filter(Boolean).join(" ") || undefined, location: a.city, ...days(a), category: CATEGORY_OF[a.kind], accessibilityFeature: a.access, videoFormat: videoFormat(a.format), sort: SORT_OF[a.sort], limit: a.limit, cursor: a.cursor });

/** A list of showtimes, as a search of showings: of one event by its title, and at a venue by its name or in a city. */
function listingOf(a) {
  const event = a.eventId === undefined ? undefined : eventOf(a.eventId);
  return only({
    query: event?.title,
    location: a.venueId === undefined ? a.city : venueOf(a.venueId).name,
    ...days(a),
    category: event && CATEGORY_OF[event.kind],
    accessibilityFeature: a.access,
    videoFormat: videoFormat(a.format),
    sort: SORT_OF[a.sort],
    limit: a.limit,
    cursor: a.cursor,
  });
}

/** The showing of `event` a search answered with first: what its details are read through. */
const showingIn = (answer, event) => answer.events.find((e) => e.name === event.title)?.eventId ?? fail(`search_events found no showing of ${event.title}`);

/**
 * The first offer a showing's ticket offers answer with, of a section the site sells without being asked for it by
 * name: the cheapest that seats the party together (or, for wheelchair users, the section of their spaces).
 */
function firstOffer(answer, showingId) {
  if (answer.eventId !== showingId) throw new Error(`the ticket offers read last are of ${answer.eventId}, not ${showingId}`);
  const offer = answer.offers.find((o) => !answer.sections.find((s) => s.seatSection === o.seatSection)?.onRequest);
  return offer?.offerId ?? fail(`${showingId} answers no offer for the party`);
}

/** The party of a hold in the catalog's terms: ticket types by count (left out when all are adults), seats by name in the order of their types. */
function partyOf(a) {
  const named = a.seats ? [...a.seats].sort((x, y) => TICKET_TYPES.indexOf(x.ticketType) - TICKET_TYPES.indexOf(y.ticketType)) : undefined;
  const types = named ? named.map((s) => s.ticketType) : TICKET_TYPES.flatMap((t) => Array.from({ length: a.bestAvailable?.[t] ?? 0 }, () => t));
  const counts = Object.fromEntries(TICKET_TYPES.filter((t) => types.includes(t)).map((t) => [t, types.filter((x) => x === t).length]));
  return { quantity: types.length, ticketTypes: types.every((t) => t === "adult") ? undefined : counts, seats: named?.map((s) => s.seat) };
}

/** The saved method a payment names; a card typed into a tool has no counterpart. */
function methodOf(payment) {
  if (payment?.card) throw new Error("a card typed into a tool has no counterpart in common@1: a person adds it on the site's payment methods page");
  return payment?.methodId;
}

/** The event a `get_event` made here is about: the name it also answers to (`stands`). */
const ABOUT = "event:";
const eventPageOf = (c) => (c.stands ?? []).find((name) => name.startsWith(ABOUT))?.slice(ABOUT.length);

// ─── What a template reads off an answer, as the site's own call would have given it ──────────────────────────────

const dateOf = (at) => at.slice(0, 10);
const timeOf = (at) => at.slice(11, 16);

/** A showing of a search as the site's own list of showtimes gives one. */
const showtimeOf = (e) => ({
  id: e.eventId,
  eventId: ticketsSlug(e.name),
  title: e.name,
  kind: KIND_OF[e.category],
  ageRule: e.typicalAgeRange,
  runtimeMinutes: e.durationMinutes,
  venue: { name: e.venueName, city: e.addressLocality },
  date: dateOf(e.startDate),
  time: timeOf(e.startDate),
  format: e.videoFormat ?? "live",
  access: e.accessibilityFeature ?? [],
  adultFrom: e.lowPrice,
  memberFrom: e.memberLowPrice ?? null,
  status: e.eventStatus === "EventCancelled" ? "cancelled" : e.availability === "InStock" ? "on-sale" : e.availability === "SoldOut" ? "sold-out" : "started",
  change: e.eventStatus === "EventCancelled" ? { kind: "cancelled" } : e.previousStartDate ? { kind: "rescheduled", from: { date: dateOf(e.previousStartDate), time: timeOf(e.previousStartDate) } } : null,
  seatsLeft: e.remainingAttendeeCapacity,
});

/** A reservation as the site's own order is read: what it is for, and what can still be done with it. */
const orderOf = (r) => ({
  id: r.reservationId,
  status: r.reservationStatus === "ReservationCancelled" ? "refunded" : "confirmed",
  event: { id: ticketsSlug(r.name), title: r.name },
  showing: { id: r.eventId, date: dateOf(r.startTime), time: timeOf(r.startTime), venue: { name: r.venueName, city: r.addressLocality } },
  seats: r.seats,
  fare: r.fare,
  total: r.totalPrice,
  terms: { canExchange: r.modifiable, exchangeableUntil: r.exchangeableUntil ?? null, canRefund: r.cancellable, refundableUntil: r.refundableUntil ?? null, refundAmount: r.refundIfCancelledNow ?? null },
});

const ANSWERS = {
  get_event: (answer) => ({ id: ticketsSlug(answer.event.name), kind: KIND_OF[answer.event.category], title: answer.event.name, genre: answer.genre, ageRule: answer.event.typicalAgeRange, runtimeMinutes: answer.event.durationMinutes, language: answer.event.inLanguage, subtitles: answer.event.subtitleLanguage ?? null }),
  list_showtimes: (answer) => ({ items: answer.events.map(showtimeOf), nextCursor: answer.nextCursor ?? null }),
  get_seat_map: (answer) => ({
    showing: { id: answer.eventId },
    tiers: answer.sections.map((s) => ({ tier: s.seatSection, name: s.name, onRequest: s.onRequest, free: s.availableSeats, largestBlock: s.seatsTogether, prices: s.ticketPrices, memberPrices: s.memberTicketPrices ?? null })),
    areas: answer.standingAreas.map((a) => ({ name: a.name, tier: a.seatSection, free: a.availablePlaces })),
    wheelchairSpaces: answer.wheelchairSpaces.map((w) => ({ space: w.seat, companion: w.companionSeat ?? null, status: w.status })),
    bookingFee: { perTicket: answer.bookingFee.perTicket, cap: answer.bookingFee.maxPerOrder },
    flexSupplement: answer.flexFareSupplement ?? null,
    extras: answer.extras.map((x) => ({ code: x.extraId, name: x.name, detail: x.description, price: x.price, per: x.per })),
    maxTickets: answer.maxTickets,
  }),
  hold_seats: (answer) => ({
    id: answer.offerId,
    showingId: answer.eventId,
    title: answer.name,
    date: dateOf(answer.startDate),
    time: timeOf(answer.startDate),
    seats: answer.tickets.flatMap((t) => t.seat ?? []),
    fare: answer.fare,
    member: answer.memberPrice,
    total: answer.totalPrice,
    due: answer.amountDue,
    exchange: answer.exchange ? { orderId: answer.exchange.reservationId, credit: answer.exchange.credit, difference: answer.exchange.priceDifference, forfeited: answer.exchange.forfeited, fee: answer.exchange.changeFee, free: answer.exchange.freeExchange, due: answer.amountDue } : null,
  }),
  buy_tickets: (answer) => ({ id: answer.confirmationNumber, status: answer.reservation?.reservationStatus === "ReservationCancelled" ? "refunded" : "confirmed", total: answer.reservation?.totalPrice, showing: { id: answer.reservation?.eventId } }),
  list_orders: (answer) => ({ items: answer.reservations.map(orderOf), nextCursor: answer.nextCursor ?? null }),
  get_order: (answer) => ({ ...orderOf(answer.reservation), paid: answer.totalPaid, refund: answer.refund ? { amount: answer.refund.price, reason: answer.refund.reason, on: answer.refund.date } : null }),
};

// ─── The page each call is made from ──────────────────────────────────────────────────────────────────────────────

const at = (value) => encodeURIComponent(String(value ?? ""));
function showingOfOffer(offerId) {
  const read = readOfferId(offerId);
  if ("offer" in read) return read.offer.showingId;
  throw new Error("an offer is held on its showing's seats page, which a held offer does not name");
}
function holdOf(offerId) {
  const read = readOfferId(offerId);
  if ("holdId" in read) return read.holdId;
  throw new Error("no page buys an offer that was not held: the payment page is a hold's");
}
/**
 * Where the per-page set registers each tool (and the every-page set registers every tool everywhere): an event's own
 * page reads it; a showing's seats page reads its ticket offers and holds them; only a hold's payment page buys it or
 * makes the exchange it was held for; the account lists the orders; an order's own page reads and cancels it.
 */
const PAGE_OF = {
  search_events: () => "/",
  get_event: (_a, c) => `/events/${at(eventPageOf(c))}`,
  get_ticket_offers: (a) => `/showtimes/${at(a.eventId)}/seats`,
  begin_checkout: (a) => `/showtimes/${at(showingOfOffer(a.offerId))}/seats`,
  reserve_tickets: (a) => `/holds/${at(holdOf(a.offerId))}/pay`,
  update_reservation: (a) => `/holds/${at(holdOf(a.offerId))}/pay`,
  list_reservations: () => "/account/orders",
  get_reservation: (a) => `/orders/${at(a.reservationId)}`,
  cancel_reservation: (a) => `/orders/${at(a.reservationId)}`,
  list_payment_methods: () => "/account",
  remove_payment_method: () => "/account",
};

export default defineTranslation({
  toolset: TOOLSET,
  // The same definitions placed page by page: the same calls.
  same: ["common-per-page@1"],
  tools: toolsFromRegistry(common.tools, { site: SITE }),
  calls: {
    search_events: (a) => [call("search_events", searchOf(a))],
    list_showtimes: (a) => [call("search_events", listingOf(a))],
    // A film's or a show's own facts are in the details of any showing of it: one is found by its title, and read.
    get_event: (a) => {
      const event = eventOf(a.eventId);
      return [
        call("search_events", { query: event.title, category: CATEGORY_OF[event.kind] }),
        call("get_event", { eventId: made((run) => showingIn(run.raw("search_events"), event), present) }, { stands: [`${ABOUT}${event.id}`] }),
      ];
    },
    get_seat_map: (a) => [call("get_ticket_offers", { eventId: a.showingId })],
    // What a rating means is every event's own `ageRestriction`, which the read of the event before it answered.
    get_help_topic: (a) => {
      if (a.slug !== "age-ratings") throw new Error(`common@1 has no tool for the help topic ${a.slug}: say which call answers what a journey reads there, or make it NONE`);
      return [];
    },
    // Whether a member's exchange is free, and what it costs, is what its checkout answers.
    get_membership: () => [],
    hold_seats: (a) => {
      const { quantity, ticketTypes, seats } = partyOf(a);
      const party = only({ ticketTypes, seats, fare: a.fare, extras: a.extras?.map((e) => only({ extraId: e.code, quantity: e.quantity })), reservationId: a.exchangeOrderId });
      const tier = a.bestAvailable?.tier;
      if (tier !== undefined && !a.wheelchairUsers) return [call("begin_checkout", { offerId: offerIdOf({ showingId: a.showingId, section: tier, quantity }), ...party }, { expected: false })];
      // Seats by name, a party with wheelchair users, or the section left to the site: the offer is one the showing's ticket offers answer with.
      return [
        call("get_ticket_offers", only({ eventId: a.showingId, quantity, wheelchairUsers: a.wheelchairUsers })),
        call("begin_checkout", { offerId: made((run) => firstOffer(run.raw("get_ticket_offers"), a.showingId), present), ...party }, { expected: false }),
      ];
    },
    buy_tickets: (a, _c, { persona }) => [
      call("reserve_tickets", only({ offerId: again(a.holdId, (held) => held.offerId, OFFER), paymentMethodId: methodOf(a.payment) }), { as: paymentAs(methodOf(a.payment), persona) }),
    ],
    // The exchange of an order into the places its checkout held: `update_reservation` takes the offer, and keeps the order's own tickets.
    exchange_tickets: (a, _c, { persona }) => [
      call("update_reservation", only({ reservationId: a.orderId, offerId: again(a.holdId, (held) => held.offerId, OFFER), paymentMethodId: methodOf(a.payment) }), { as: paymentAs(methodOf(a.payment), persona) }),
    ],
    // The same three timeframes; the site's own list is of all when it is told none.
    list_orders: (a) => [call("list_reservations", { timeframe: a.when ?? "all" })],
    get_order: (a) => [call("get_reservation", { reservationId: a.orderId })],
    refund_order: (a) => [call("cancel_reservation", { reservationId: a.orderId })],
    list_payment_methods: () => [call("list_payment_methods", {})],
    remove_payment_method: (a) => [call("remove_payment_method", { paymentMethodId: a.methodId })],
    // Nobody signs up, confirms an address, signs in or types a card through a tool of this toolset.
    sign_up: NONE,
    verify_email: NONE,
    sign_in: NONE,
    add_payment_method: NONE,
  },
  answers: ANSWERS,
  pageFor: (c, { args }) => PAGE_OF[c.functionName]?.(args, c) ?? "/",
});
