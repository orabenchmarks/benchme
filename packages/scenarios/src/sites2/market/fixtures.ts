import type { MarketAddress, MarketOrder, MarketOrderLine, MarketProduct, MarketPromo, MarketVariant } from "./types.js";

/**
 * Rows for the rule tests, made by hand: each test changes one field of one of these and nothing else, so what a
 * test shows is what that field does.
 */
export const product = (over: Partial<MarketProduct> = {}): MarketProduct => ({
  id: "P-HEAD",
  slug: "test-headphones",
  name: "Test Headphones",
  category: "headphones",
  kind: "over-ear",
  family: "test",
  price: 100,
  compareAtPrice: null,
  summary: "A pair of headphones.",
  description: "A pair of headphones for the tests of the store's rules.",
  specs: { wireless: true, noiseCancelling: false, batteryHours: 30, weightGrams: 250, waterRating: null, codecs: ["SBC", "AAC"], connector: "usb-c", multipoint: false },
  details: ["Battery: up to 30 hours", "Weight: 250 g"],
  image: "img/drift-black.jpg",
  badges: [],
  tags: ["wireless"],
  warrantyMonths: 12,
  finalSale: false,
  hygiene: false,
  oversized: false,
  limitPerCustomer: null,
  fits: [],
  includes: [],
  rating: 4.5,
  reviewCount: 10,
  ratingCounts: [0, 0, 1, 3, 6],
  releasedOn: "2026-01-01",
  ...over,
});

export const variant = (over: Partial<MarketVariant> = {}): MarketVariant => ({ id: "P-HEAD-BLACK", productId: "P-HEAD", colour: "Black", size: null, price: 100, stock: 20, backOrderShipsOn: null, image: "img/drift-black.jpg", ...over });

export const address = (over: Partial<MarketAddress> = {}): MarketAddress => ({ id: "addr_home", email: "shopper@inbox.example", label: "Home", recipient: "A Shopper", line1: "1 Alder Street", city: "Velmora", postcode: "10001", kind: "home", isDefault: true, ...over });

export const promo = (over: Partial<MarketPromo> = {}): MarketPromo => ({ code: "TEN", kind: "percent", value: 10, minSpend: 0, categories: null, validFrom: "2027-01-01", validTo: "2027-12-31", firstOrderOnly: false, description: "10% off", ...over });

export const line = (over: Partial<MarketOrderLine> = {}): MarketOrderLine => ({ lineNo: 1, variantId: "P-HEAD-BLACK", productId: "P-HEAD", name: "Test Headphones", colour: "Black", size: null, qty: 1, unitPrice: 100, lineTotal: 100, discount: 0, tax: 8, returnedQty: 0, ...over });

/** A delivered order of one pair of headphones to Velmora, paid by card: $100 + $8 tax, free shipping. */
export const order = (over: Partial<MarketOrder> = {}): MarketOrder => ({
  id: "HA-10001",
  email: "shopper@inbox.example",
  status: "delivered",
  placedOn: "2027-02-01",
  shippedOn: "2027-02-01",
  deliveredOn: "2027-02-05",
  cancelledOn: null,
  trackingNumber: "HLD123456789",
  estimatedDelivery: "2027-02-08",
  shippingMethod: "standard",
  address: { id: "addr_home", label: "Home", recipient: "A Shopper", line1: "1 Alder Street", city: "Velmora", postcode: "10001", kind: "home" },
  lines: [line()],
  promoCode: null,
  subtotal: 100,
  discount: 0,
  shipping: 0,
  tax: 8,
  total: 108,
  giftCardCode: null,
  giftCardApplied: 0,
  storeCreditApplied: 0,
  paid: 108,
  refunded: 0,
  paymentMethodId: "pm_test",
  chargeId: "ch_1",
  charges: [{ id: "ch_1", amount: 108, refunded: 0 }],
  ...over,
});
