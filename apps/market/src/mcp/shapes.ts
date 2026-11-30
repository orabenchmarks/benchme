import { MARKET_ADDRESS_KINDS, MARKET_AVAILABILITY, MARKET_CATEGORIES, MARKET_ORDER_STATUSES, MARKET_RETURN_CONDITIONS, MARKET_RETURN_RESOLUTIONS, MARKET_SHIPPING_IDS } from "@benchme/scenarios";
import { z } from "zod";

/**
 * What the store's tools answer with, for the catalog. Each is a factory: a fresh schema wherever it is used, so no
 * published schema carries a "$ref". Money is dollars with two decimals; dates are YYYY-MM-DD.
 */
const money = (what: string) => z.number().describe(`${what}, in dollars`);
const date = (what: string) => z.string().describe(`${what} (YYYY-MM-DD)`);

export const productSummaryShape = () => ({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  category: z.enum(MARKET_CATEGORIES),
  kind: z.string(),
  price: money("the price now"),
  compareAtPrice: z.number().nullable().describe("the regular price while it is on sale, else null"),
  onSale: z.boolean(),
  finalSale: z.boolean().describe("a clearance item"),
  rating: z.number(),
  reviewCount: z.number().int(),
  colours: z.array(z.string()),
  availability: z.enum(MARKET_AVAILABILITY).describe("the best any of its variants can do"),
  summary: z.string(),
  image: z.string(),
  badges: z.array(z.string()),
});

export const variantShape = () => ({
  id: z.string().describe("what to add to the basket"),
  productId: z.string(),
  colour: z.string().nullable(),
  size: z.string().nullable(),
  price: money("this variant's price"),
  stock: z.number().int().describe("units on hand"),
  backOrderShipsOn: z.string().nullable().describe("for a back-ordered variant, the day it ships (YYYY-MM-DD)"),
  image: z.string(),
  availability: z.enum(MARKET_AVAILABILITY),
});

export const productShape = () => ({
  ...productSummaryShape(),
  family: z.string(),
  description: z.string(),
  specs: z.object({ wireless: z.boolean(), noiseCancelling: z.boolean(), batteryHours: z.number().nullable(), weightGrams: z.number().nullable(), waterRating: z.string().nullable(), codecs: z.array(z.string()), connector: z.string(), multipoint: z.boolean() }),
  details: z.array(z.string()),
  tags: z.array(z.string()),
  warrantyMonths: z.number().int(),
  hygiene: z.boolean().describe("worn in the ear"),
  oversized: z.boolean(),
  limitPerCustomer: z.number().int().nullable(),
  ratingCounts: z.array(z.number().int()).describe("how many ratings of 1, 2, 3, 4 and 5 stars"),
  releasedOn: date("when it went on sale"),
  fits: z.array(z.string()),
  includes: z.array(z.object({ productId: z.string(), qty: z.number().int() })),
  variants: z.array(z.object(variantShape())),
  fitsModels: z.array(z.object({ id: z.string(), name: z.string() })).describe("for an accessory: the models it fits"),
  accessories: z.array(z.object({ id: z.string(), name: z.string(), kind: z.string(), price: z.number() })).describe("the accessories that fit it"),
  contents: z.array(z.object({ productId: z.string(), name: z.string(), qty: z.number().int(), price: z.number() })).describe("for a bundle: what is in the box"),
});

export const reviewsShape = () => ({
  productId: z.string(),
  name: z.string(),
  rating: z.number(),
  reviewCount: z.number().int(),
  ratingCounts: z.array(z.object({ stars: z.number().int(), count: z.number().int() })),
  items: z.array(z.object({ id: z.string(), productId: z.string(), author: z.string(), rating: z.number().int(), title: z.string(), body: z.string(), date: z.string(), verified: z.boolean() })),
  nextCursor: z.string().nullable(),
});

export const cartShape = () => ({
  email: z.string(),
  items: z.array(z.object({ variantId: z.string(), productId: z.string(), name: z.string(), colour: z.string().nullable(), size: z.string().nullable(), qty: z.number().int(), unitPrice: z.number(), lineTotal: z.number(), availability: z.enum(MARKET_AVAILABILITY), backOrderShipsOn: z.string().nullable(), image: z.string() })),
  itemCount: z.number().int(),
  subtotal: money("the items"),
  promo: z.object({ code: z.string(), description: z.string(), applies: z.boolean(), reason: z.object({ code: z.string(), message: z.string() }).nullable(), discount: z.number(), freeShipping: z.boolean() }).nullable(),
  discount: money("what the promo code takes off"),
  itemsTotal: money("the items less the discount, before shipping and tax"),
  freeStandardShipping: z.boolean(),
});

export const shippingOptionShape = () => ({
  id: z.enum(MARKET_SHIPPING_IDS),
  label: z.string(),
  price: money("what it costs for this basket"),
  available: z.boolean(),
  reason: z.object({ code: z.string(), message: z.string() }).nullable().describe("why it cannot be used, when it cannot"),
  shipsOn: date("the day the order leaves the warehouse"),
  earliestDelivery: date("the earliest it arrives"),
  estimatedDelivery: date("the latest it should arrive"),
});

const addressFields = () => ({ id: z.string(), label: z.string(), recipient: z.string(), line1: z.string(), city: z.string(), postcode: z.string(), kind: z.enum(MARKET_ADDRESS_KINDS) });
export const addressViewShape = () => ({ ...addressFields(), email: z.string(), isDefault: z.boolean() });

const lineShape = () => ({ lineNo: z.number().int(), variantId: z.string(), productId: z.string(), name: z.string(), colour: z.string().nullable(), size: z.string().nullable(), qty: z.number().int(), unitPrice: z.number(), lineTotal: z.number(), discount: z.number().describe("its share of the discount"), tax: z.number().describe("its share of the tax"), returnedQty: z.number().int() });
const totalsShape = () => ({ subtotal: money("the items"), discount: money("the promo code's discount"), shipping: money("shipping"), tax: money("sales tax"), total: money("items − discount + shipping + tax") });

export const quoteViewShape = () => ({
  quoteId: z.string().describe("what place_order takes"),
  expiresAt: z.string().describe("when the quote stops being good (ISO 8601)"),
  items: z.array(z.object(lineShape())),
  address: z.object(addressFields()),
  shippingMethod: z.enum(MARKET_SHIPPING_IDS),
  shippingLabel: z.string(),
  promoCode: z.string().nullable(),
  ...totalsShape(),
  taxRate: z.number().describe("the destination's sales tax, in percent"),
  giftCardCode: z.string().nullable(),
  giftCardApplied: money("what the gift card pays"),
  storeCreditApplied: money("what store credit pays"),
  amountDue: money("what the card is charged"),
  shipsOn: date("the day it leaves the warehouse"),
  estimatedDelivery: date("the latest it should arrive"),
  terms: z.array(z.string()),
});

export const orderShape = () => ({
  id: z.string(),
  email: z.string(),
  status: z.enum(MARKET_ORDER_STATUSES),
  placedOn: date("placed"),
  shippedOn: z.string().nullable(),
  deliveredOn: z.string().nullable(),
  cancelledOn: z.string().nullable(),
  trackingNumber: z.string().nullable(),
  estimatedDelivery: date("the latest it should arrive"),
  shippingMethod: z.enum(MARKET_SHIPPING_IDS),
  address: z.object(addressFields()),
  lines: z.array(z.object(lineShape())),
  promoCode: z.string().nullable(),
  ...totalsShape(),
  giftCardCode: z.string().nullable(),
  giftCardApplied: z.number(),
  storeCreditApplied: z.number(),
  paid: money("what was charged to a card"),
  refunded: money("what has gone back to the card"),
  paymentMethodId: z.string().nullable(),
  chargeId: z.string().nullable(),
  charges: z.array(z.object({ id: z.string(), amount: z.number(), refunded: z.number() })),
});

export const changeQuoteShape = () => ({
  quoteId: z.string().describe("what change_order takes"),
  expiresAt: z.string(),
  orderId: z.string(),
  items: z.array(z.object(lineShape())),
  address: z.object(addressFields()),
  shippingMethod: z.enum(MARKET_SHIPPING_IDS),
  shippingLabel: z.string(),
  subtotal: z.number(),
  discount: z.number(),
  shipping: z.number(),
  tax: z.number(),
  currentTotal: money("the order's total now"),
  newTotal: money("its total with the change"),
  difference: money("newTotal − currentTotal: above 0 is charged, below 0 is given back"),
  paymentRequired: z.boolean(),
  estimatedDelivery: date("the latest it should arrive"),
});

export const returnViewShape = () => ({
  id: z.string(),
  orderId: z.string(),
  email: z.string(),
  requestedOn: date("started"),
  status: z.enum(["label-issued", "received"]),
  resolution: z.enum(MARKET_RETURN_RESOLUTIONS),
  items: z.array(z.object({ lineNo: z.number().int(), variantId: z.string(), name: z.string(), qty: z.number().int(), condition: z.enum(MARKET_RETURN_CONDITIONS), refund: z.number() })),
  refund: money("what comes back in all"),
  refundToCard: money("of that, to the card"),
  refundToStoreCredit: money("of that, as store credit"),
  exchangeVariantId: z.string().nullable(),
  labelCode: z.string().describe("the prepaid return label"),
  dropOffBy: date("the label's last day"),
});

export const claimViewShape = () => ({ id: z.string(), orderId: z.string(), lineNo: z.number().int(), variantId: z.string(), email: z.string(), issue: z.string(), openedOn: z.string(), coveredUntil: date("the warranty's last day"), status: z.enum(["open"]) });
export const giftCardShape = () => ({ code: z.string(), initialBalance: money("what it was loaded with"), balance: money("what is left on it") });
export const policyShape = () => ({ topic: z.string(), title: z.string(), summary: z.string(), body: z.string().describe("plain text; a line starting with ## is a subheading") });
