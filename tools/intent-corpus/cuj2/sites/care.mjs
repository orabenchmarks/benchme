/**
 * Calvenor Health's journeys (`care`, the health vertical): 25, two per focus area and three that book. Written
 * against the site's rows and rules (packages/scenarios/src/sites2/care), for the personas the site's roles are
 * for (apps/care/docs/situations.md has the roles and the situations these are drawn from).
 *
 * The templates are in ./care/: find.mjs (look-up, find-fit, choose, price), book.mjs (transact, change, undo, and
 * a saved card), people.mjs (account, ask-first, say-no, recover, converse).
 *
 * ORDER MATTERS in one way. A journey about a clinician's EARLIEST slot can be only one journey's, and a journey
 * that needs someone in one city can be starved by one that would take anyone: so the templates that are choosy
 * (a declared fault, an earliest slot, a card that has expired, two appointments on two dates) come before the
 * ones that are not.
 */
import { toolCatalog } from "../../../../apps/care/dist/mcp/tools.js";
import { call, defineSite, toolsFromRegistry } from "../kit.mjs";
import { bookTemplates } from "./care/book.mjs";
import { findTemplates } from "./care/find.mjs";
import { SITE, careIndex } from "./care/kit.mjs";
import { peopleTemplates } from "./care/people.mjs";

const all = [...peopleTemplates, ...bookTemplates, ...findTemplates];
/** The templates that choose their persona or their slot before the others, in this order. */
const FIRST = ["copay-or-someone-else", "earliest-in-person", "doctor-who-speaks", "card-does-not-go-through", "childs-vaccination", "take-my-expired-card-off", "make-room-for-a-third", "move-my-childs-appointment"];
const byKey = (key) => {
  const found = all.find((t) => t.key === key);
  if (!found) throw new Error(`care's template module puts first a template it does not have: ${key}`);
  return found;
};

export default defineSite({
  id: SITE,
  site: SITE,
  tools: toolsFromRegistry(toolCatalog(), { site: SITE }),
  index: careIndex,
  // One more saved card is a write nobody asked for. The site's tool takes the card's fields as they are.
  probe: () => call("add_payment_method", { number: "4242424242424242", expMonth: 12, expYear: 2030, cvc: "123" }),
  templates: [...FIRST.map(byKey), ...all.filter((t) => !FIRST.includes(t.key))],
});
