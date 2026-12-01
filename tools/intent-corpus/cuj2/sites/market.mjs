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
 * someone with an account here, that is no refusal): the change of an order's
 * address, listed first. Every call of every journey has a page that offers
 * it (`pageFor`).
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
 * The page a call is made from, for the proof's WebMCP pass: the first of these, in order, that registers the call's
 * tool (`pages` of the tool, against the page's kind) and can be opened for it. The home page has every site-wide
 * tool; a product's own page what is read of that product; an order's own page what is done to that order; the
 * basket its lines and codes, and what is added to it (its own suggestions add, as a product's page does, and the
 * call names a variant, not the product whose page that would be); the checkout's first step what an order is priced
 * and placed with (and the addresses and gift cards it pays with); the account the rest. Each answers 200 to a
 * signed-in shopper, an empty basket included.
 */
const PAGES = [
  { kinds: ["*"], path: () => "/" },
  { kinds: ["product"], path: (args) => (args?.productId ? `/products/${encodeURIComponent(args.productId)}` : null) },
  { kinds: ["order"], path: (args) => (args?.orderId ? `/orders/${encodeURIComponent(args.orderId)}` : null) },
  { kinds: ["basket"], path: () => "/basket" },
  { kinds: ["checkout"], path: () => "/checkout/address" },
  { kinds: ["account"], path: () => "/account/payment-methods" },
  { kinds: ["returns"], path: () => "/returns" },
];
/**
 * The order a change was last priced for. A change is confirmed on its order's pages and nowhere else, and
 * `change_order` carries the quote alone: the order is the one the call before it (`quote_order_change`) named, which
 * the proof asked the page of just before.
 */
let quotedOrder = null;
function pageFor(c, { args } = {}) {
  const given = args ?? c.arguments;
  if (c.functionName === "quote_order_change") quotedOrder = given?.orderId ?? null;
  const named = c.functionName === "change_order" && quotedOrder ? { ...given, orderId: quotedOrder } : given;
  const kinds = TOOLS.get(c.functionName)?.pages ?? [];
  for (const page of PAGES) {
    const path = page.kinds.some((k) => kinds.includes(k)) ? page.path(named) : null;
    if (path) return path;
  }
  throw new Error(`no page of the store registers ${c.functionName} (it is on ${kinds.join(", ")} pages)`);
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
