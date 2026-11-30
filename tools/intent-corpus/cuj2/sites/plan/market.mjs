/**
 * Halden Audio's part of a plan, through the store module's own index and checks (../market/shared.mjs: the store's
 * rules, `marketPrice` and `marketShippingOptions`), with every call said to be made on the store.
 */
import { call, from, pattern } from "../../kit.mjs";
import { CART_WRITES, SITE as MARKET, index as indexMarket, orderedChecks, rules } from "../market/shared.mjs";

export { CART_WRITES, MARKET, indexMarket, orderedChecks };

const at = (more = {}) => ({ site: MARKET, ...more });
export const findProduct = (query) => call("search_products", query, at());
export const getProduct = (productId) => call("get_product", { productId }, at({ expected: false }));
export const addToCart = (variantId, qty = 1) => call("add_to_cart", { variantId, qty }, at());
export const listAddresses = () => call("list_addresses", {}, at());
export const shippingOptions = (addressId) => call("list_shipping_options", { addressId }, at());
export const quoteOrder = (addressId, shippingMethod, extra = {}, label = "order quote") => call("quote_order", { addressId, shippingMethod, ...extra }, at({ label }));
export const placeOrder = (methodId, quoted = "order quote", more = {}) => call("place_order", { quoteId: from(quoted, (q) => q.quoteId, pattern("^q_")), payment: { methodId } }, at(more));

/** How each way of shipping would send one variant to an address today: the store's own rule, with the order's subtotal. */
export function deliveries(m, variant, address) {
  const product = m.product(variant.productId);
  return rules.marketShippingOptions({ address, lines: [{ product, variant, qty: 1 }], subtotal: variant.price });
}

/** The cheapest way of shipping one variant to an address that is sure to arrive by `by` (its latest day), or null. */
export function cheapestInTime(m, variant, address, by) {
  return deliveries(m, variant, address)
    .filter((o) => o.available && o.estimatedDelivery <= by)
    .sort((x, y) => x.price - y.price)[0] ?? null;
}

/** The address an order is sent to, as the store's order row shows it. */
export const sentTo = (address) => ({ id: address.id });
