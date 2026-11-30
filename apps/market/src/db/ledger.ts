import { about, quote, read, unrecorded, write, type LedgerRules } from "@benchme/site-kit";
import type { AccountRepo } from "./account-repo.js";
import type { AfterSalesRepo } from "./after-sales-repo.js";
import type { BasketRepo } from "./basket-repo.js";
import type { CatalogRepo } from "./catalog-repo.js";
import type { CheckoutRepo } from "./checkout-repo.js";
import type { OrdersRepo } from "./orders-repo.js";

/**
 * What the store's ledger keeps of each method of its rules. An entity is named in the store's own words: `product`,
 * `variant`, `policy`, `cart` (one per account, named by the account's email), `shipping_options` (named by the
 * address they are for), `order`, `order_change`, `return`, `warranty_claim`, `address`, `gift_card`,
 * `store_credit`. Lists and searches are left out.
 */
export const CATALOG_LEDGER: LedgerRules<CatalogRepo> = {
  store: unrecorded,
  searchProducts: unrecorded,
  listVariants: unrecorded,
  listReviews: unrecorded,
  listPolicies: unrecorded,
  shelf: unrecorded,
  getProduct: read("product", (_args, product) => product?.id ?? _args[0]),
  getVariant: read("variant", ([id]) => id),
  getPolicy: read("policy", ([topic]) => topic),
};

/** Every change to a basket is a write of the account's `cart`, about the variant or the promo code it concerns. */
export const BASKET_LEDGER: LedgerRules<BasketRepo> = {
  getCart: read("cart", ([email]) => email),
  countItems: unrecorded,
  addToCart: write("cart", "change", ([email]) => email, about("variant", ([, variantId]) => variantId)),
  updateCartItem: write("cart", "change", ([email]) => email, about("variant", ([, variantId]) => variantId)),
  removeFromCart: write("cart", "change", ([email]) => email, about("variant", ([, variantId]) => variantId)),
  applyPromo: write("cart", "change", ([email]) => email, about("promo", ([, code]) => code.trim().toUpperCase())),
  removePromo: write("cart", "change", ([email]) => email, about("promo", () => "none")),
  shippingOptions: read("shipping_options", ([, addressId]) => addressId),
};

/** A quote is a read whose action is `quote`; the order placed against it is a create about that quote. */
export const CHECKOUT_LEDGER: LedgerRules<CheckoutRepo> = {
  quoteOrder: quote("order", (_args, q) => q?.quoteId),
  placeOrder: write("order", "create", (_args, order) => order?.id, about("quote", ([, quoteId]) => quoteId)),
  listQuotes: unrecorded,
  getQuote: read("quote", ([, id]) => id),
  peekOrderQuote: read("quote", ([, id]) => id),
};

/** A change's quote is named by the order it prices; the change itself by the order, about its quote. */
export const ORDERS_LEDGER: LedgerRules<OrdersRepo> = {
  listOrders: unrecorded,
  getOrder: read("order", ([, id]) => id),
  cancelOrder: write("order", "cancel", ([, id]) => id),
  quoteOrderChange: quote("order_change", ([, id]) => id),
  changeOrder: write("order", "change", (_args, order) => order?.id, about("quote", ([, quoteId]) => quoteId)),
  peekOrderChange: read("quote", ([, quoteId]) => quoteId),
};

/** A return and a warranty claim are entities of their own, each about the order it is made from. */
export const AFTER_SALES_LEDGER: LedgerRules<AfterSalesRepo> = {
  listReturns: unrecorded,
  listWarrantyClaims: unrecorded,
  getReturn: read("return", ([, id]) => id),
  getWarrantyClaim: read("warranty_claim", ([, id]) => id),
  startReturn: write("return", "create", (_args, made) => made?.id, about("order", ([, req]) => req.orderId)),
  requestWarrantyClaim: write("warranty_claim", "create", (_args, claim) => claim?.id, about("order", ([, req]) => req.orderId)),
};

export const ACCOUNT_STORE_LEDGER: LedgerRules<AccountRepo> = {
  listAddresses: unrecorded,
  listGiftCards: unrecorded,
  getAddress: read("address", ([, id]) => id),
  addAddress: write("address", "add", (_args, address) => address?.id),
  updateAddress: write("address", "change", ([, id]) => id),
  removeAddress: write("address", "remove", ([, id]) => id),
  checkGiftCard: read("gift_card", ([code]) => code.trim().toUpperCase()),
  getStoreCredit: read("store_credit", ([email]) => email),
};
