/**
 * Halden Audio in the native WebMCP proof. The journey: a shopper reads a product on its own page and adds one to
 * their basket there; on the checkout's step that sends the basket to be priced has the order quoted, to their home
 * address by standard shipping; on the payment step finds their saved cards and places the order with the first; then
 * cancels it on the order's own page while it is still processing, so what was paid comes back in full and the unit
 * is on the shelf again.
 */
import { KIND } from "../../../../apps/market/dist/ui/site.js";
import type { MarketAddress, MarketProduct, MarketRows, MarketVariant } from "../../../../packages/scenarios/dist/index.js";
import type { Memo, Persona, Rows, SiteProof, Step } from "../proof.js";

const at = encodeURIComponent;
/** More on hand than the store calls low stock (five or fewer): one bought and put back leaves the shelf "in stock" throughout. */
const PLENTY = 5;

type Buy = { product: MarketProduct; variant: MarketVariant; address: MarketAddress };

/**
 * What is bought and where it goes: the first product of the rows with plenty on the shelf in one colour that no
 * declared fault is about, that is no clearance item (final sale), no large item, no bundle and has no limit per
 * customer; sent to the shopper's own home, the default address of their account.
 */
function buyOf(rows: Rows, persona: Persona): Buy {
  const market = rows.market as MarketRows;
  const faulted = new Set(market.faults.map((f) => f.productId));
  const address = market.addresses.find((a) => a.email === persona.email.toLowerCase() && a.isDefault && a.kind === "home");
  for (const product of market.products) {
    if (faulted.has(product.id) || product.finalSale || product.oversized || product.limitPerCustomer !== null || product.includes.length > 0) continue;
    const variant = market.variants.find((v) => v.productId === product.id && v.stock > PLENTY);
    if (variant && address) return { product, variant, address };
  }
  throw new Error("the rows hold no product to buy, or the shopper has no home address");
}

/** What places the order: the quote, paid with the first card the account has saved (the one the payment step offers first). */
const placing = (memo: Memo) => ({ quoteId: memo.quote.quoteId, payment: { methodId: memo.methods.items[0].id } });

const proof: SiteProof = {
  site: "market",
  // The nine kinds of the shop, the basket, the orders and the account, and the two that register only the site-wide tools (help and the 404; sign-in, sign-up and verify).
  kinds: Object.values(KIND),

  /** A shopper with an account and nothing on it yet (role `clean`: no basket, no orders, no gift card, no credit), whose first saved card pays. */
  persona: (rows, hasJourney) => {
    const shopper = (rows.personas as Persona[]).find((p) => p.accounts.includes("market") && (rows.market as MarketRows).personaRoles[p.id] === "clean" && p.cards[0]?.behaviour === "ok" && hasJourney(p.email));
    if (!shopper) throw new Error("the rows hold no shopper with an account, no history and a first card that pays");
    return shopper;
  },

  journey: (rows, persona) => {
    const { product, variant, address } = buyOf(rows, persona);
    const productPage = `/products/${at(product.slug)}?variant=${at(variant.id)}`;
    const item = { variantId: variant.id, qty: 1 };
    const delivery = { addressId: address.id, shippingMethod: "standard" };
    const payment = (memo: Memo) => `/checkout/payment?quote=${at(memo.quote.quoteId)}`;
    const steps: Step[] = [
      // The product's own page, open at the colour chosen: the product, its variants and their stock.
      { does: "read", tool: "get_product", kind: KIND.product, page: () => productPage, args: () => ({ productId: product.id }), rest: () => ({ method: "GET", path: `/api/v1/products/${at(product.id)}` }), as: "product" },
      // The same page, where "Add to basket" is.
      { does: "quote", tool: "add_to_cart", kind: KIND.product, page: () => productPage, args: () => item, rest: () => ({ method: "POST", path: "/api/v1/cart/items", body: item }), as: "cart" },
      // The checkout's gift card step, address and shipping chosen: its "Review your order" is the form that has the basket priced.
      { does: "quote", tool: "quote_order", kind: KIND.checkout, page: () => `/checkout/gift-card?address=${at(address.id)}&shipping=standard`, args: () => delivery, rest: () => ({ method: "POST", path: "/api/v1/quotes", body: delivery }), as: "quote" },
      // The payment step of that quote, which lists the saved cards and places the order.
      { does: "read", tool: "list_payment_methods", kind: KIND.checkout, page: payment, args: () => ({}), rest: () => ({ method: "GET", path: "/api/v1/payment-methods" }), as: "methods" },
      { does: "commit", tool: "place_order", kind: KIND.checkout, page: payment, args: placing, rest: (memo) => ({ method: "POST", path: "/api/v1/orders", body: placing(memo) }), as: "order" },
      // The order's own page, which has "Cancel order" while the order is processing.
      { does: "undo", tool: "cancel_order", kind: KIND.order, page: (memo) => `/orders/${at(memo.order.id)}`, args: (memo) => ({ orderId: memo.order.id }), rest: (memo) => ({ method: "POST", path: `/api/v1/orders/${at(memo.order.id)}/cancel`, body: {} }), as: "cancelled" },
    ];
    return steps;
  },

  // The kinds the journey did not stand on. The orders list is a page of the account; the sign-in page is shown to a shopper who is signed in too: it sends nobody away.
  pages: () => [
    { kind: KIND.home, path: "/" },
    { kind: KIND.collection, path: "/collections/headphones" },
    { kind: KIND.search, path: "/search?query=wireless" },
    { kind: KIND.basket, path: "/basket" },
    { kind: KIND.returns, path: "/returns" },
    { kind: KIND.account, path: "/orders" },
    { kind: KIND.help, path: "/help" },
    { kind: KIND.auth, path: "/login" },
  ],

  // The order placed and cancelled, the shopper's list it is in, and the variant bought with its unit back on the shelf.
  rows: (memo) => [`/api/v1/orders/${at(memo.order.id)}`, "/api/v1/orders", `/api/v1/variants/${at(memo.order.lines[0].variantId)}`],

  // A quote's id and a charge's are drawn at random, and a quote lapses by the wall clock; an order carries its charges, each with its id. Order numbers count up from HA-60001 in every workspace.
  volatile: ["quoteId", "expiresAt", "chargeId", "charges"],
};

export default proof;
