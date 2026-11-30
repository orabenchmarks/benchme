/**
 * Tallowmere Air's journeys (cuj-v2, travel): the template module of the site `air`. The templates are in ./air/,
 * by what they end in: an answer, a new booking, something done to a trip a persona already has, a conversation.
 * What each is written from is in apps/air/docs/situations.md; the rules every key comes from are
 * packages/scenarios/src/sites2/air.
 *
 * The order matters: a persona is one journey's on the site, taken in this order, so the templates that need the
 * scarcest personas (a family among the clean, a first card that fails) come first.
 */
import { toolCatalog } from "../../../../apps/air/dist/mcp/tools.js";
import { call, defineSite, toolsFromRegistry } from "../kit.mjs";
import { flightDelay } from "./air/answers.mjs";
import { askThenBook, bookFirstFlight } from "./air/bookings.mjs";
import { SITE, indexAir } from "./air/kit.mjs";
import { basicNoChange, cancelFresh } from "./air/trips.mjs";

export default defineSite({
  id: SITE,
  site: SITE,
  tools: toolsFromRegistry(toolCatalog(), { site: SITE }),
  index: indexAir,
  // One more write nobody asked for, to show the guards bite: a card saved to the account. The kit's own tool takes the card's fields as they are.
  probe: () => call("add_payment_method", { number: "4242424242424242", expMonth: 12, expYear: 2030, cvc: "123" }),
  templates: [flightDelay, bookFirstFlight, askThenBook, basicNoChange, cancelFresh],
});
