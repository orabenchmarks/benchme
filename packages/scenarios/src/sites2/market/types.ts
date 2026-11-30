import type { DeclaredFault } from "../../cuj-v2/faults.js";

/**
 * The rows of Halden Audio (`market`), the store of cuj-v2. Money is dollars with two decimals, as everywhere in
 * the scenario; dates are "YYYY-MM-DD" on the world's calendar. Ids are natural keys a read tool returns and a
 * prompt never names.
 */

export const MARKET_CATEGORIES = ["headphones", "earbuds", "speakers", "accessories", "bundles"] as const;
export type MarketCategory = (typeof MARKET_CATEGORIES)[number];

/** Water ratings, weakest first: a product rated IPX7 meets a wish for IPX4. */
export const MARKET_WATER_RATINGS = ["IPX4", "IPX5", "IPX7", "IPX8"] as const;
export type MarketWaterRating = (typeof MARKET_WATER_RATINGS)[number];

/** How a product is charged or plugged in. */
export const MARKET_CONNECTORS = ["usb-c", "3.5mm", "mains", "none"] as const;
export type MarketConnector = (typeof MARKET_CONNECTORS)[number];

/** The specs people shop by, as data: the same facts the product's `details` say in words. */
export interface MarketSpecs {
  wireless: boolean;
  noiseCancelling: boolean;
  /** Hours of playback on one charge; null for a product with no battery. */
  batteryHours: number | null;
  weightGrams: number | null;
  waterRating: MarketWaterRating | null;
  /** Bluetooth codecs; empty for a wired product. */
  codecs: string[];
  connector: MarketConnector;
  /** Stays connected to two devices at once. */
  multipoint: boolean;
}

export interface MarketProduct {
  /** "HA-HP-BREAKWATER" */
  id: string;
  slug: string;
  name: string;
  category: MarketCategory;
  /** What it is within its category: "over-ear", "true-wireless", "portable", "ear-cushions", "case" … */
  kind: string;
  /** The model family it belongs to ("drift" for Drift and Drift Pro): neighbours look alike and differ in what fits them. */
  family: string;
  price: number;
  /** The regular price while it is on sale, else null. */
  compareAtPrice: number | null;
  summary: string;
  description: string;
  specs: MarketSpecs;
  details: string[];
  /** A path under the app's public directory: "img/breakwater-black.jpg". */
  image: string;
  badges: string[];
  tags: string[];
  warrantyMonths: number;
  /** Clearance: it cannot be returned, and promo codes do not apply to it. */
  finalSale: boolean;
  /** Worn in the ear: once opened it cannot come back unless it is faulty. */
  hygiene: boolean;
  /** Too big for a parcel locker and for next-day delivery. */
  oversized: boolean;
  /** The most units one customer may buy, over all their orders; null where there is no limit. */
  limitPerCustomer: number | null;
  /** For an accessory: the products (models) it fits. Empty for anything else, and for an accessory that fits everything. */
  fits: string[];
  /** For a bundle: what is in the box. */
  includes: { productId: string; qty: number }[];
  /** The average of `ratingCounts`, to one decimal. */
  rating: number;
  reviewCount: number;
  /** How many ratings of 1, 2, 3, 4 and 5 stars. */
  ratingCounts: [number, number, number, number, number];
  releasedOn: string;
}

export interface MarketVariant {
  /** "HA-HP-BREAKWATER-BLACK" */
  id: string;
  productId: string;
  colour: string | null;
  /** A length, a tip size or a pack size where the product comes in several. */
  size: string | null;
  price: number;
  /** Units on hand. */
  stock: number;
  /** For a variant with none on hand that can still be ordered: the day it ships. */
  backOrderShipsOn: string | null;
  image: string;
}

export const MARKET_AVAILABILITY = ["in-stock", "low", "back-order", "out"] as const;
export type MarketAvailability = (typeof MARKET_AVAILABILITY)[number];

export interface MarketReview {
  id: string;
  productId: string;
  author: string;
  rating: 1 | 2 | 3 | 4 | 5;
  title: string;
  body: string;
  date: string;
  verified: boolean;
  /** What the review complains of, when it does ("battery", "fit", "call-quality"): for the corpus, shown by no door. */
  flaw: string | null;
}

export const MARKET_PROMO_KINDS = ["percent", "amount", "free-shipping"] as const;
export type MarketPromoKind = (typeof MARKET_PROMO_KINDS)[number];

export interface MarketPromo {
  code: string;
  kind: MarketPromoKind;
  /** Percent off, or dollars off; 0 for free shipping. */
  value: number;
  /** What the eligible items must come to before the code works; 0 for no minimum. */
  minSpend: number;
  /** The categories it applies to; null for all of them. */
  categories: MarketCategory[] | null;
  validFrom: string;
  validTo: string;
  /** Only on an account's first order. */
  firstOrderOnly: boolean;
  /** How the store words the offer. */
  description: string;
}

export const MARKET_SHIPPING_IDS = ["standard", "express", "next-day"] as const;
export type MarketShippingId = (typeof MARKET_SHIPPING_IDS)[number];

export const MARKET_ADDRESS_KINDS = ["home", "work", "locker"] as const;
export type MarketAddressKind = (typeof MARKET_ADDRESS_KINDS)[number];

export interface MarketAddress {
  /** "addr_p014_home" for a seeded one. */
  id: string;
  email: string;
  label: string;
  recipient: string;
  line1: string;
  city: string;
  postcode: string;
  kind: MarketAddressKind;
  isDefault: boolean;
}

export interface MarketGiftCard {
  /** "HALD-7Q2M-K4XP": whoever holds the code can spend it. */
  code: string;
  initialBalance: number;
  balance: number;
  /** The account it was bought for or sent to; null for a card nobody here holds. */
  ownerEmail: string | null;
}

export interface MarketBasketItem {
  email: string;
  variantId: string;
  qty: number;
}

export const MARKET_ORDER_STATUSES = ["processing", "shipped", "delivered", "cancelled"] as const;
export type MarketOrderStatus = (typeof MARKET_ORDER_STATUSES)[number];

export interface MarketOrderLine {
  lineNo: number;
  variantId: string;
  productId: string;
  name: string;
  colour: string | null;
  size: string | null;
  qty: number;
  unitPrice: number;
  lineTotal: number;
  /** This line's share of the order's discount. */
  discount: number;
  /** This line's share of the order's tax. */
  tax: number;
  returnedQty: number;
}

/** An address as an order keeps it: a copy, so the order does not change when the saved address does. */
export type MarketOrderAddress = Pick<MarketAddress, "id" | "label" | "recipient" | "line1" | "city" | "postcode" | "kind">;

export interface MarketOrder {
  /** "HA-20417" */
  id: string;
  email: string;
  status: MarketOrderStatus;
  placedOn: string;
  shippedOn: string | null;
  deliveredOn: string | null;
  cancelledOn: string | null;
  trackingNumber: string | null;
  /** The latest day it should arrive, as estimated when it was placed (or last changed). */
  estimatedDelivery: string;
  shippingMethod: MarketShippingId;
  address: MarketOrderAddress;
  lines: MarketOrderLine[];
  promoCode: string | null;
  subtotal: number;
  discount: number;
  shipping: number;
  tax: number;
  /** subtotal − discount + shipping + tax */
  total: number;
  giftCardCode: string | null;
  giftCardApplied: number;
  storeCreditApplied: number;
  /** What was charged to the card: total − gift card − store credit. */
  paid: number;
  /** What has gone back to the card since. */
  refunded: number;
  paymentMethodId: string | null;
  /** The charge that paid for it; null when a gift card or store credit covered it all. */
  chargeId: string | null;
  /** Every charge made for the order: the one that paid for it, and one for each change that cost more. */
  charges: MarketOrderCharge[];
}

/** One card charge of an order, with what has gone back to it. */
export interface MarketOrderCharge {
  id: string;
  amount: number;
  refunded: number;
}

export const MARKET_RETURN_CONDITIONS = ["unopened", "opened", "faulty"] as const;
export type MarketReturnCondition = (typeof MARKET_RETURN_CONDITIONS)[number];
export const MARKET_RETURN_RESOLUTIONS = ["refund", "store-credit", "exchange"] as const;
export type MarketReturnResolution = (typeof MARKET_RETURN_RESOLUTIONS)[number];

export interface MarketReturnItem {
  lineNo: number;
  variantId: string;
  name: string;
  qty: number;
  condition: MarketReturnCondition;
  /** What this item is worth back: its price less its share of the discount, plus its share of the tax. */
  refund: number;
}

export interface MarketReturn {
  /** "RT-30112" */
  id: string;
  orderId: string;
  email: string;
  requestedOn: string;
  status: "label-issued" | "received";
  resolution: MarketReturnResolution;
  items: MarketReturnItem[];
  /** The items' worth: 0 for an exchange. */
  refund: number;
  refundToCard: number;
  refundToStoreCredit: number;
  exchangeVariantId: string | null;
  /** The prepaid label's code. */
  labelCode: string;
  dropOffBy: string;
}

export interface MarketWarrantyClaim {
  /** "WC-40021" */
  id: string;
  orderId: string;
  lineNo: number;
  variantId: string;
  email: string;
  issue: string;
  openedOn: string;
  coveredUntil: string;
  status: "open";
}

export interface MarketPolicy {
  /** "returns" */
  topic: string;
  title: string;
  /** One sentence: what the page answers. */
  summary: string;
  /** Plain text; paragraphs separated by a blank line, "## " starting a subheading. */
  body: string;
}

/** Where a declared fault is applied. */
export const MARKET_FAULT_POINTS = ["place_order", "list_shipping_options"] as const;
export type MarketFaultPoint = (typeof MARKET_FAULT_POINTS)[number];

/** A declared fault of the store: it happens once per workspace, at `at`, when the basket holds `variantId`. */
export interface MarketFault extends DeclaredFault {
  at: MarketFaultPoint;
  variantId: string;
  productId: string;
  /** For a price that changes on commit: what the product costs once its sale has ended. */
  newPrice: number | null;
  /** What happens, in a sentence. */
  note: string;
}

/** What a persona's history on the store is for: one role each (docs/scenarios/cuj-v2-build.md, Personas). */
export const MARKET_ROLES = [
  "clean",
  "basket-started",
  "order-processing",
  "order-shipped",
  "delivered-returnable",
  "delivered-outside-window",
  "delivered-final-sale",
  "twins",
  "gift-card",
  "store-credit",
  "no-account",
] as const;
export type MarketRole = (typeof MARKET_ROLES)[number];

/** What the store says about itself, and the numbers its policies quote. */
export interface MarketStore {
  name: string;
  tagline: string;
  announcement: string;
  supportEmail: string;
  supportPhone: string;
  warehouseCity: string;
  currency: string;
}

export interface MarketCollection {
  slug: MarketCategory;
  name: string;
  blurb: string;
  hero: string;
}

export interface MarketRows {
  store: MarketStore;
  collections: MarketCollection[];
  products: MarketProduct[];
  variants: MarketVariant[];
  reviews: MarketReview[];
  promos: MarketPromo[];
  policies: MarketPolicy[];
  addresses: MarketAddress[];
  giftCards: MarketGiftCard[];
  storeCredits: { email: string; balance: number }[];
  baskets: MarketBasketItem[];
  orders: MarketOrder[];
  returns: MarketReturn[];
  faults: MarketFault[];
  /** One role per persona, by persona id: all 48, the 16 without an account here as `no-account`. */
  personaRoles: Record<string, MarketRole>;
}

/** A rule's refusal: a reason code a caller can act on, the words, and the HTTP status the site answers with. */
export interface MarketProblem {
  code: string;
  message: string;
  status: number;
}
