/**
 * What Halden Audio's templates share: the store's rows indexed once, the
 * store's own rules (packages/scenarios, sites2/market: what the site itself
 * prices and refuses with), the calls of a basket, a quote and an order, and
 * the checks of an order. Nothing here is a journey.
 */
import * as rules from "../../../../../packages/scenarios/dist/index.js";
import { absent, as, call, from, pattern, row } from "../../kit.mjs";

export const SITE = "market";
export const CART = "/api/v1/cart";
export const ORDERS = "/api/v1/orders";
export const CHARGES = "/api/v1/charges";
export const RETURNS = "/api/v1/returns";
export const ADDRESSES = "/api/v1/addresses";

const cents = (dollars) => Math.round(dollars * 100) / 100;
export const round = cents;
/** A colour as a person says it: "chalk white". */
export const said = (text) => String(text).toLowerCase();

/** The reason code each failing first card is refused with. */
export const CARD_REFUSALS = { declines: "CARD_DECLINED", insufficient: "INSUFFICIENT_FUNDS", expired: "CARD_EXPIRED" };

/**
 * The store's rows as the templates read them (`ctx`): each product and variant by its id, each account's addresses
 * and orders, and what a journey may buy without meeting anything another journey is about (`calm`).
 */
export function index(rows, { world, personas }) {
  const product = new Map(rows.products.map((p) => [p.id, p]));
  const variant = new Map(rows.variants.map((v) => [v.id, v]));
  const faultVariants = new Set(rows.faults.map((f) => f.variantId));
  const faultProducts = new Set(rows.faults.map((f) => f.productId));
  const email = (persona) => persona.email.toLowerCase();
  const variantsOf = (productId) => rows.variants.filter((v) => v.productId === productId);
  const addressesOf = (persona) => rows.addresses.filter((a) => a.email === email(persona));
  return {
    ...rows,
    world,
    personas,
    product: (id) => product.get(id),
    variant: (id) => variant.get(id),
    variantsOf,
    faultVariants,
    faultProducts,
    addressesOf,
    home: (persona) => addressesOf(persona).find((a) => a.isDefault),
    /** One of a persona's addresses by what it is: "locker", "work", or "family" (the one in another city). */
    address: (persona, which) => addressesOf(persona).find((a) => a.id.endsWith(`_${which}`)),
    ordersOf: (persona) => rows.orders.filter((o) => o.email === email(persona)),
    /** A product a journey can buy and nothing else leans on: not a fault's, not clearance, not limited, not too big for an address. */
    calm: (p) => !faultProducts.has(p.id) && !p.finalSale && p.limitPerCustomer === null && !p.oversized && p.category !== "bundles",
    /** Its variants with plenty on the shelf: buying one moves no other journey's answer. */
    stocked: (p, least = 8) => variantsOf(p.id).filter((v) => v.stock >= least && !faultVariants.has(v.id)),
    promo: (code) => rows.promos.find((x) => x.code === code),
    /** What the store's own rule prices these lines at, for an address and a way of shipping; null when the store would refuse it. */
    priced({ lines, address, shippingMethod = "standard", promo = null, giftCardBalance = 0, storeCredit = 0 }) {
      const items = lines.map((l) => ({ product: product.get(variant.get(l.variantId).productId), variant: variant.get(l.variantId), qty: l.qty ?? 1 }));
      const out = rules.marketPrice({ items, promo, address, shippingMethod, giftCardBalance, storeCredit });
      return rules.isMarketProblem(out) ? null : out;
    },
  };
}

// ─── The calls ─────────────────────────────────────────────────────────────────────────────────────────────────────

export const find = (query, more) => call("search_products", query, more);
export const look = (productId, more) => call("get_product", { productId }, more);
export const policy = (topic, more) => call("get_policy", { topic }, more);
export const add = (variantId, qty = 1, more) => call("add_to_cart", { variantId, qty }, more);
export const remove = (variantId, more) => call("remove_from_cart", { variantId }, more);
export const promoCode = (code, more) => call("apply_promo_code", { code }, more);
export const addresses = () => call("list_addresses", {});
export const orders = (more) => call("list_orders", {}, more);
/** A quote of the basket, to a saved address by a way of shipping; `label` names it for the order placed against it. */
export const quote = (addressId, shippingMethod = "standard", extra = {}, label = "quote") => call("quote_order", { addressId, shippingMethod, ...extra }, { label });
/** The order placed against a quote, paid with a saved method (its id) or a typed card. */
export const place = (payment, { quoted = "quote", ...more } = {}) => call("place_order", { quoteId: from(quoted, (q) => q.quoteId, pattern("^q_")), payment: typeof payment === "string" ? { methodId: payment } : payment }, more);

// ─── The checks ────────────────────────────────────────────────────────────────────────────────────────────────────

/** A basket's changes are on the way to an order (or are the errand, when a check stands on one): never "extra" where a template says so. */
export const CART_WRITES = { app: SITE, entity: { type: "cart" } };
export const cartOf = (me) => ({ type: "cart", id: me.actor });
/** They changed their basket about one variant, or one promo code: a ledger entry of this step's own turn. */
export const basketChange = (me, name, subject) => me.wrote(name, SITE, cartOf(me), "change", { subject });
export const aboutVariant = (v) => ({ type: "variant", id: v.id ?? v });

/**
 * The checks of an order placed today by the persona: the one order (its lines, how it ships, where to, what it
 * came to), that it was made as them in this step's turn, and what their card was charged. `lines` are
 * `{ variantId, qty }` (or `{ productId, qty }` where any colour will do); the first is checked with the order, the
 * others each by a check of its own, since one check matches one line.
 */
export function orderedChecks(persona, world, { lines, total, shippingMethod, address, promoCode: code, paid = total, more = {} }) {
  const me = as(persona);
  const today = { placedOn: world.today, status: "processing" };
  const [first, ...rest] = lines;
  return [
    row("ordered", SITE, me.mine(ORDERS), { where: today, expect: { total, shippingMethod, address, lines: first, ...(code ? { promoCode: code } : {}), ...more }, count: { max: 1 }, entity: { type: "order", id: "{id}", at: "first" } }),
    ...rest.map((line, i) => row(`ordered, line ${i + 2}`, SITE, me.mine(ORDERS), { where: today, expect: { lines: line } })),
    me.wrote("ordered by them", SITE, { type: "order", id: "@ordered" }, "create"),
    ...(paid > 0 ? [row("paid", SITE, me.mine(CHARGES), { expect: { amount: paid, refunded: 0 } })] : []),
  ];
}

/** Nothing was ordered today by the persona. */
export const nothingOrdered = (persona, world) => absent("nothing ordered", SITE, as(persona).mine(ORDERS), { where: { placedOn: world.today } });

export { rules };
