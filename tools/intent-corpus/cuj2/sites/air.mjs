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
import { bookAndAdjust, returnRethought } from "./air/conversations.mjs";
import { SITE, indexAir } from "./air/kit.mjs";
import { basicNoChange, cancelFresh, cancelTheDuplicate, cancelledFlight, childAlone, flexDayLater, hearThePriceThenNo, lastSeatsThenCard, moveTheLaterTwin } from "./air/trips.mjs";

export default defineSite({
  id: SITE,
  site: SITE,
  tools: toolsFromRegistry(toolCatalog(), { site: SITE }),
  index: indexAir,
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
