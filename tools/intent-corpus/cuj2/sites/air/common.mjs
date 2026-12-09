/**
 * Tallowmere Air's reference solutions in its `common@1` toolset (apps/air/src/toolsets/common): how each of the
 * site's own calls is made with the WebMCP common-tools catalog's flight and reservation tools. One entry per tool of
 * the site's own that a journey calls; ../stays/common.mjs is the worked example, ../../toolsets.mjs the contract.
 *
 * What differs from the site's own tools, and so from a rename:
 *   - one itinerary on one fare for a party counted by age is ONE opaque `flightOfferId`
 *     (apps/air/src/toolsets/common/offer-id.ts): a search answers with one for each fare of each itinerary, and it
 *     carries exactly the itinerary, the fare and the counts `quote_trip` took;
 *   - travellers are named, never described: `passengerNames` are people the account holds (its holder and the
 *     people they live with), whose dates of birth the airline has; a seat and a bag are given by a passenger's name;
 *   - `reserve_flight` takes an offer as a search read it, or as `get_flight_quote` fixed its price with seats, bags,
 *     extras or travel credit. So a quote is a call every solution of a trip with any of those makes (it is then
 *     published, as what the reservation takes its offer from), and one a run may make otherwise (`expected: false`);
 *   - a change is asked for by what changes, and `update_reservation` prices it again and makes it: a change quote
 *     is never published. Other flights are named by an offer of them, of which only the flights are used;
 *   - a payment that names no method uses the first saved, so a run paying with the person's first card need not
 *     name it: the key then leaves `paymentMethodId` out;
 *   - a seat map has no tool of its own: the free seats of a flight are what a quote answers with when asked
 *     (`include: ["availableSeats"]`), which reads the airline's seat map as its own tool does;
 *   - a help page and the account's travel credit have no tool of their own either: a page is read on the site, and
 *     credit is spent by the quote that asks for it. Neither is a call a solution needs, so nothing is made in their
 *     place;
 *   - nobody signs in, signs up or types a card through a tool, and an itinerary in every fare with what a bag and
 *     an extra cost (`get_itinerary`) has no counterpart: the catalog's offers say what each fare includes, and an
 *     exact price with bags and seats is a signed-in person's quote. Those calls are NONE.
 */
import { toolsets } from "../../../../../apps/air/dist/mcp/tools.js";
import { offerIdOf, readOfferId } from "../../../../../apps/air/dist/toolsets/common/offer-id.js";
import { again, call, free, ofType, pattern, someOf } from "../../solution.mjs";
import { NONE, defineTranslation, paymentAs } from "../../toolsets.mjs";
import { toolsFromRegistry } from "../../tools.mjs";
import { SITE, air } from "./kit.mjs";

const TOOLSET = "common@1";
const common = toolsets().list().find((set) => set.id === TOOLSET);
if (!common) throw new Error(`sites/air/common.mjs: the site publishes no ${TOOLSET} toolset`);

const only = (fields) => Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
/** The site's search orders in the catalog's words (apps/air/src/toolsets/common/map.ts). */
const SORT_OF = { price: "price_asc", departure: "departure_time", arrival: "arrival_time", duration: "duration" };
/** The site's trip states as the catalog's timeframes: no state is every trip. */
const TIMEFRAME_OF = { upcoming: "upcoming", "in-progress": "upcoming", completed: "past", cancelled: "all" };

/** A party as an offer counts it: each passenger by their age on the day the trip leaves, by the airline's own rule. */
function partyOf(passengers, itineraryId) {
  const date = air.parseItineraryId(itineraryId)?.date;
  if (!date) throw new Error(`${itineraryId} is no itinerary a search answers with`);
  const types = passengers.map((p) => air.passengerTypeOn(air.AIR_POLICY, p.birthDate, date));
  const count = (type) => types.filter((t) => t === type).length;
  return { adults: count("adult"), children: count("child"), infants: count("infant") };
}

/** The offer of an itinerary on a fare for a party: the id a search for that party answers with. */
const offerFor = (itineraryId, fareFamily, party = { adults: 1, children: 0, infants: 0 }) => offerIdOf({ itineraryId, fareFamily, ...party });

/**
 * Any offer of an itinerary, whatever its fare and party: what a change names its new flights by, of which only the
 * flights are used. An offer id is its fields joined and base64url-encoded, itinerary first, and an itinerary id and
 * its separator come to a whole number of three-byte groups, so every offer of it begins the same way.
 */
function anyOfferOf(itineraryId) {
  const head = `${itineraryId}|`;
  if (head.length % 3 !== 0) throw new Error(`an offer of ${itineraryId} has no prefix of its own`);
  return pattern(`^fo_${Buffer.from(head).toString("base64url")}`);
}

/** Whether a trip asks for what only a quote carries into a reservation: a seat, a checked bag, an extra, travel credit. */
const choosesAny = (r) => r.passengers.some((p) => (p.seats?.length ?? 0) > 0 || (p.checkedBags ?? 0) > 0) || (r.extras?.length ?? 0) > 0 || r.applyCredit === true;

/** A request of `quote_trip` as `get_flight_quote` takes it, and how it is published: the offers exactly, who and what each chose by how many. */
function quoteOf(r, persona) {
  const party = partyOf(r.passengers, r.outboundItineraryId);
  const seats = r.passengers.flatMap((p) => (p.seats ?? []).map((s) => ({ passengerName: p.name, flightNumber: s.flightNumber, seatNumber: s.seat })));
  const bags = r.passengers.filter((p) => (p.checkedBags ?? 0) > 0).map((p) => ({ passengerName: p.name, numBags: p.checkedBags }));
  const alone = r.passengers.length === 1 && r.passengers[0].name === persona?.name;
  const args = only({
    flightOfferId: offerFor(r.outboundItineraryId, r.fareFamily, party),
    returnFlightOfferId: r.returnItineraryId === undefined ? undefined : offerFor(r.returnItineraryId, r.fareFamily, party),
    passengerNames: r.passengers.map((p) => p.name),
    seats: seats.length ? seats : undefined,
    checkedBags: bags.length ? bags : undefined,
    extraIds: r.extras?.length ? [...r.extras] : undefined,
    useTravelCredit: r.applyCredit === true ? true : undefined,
  });
  // As the site's own key publishes a quote's passengers: as many as there are, whatever their names and seats are written as.
  const as = { passengerNames: alone ? free : someOf(r.passengers.length, ofType("string")), ...(seats.length ? { seats: someOf(seats.length, ofType("object")) } : {}), ...(bags.length ? { checkedBags: someOf(bags.length, ofType("object")) } : {}) };
  return { args, as };
}

/** A passenger of a trip by name. A journey's own changes name the person themselves (`p1`, first on the trip they booked); anyone else is not known here. */
function nameOf(passengerId, persona) {
  if (String(passengerId).trim().toLowerCase() !== "p1" || !persona) throw new Error(`a change for passenger ${passengerId} names them, and only the person themselves (p1) is known to this translation`);
  return persona.name;
}

/** A change of `quote_trip_change` as `get_reservation_quote` and `update_reservation` take it, and how it is published. */
function changeOf(a, persona) {
  if (a.correctName) throw new Error("a name put right has no counterpart in common@1: it is corrected on the trip's own page");
  const args = only({
    reservationId: a.tripId,
    // Any offer of the new flights will do; a run takes one a search answered with.
    flightOfferId: a.rebook ? offerFor(a.rebook.itineraryId, "standard") : undefined,
    direction: a.rebook?.direction,
    seats: a.seats?.map((s) => ({ passengerName: nameOf(s.passengerId, persona), flightNumber: s.flightNumber, seatNumber: s.seat })),
    addCheckedBags: a.addBags?.map((b) => ({ passengerName: nameOf(b.passengerId, persona), numBags: b.count })),
    extraIds: a.addExtras?.length ? [...a.addExtras] : undefined,
  });
  return { args, as: a.rebook ? { flightOfferId: anyOfferOf(a.rebook.itineraryId) } : {} };
}

/** A payment's saved method, which is all a payment of this toolset takes. */
function methodOf(payment, tool) {
  if (payment && !payment.methodId) throw new Error(`a card typed into ${tool} has no counterpart in ${TOOLSET}: a card is saved on the site's own page`);
  return payment?.methodId;
}

/**
 * The page a person is on to make each call: where the per-page set registers its tool (and the every-page set
 * registers every tool everywhere). An itinerary's fare page prices it; the payment page of a quoted offer books it;
 * a trip's page reads and cancels it; the page of the kind of change asked for prices the change and makes it.
 */
const id = (v) => encodeURIComponent(String(v ?? ""));
const itineraryIn = (offerId) => {
  const read = readOfferId(offerId);
  if (!("offer" in read)) throw new Error("an offer is priced on its itinerary's fare page, which a quoted offer does not name");
  return read.offer.itineraryId;
};
const quoteIn = (offerId) => {
  const read = readOfferId(offerId);
  if (!("quoteId" in read)) throw new Error("no page books an offer that was not quoted: the payment page is a quote's");
  return read.quoteId;
};
const changePage = (a) => `/trips/${id(a.reservationId)}/${a.flightOfferId ? `change?direction=${id(a.direction ?? "outbound")}` : a.seats ? "seats" : "bags"}`;
const PAGE_OF = {
  search_flights: () => "/",
  get_flight_quote: (a) => `/book/fare?out=${id(itineraryIn(a.flightOfferId))}`,
  reserve_flight: (a) => `/book/pay?quote=${id(quoteIn(a.flightOfferId))}`,
  get_flight_status: () => "/status",
  list_reservations: () => "/trips",
  get_reservation: (a) => `/trips/${id(a.reservationId)}`,
  get_reservation_quote: changePage,
  update_reservation: changePage,
  cancel_reservation: (a) => `/trips/${id(a.reservationId)}`,
  list_payment_methods: () => "/account/payment-methods",
  remove_payment_method: () => "/account/payment-methods",
};

export default defineTranslation({
  toolset: TOOLSET,
  // The same definitions placed page by page: the same calls.
  same: ["common-per-page@1"],
  tools: toolsFromRegistry(common.tools, { site: SITE }),
  calls: {
    search_flights: (a) => [
      call("search_flights", only({ departureAirport: a.origin, arrivalAirport: a.destination, departureDate: a.date, numAdults: a.adults, numChildren: a.children, numInfants: a.infants, cabinClass: a.cabin, maxStops: a.maxStops, departAfter: a.departAfter, departBefore: a.departBefore, arriveBy: a.arriveBy, sort: a.sort === undefined ? undefined : SORT_OF[a.sort], limit: a.limit })),
    ],
    get_flight_status: (a) => [call("get_flight_status", { flightNumber: a.flightNumber, departureDate: a.date })],
    // The free seats of a flight, as a quote of it for the person alone answers with them: the seat map is read underneath.
    get_seat_map: (a) => [call("get_flight_quote", { flightOfferId: offerFor(air.itineraryId([a.flightNumber], a.date), "basic"), include: ["availableSeats"] }, { expected: false })],
    quote_trip: (a, c, { persona }) => {
      const { args, as } = quoteOf(a, persona);
      return [call("get_flight_quote", args, { as, expected: choosesAny(a) ? undefined : false })];
    },
    // The offer the quote fixed, which carries what it was quoted with; one that asked for nothing more could be booked as read.
    book_trip: (a, c, { taken, persona }) => {
      const quoted = taken(a.quoteId);
      if (quoted?.functionName !== "quote_trip") throw new Error("book_trip takes its quote from an earlier quote_trip: its offer is what reserve_flight is given");
      const method = methodOf(a.payment, "book_trip");
      return [call("reserve_flight", { flightOfferId: again(a.quoteId, (quote) => quote.flightOfferId, pattern(choosesAny(quoted.args) ? "^foq_" : "^foq?_")), paymentMethodId: method }, { as: paymentAs(method, persona) })];
    },
    list_trips: (a) => [call("list_reservations", only({ timeframe: a.state === undefined ? "all" : TIMEFRAME_OF[a.state], limit: a.limit }))],
    get_trip: (a) => [call("get_reservation", { reservationId: a.tripId })],
    quote_trip_change: (a, c, { persona }) => {
      const { args, as } = changeOf(a, persona);
      return [call("get_reservation_quote", args, { as, expected: false })];
    },
    // The change itself, as the quote it was priced by asked for it: `update_reservation` prices it again and makes it.
    change_trip: (a, c, { taken, persona }) => {
      const quoted = taken(a.quoteId);
      if (quoted?.functionName !== "quote_trip_change") throw new Error("change_trip takes its quote from an earlier quote_trip_change: its change is what update_reservation is asked for");
      const { args, as } = changeOf(quoted.args, persona);
      const method = methodOf(a.payment, "change_trip");
      return [call("update_reservation", only({ ...args, paymentMethodId: method }), { as: { ...as, ...paymentAs(method, persona) } })];
    },
    cancel_trip: (a) => [call("cancel_reservation", { reservationId: a.tripId })],
    list_payment_methods: () => [call("list_payment_methods", {})],
    remove_payment_method: (a) => [call("remove_payment_method", { paymentMethodId: a.methodId })],
    // A help page is read on the site: no tool reads one, and nothing is made in its place.
    get_policy: () => [],
    // Travel credit is spent by the quote that asks for it (`useTravelCredit`): its balance has no tool of its own.
    list_travel_credits: () => [],
    get_itinerary: NONE,
    // Nobody signs up, confirms an address, signs in or types a card through a tool of this toolset.
    sign_up: NONE,
    verify_email: NONE,
    sign_in: NONE,
    add_payment_method: NONE,
  },
  // What a template reads off an answer: a trip by its booking reference (`from("trip", (trip) => trip.id)`).
  answers: {
    book_trip: (answer) => ({ id: answer.confirmationNumber, status: answer.reservation?.reservationStatus === "ReservationCancelled" ? "cancelled" : "confirmed", total: answer.reservation?.totalPrice }),
  },
  pageFor: (c, { args }) => PAGE_OF[c.functionName]?.(args) ?? "/",
});
