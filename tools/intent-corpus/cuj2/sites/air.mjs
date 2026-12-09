/**
 * Tallowmere Air's journeys (cuj-v2, travel): the template module of the site `air`. The templates are in ./air/,
 * by what they end in: an answer, a new booking or a change to the account, something done to a trip a persona
 * already has, a conversation. What each is written from is in apps/air/docs/situations.md; the rules every key
 * comes from are packages/scenarios/src/sites2/air.
 *
 * The order matters: a persona is one journey's on the site, taken in this order, so the templates that need the
 * scarcest personas come first: a first card that fails among the clean, a family among the clean, the tier's
 * holders; then the bookings anyone clean can make; then the roles nobody else is waiting for.
 */
import { toolCatalog } from "../../../../apps/air/dist/mcp/tools.js";
import { call, defineSite, toolsFromRegistry } from "../kit.mjs";
import { bagAddedLater, familyFare, fitsConnection, flightDelay, noNonstopThatDay, tierTotal } from "./air/answers.mjs";
import { askThenBook, bookFamily, bookFirstFlight, bookWithCredit, chooseMorning, chooseWithinBudget, removeExpiredCard, signUpSaveCard } from "./air/bookings.mjs";
import common from "./air/common.mjs";
import { bookAndAdjust, returnRethought } from "./air/conversations.mjs";
import { SITE, indexAir } from "./air/kit.mjs";
import { basicNoChange, cancelFresh, cancelTheDuplicate, cancelledFlight, childAlone, flexDayLater, hearThePriceThenNo, lastSeatsThenCard, moveTheLaterTwin } from "./air/trips.mjs";

const id = (v) => encodeURIComponent(String(v ?? ""));
/** A flight on a date as the itinerary the fare page shows: "IT-TM204-20270305", the same id a search gives it. */
const flightOn = (a) => `IT-${String(a.flightNumber ?? "").trim().toUpperCase()}-${String(a.date ?? "").replaceAll("-", "")}`;
/**
 * Tallowmere Air's pages, by the tool a person reaches for on them (apps/air/docs/NOTES.md, Phase B, lists the pages
 * and their kinds): the fare page for an itinerary and a quote, the seat page of a booking on that flight for its
 * seat map (the booking flow keeps nothing between its steps, so the page is asked for with one adult's standard
 * fare and a traveller to seat), the payment page for a booking, a trip's page for reading and cancelling it, the
 * page of the kind of change asked for (other flights, seats, a name, bags and extras) for its price, the change's
 * own confirmation page (found by its quote) for making it, the status page, the account and its cards. The tools
 * every page registers (a search, the policy pages, signing in) from the home page.
 */
const PAGE_FOR = {
  get_itinerary: (a) => `/book/fare?out=${id(a.itineraryId)}`,
  get_seat_map: (a) => `/book/seats?out=${id(flightOn(a))}&fare=standard&p1name=A%20Traveller&p1born=1990-01-01`,
  quote_trip: (a) => `/book/fare?out=${id(a.outboundItineraryId)}`,
  book_trip: (a) => `/book/pay?quote=${id(a.quoteId)}`,
  get_flight_status: () => "/status",
  list_trips: () => "/trips",
  get_trip: (a) => `/trips/${id(a.tripId)}`,
  quote_trip_change: (a) => `/trips/${id(a.tripId)}/${a.rebook ? `change?direction=${id(a.rebook.direction)}` : a.seats ? "seats" : a.correctName ? "name" : "bags"}`,
  change_trip: (a) => `/trips/change?quote=${id(a.quoteId)}`,
  cancel_trip: (a) => `/trips/${id(a.tripId)}`,
  get_membership: () => "/account",
  list_travel_credits: () => "/account",
  list_payment_methods: () => "/account/payment-methods",
  add_payment_method: () => "/account/payment-methods",
  remove_payment_method: () => "/account/payment-methods",
};

export default defineSite({
  id: SITE,
  site: SITE,
  tools: toolsFromRegistry(toolCatalog(), { site: SITE }),
  index: indexAir,
  // The page a person is on to make each call: one whose kind registers the call's tool. Any other, from the home page.
  pageFor: (c, { args }) => PAGE_FOR[c.functionName]?.(args) ?? "/",
  // Its reference solutions in the other toolsets the site publishes (../toolsets.mjs, ./air/common.mjs).
  toolsets: [common],
  // One more write nobody asked for, to show the guards bite: a card saved to the account. The kit's own tool takes the card's fields as they are.
  probe: () => call("add_payment_method", { number: "4242424242424242", expMonth: 12, expYear: 2030, cvc: "123" }),
  templates: [
    // Clean personas whose first card fails: three of five.
    childAlone,
    removeExpiredCard,
    lastSeatsThenCard,
    // A family among the clean, then the tier's holders.
    bookFamily,
    tierTotal,
    bookWithCredit,
    // Bookings by anyone clean whose card works.
    chooseMorning,
    chooseWithinBudget,
    bookAndAdjust,
    returnRethought,
    askThenBook,
    bookFirstFlight,
    // Trips the personas already have, by role.
    moveTheLaterTwin,
    cancelTheDuplicate,
    flexDayLater,
    hearThePriceThenNo,
    basicNoChange,
    cancelFresh,
    cancelledFlight,
    // Asked without an account.
    flightDelay,
    bagAddedLater,
    fitsConnection,
    noNonstopThatDay,
    familyFare,
    signUpSaveCard,
  ],
});
