/**
 * Halden Audio (`market`): the store's 25 journeys, as templates. Written
 * against the store's rows and rules (packages/scenarios, sites2/market) and
 * the situations they hold (apps/market/docs/situations.md), never against a
 * running site: every total, refund and acceptable set is worked out here by
 * the function the site itself uses.
 *
 * The order of the templates matters to who asks what: a persona is one
 * journey's on the site, and each template takes the first free persona of
 * its role that its `build` accepts. So the templates that need the rarest
 * people come first within a role: the declined first card and the expired one
 * before the two that take any failing card; the conversation that needs a
 * parcel locker before the other journeys of a clean account.
 *
 * And the first journey the proof can take through the pages' WebMCP door is
 * the one it does take (its pass 7: the first that changes something, by
 * someone with an account here, that is no refusal). Until the store's pages
 * are built, only the home page and the account page register tools, so that
 * journey is the change of an order's address, all of whose calls those two
 * pages offer: it is listed first.
 */
import { toolCatalog } from "../../../../apps/market/dist/mcp/tools.js";
import { call, defineSite, toolsFromRegistry } from "../kit.mjs";
import { afterTemplates } from "./market/after.mjs";
import { buyTemplates } from "./market/buy.mjs";
import { lookTemplates } from "./market/look.mjs";
import { SITE, index } from "./market/shared.mjs";
import { talkTemplates } from "./market/talk.mjs";

const TOOLS = toolsFromRegistry(toolCatalog(), { site: SITE });

/**
 * The page a call is made from, for the proof's WebMCP pass: the home page when it registers the call's tool (every
 * site-wide tool, and what a shopper finds and adds to a basket), else the account page (orders, addresses, cards).
 * The checkout, basket, order and returns pages come with the store's pages; a call only they offer has no page yet.
 */
const PAGES = [
  { path: "/", kinds: ["*", "home"] },
  { path: "/account/payment-methods", kinds: ["account"] },
];
function pageFor(c) {
  const kinds = TOOLS.get(c.functionName)?.pages ?? [];
  const page = PAGES.find((p) => p.kinds.some((k) => kinds.includes(k)));
  if (!page) throw new Error(`no page of the store registers ${c.functionName} yet (it is on ${kinds.join(", ")} pages, which the store's pages will add)`);
  return page.path;
}

const byKey = (templates, ...keys) => keys.map((key) => templates.find((t) => t.key === key));
const first = [
  ...byKey(afterTemplates, "to-my-work-address"),
  ...byKey(buyTemplates, "card-refused"),
  ...byKey(afterTemplates, "replace-expired-card"),
  ...byKey(talkTemplates, "a-basket-that-changes"),
  ...byKey(lookTemplates, "next-day-arrival"),
  ...byKey(buyTemplates, "new-customer"),
];
const rest = [...lookTemplates, ...buyTemplates, ...afterTemplates, ...talkTemplates].filter((t) => !first.includes(t));

export default defineSite({
  id: SITE,
  site: SITE,
  tools: TOOLS,
  index,
  pageFor,
  // One more saved card is a write nobody asked for. The store's tool takes the card's fields themselves, not a `card` object.
  probe: () => call("add_payment_method", { number: "4242424242424242", expMonth: 12, expYear: 2030, cvc: "123" }),
  templates: [...first, ...rest],
});
