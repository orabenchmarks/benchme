import { describe, expect, it } from "vitest";
import { address, line, order, product, promo, variant } from "./fixtures.js";
import { isMarketProblem, marketPrice } from "./pricing.js";
import { marketLineRefund, marketReturnOutcome, marketReturnProblem, marketReturnWindowEnds, marketWarrantyEnds, marketWarrantyProblem, type MarketReturnContext, type MarketReturnRequest } from "./returns.js";
import type { MarketOrder, MarketProduct, MarketReturnCondition, MarketVariant } from "./types.js";

const TODAY = "2027-03-01";
const headphones = product();
const earbuds = product({ id: "P-BUDS", name: "Test Earbuds", category: "earbuds", hygiene: true });
const clearance = product({ id: "P-OLD", name: "Old Headphones", finalSale: true, compareAtPrice: 150 });
const PRODUCTS = [headphones, earbuds, clearance];
const VARIANTS: MarketVariant[] = [variant(), variant({ id: "P-HEAD-BLUE", colour: "Blue" }), variant({ id: "P-HEAD-GOLD", colour: "Gold", price: 120 }), variant({ id: "P-HEAD-GONE", colour: "Red", stock: 0 }), variant({ id: "P-BUDS-BLACK", productId: "P-BUDS" })];
const ctx = (o: MarketOrder | null, today = TODAY): MarketReturnContext => ({ order: o, product: (id) => PRODUCTS.find((p) => p.id === id), variant: (id) => VARIANTS.find((v) => v.id === id), today });
const req = (over: Partial<MarketReturnRequest> = {}): MarketReturnRequest => ({ orderId: "HA-10001", items: [{ lineNo: 1, qty: 1, condition: "opened" }], resolution: "refund", ...over });
const ask = (r: MarketReturnRequest, o: MarketOrder | null = order(), today = TODAY) => marketReturnProblem(r, ctx(o, today))?.code ?? null;
const of = (p: MarketProduct, over: Partial<MarketOrder> = {}) => order({ lines: [line({ productId: p.id, variantId: `${p.id}-BLACK`, name: p.name })], ...over });

describe("what can be returned", () => {
  const condition = (p: MarketProduct, c: MarketReturnCondition) => ask(req({ items: [{ lineNo: 1, qty: 1, condition: c }] }), of(p));

  it("headphones come back unopened, opened or faulty", () => {
    expect((["unopened", "opened", "faulty"] as const).map((c) => condition(headphones, c))).toEqual([null, null, null]);
  });
  it("earbuds come back unopened or faulty, and not opened", () => {
    expect((["unopened", "opened", "faulty"] as const).map((c) => condition(earbuds, c))).toEqual([null, "HYGIENE_OPENED", null]);
  });
  it("a clearance item does not come back in any condition", () => {
    expect((["unopened", "opened", "faulty"] as const).map((c) => condition(clearance, c))).toEqual(["FINAL_SALE", "FINAL_SALE", "FINAL_SALE"]);
  });

  it("the window is 45 days from the delivery day: open on the 45th, closed on the 46th", () => {
    expect(marketReturnWindowEnds("2027-01-15")).toBe("2027-03-01");
    expect(ask(req(), order({ deliveredOn: "2027-01-15" }))).toBeNull();
    expect(ask(req(), order({ deliveredOn: "2027-01-14" }))).toBe("RETURN_WINDOW_CLOSED");
    // The same order, asked a day earlier: the clock is the one thing that changed.
    expect(ask(req(), order({ deliveredOn: "2027-01-14" }), "2027-02-28")).toBeNull();
    // A fault does not reopen the window: after it, a fault is the warranty's.
    expect(ask(req({ items: [{ lineNo: 1, qty: 1, condition: "faulty" }] }), order({ deliveredOn: "2027-01-14" }))).toBe("RETURN_WINDOW_CLOSED");
  });

  it("only a delivered order, and only the account's own", () => {
    const at = (status: MarketOrder["status"]) => ask(req(), order({ status, deliveredOn: status === "delivered" ? "2027-02-05" : null }));
    expect([at("delivered"), at("processing"), at("shipped"), at("cancelled")]).toEqual([null, "NOT_DELIVERED", "NOT_DELIVERED", "NOT_DELIVERED"]);
    expect(ask(req(), null)).toBe("UNKNOWN_ORDER");
  });

  it("only lines of the order, each once, and no more units than are left", () => {
    const three = order({ lines: [line({ qty: 3, lineTotal: 300, returnedQty: 1 })] });
    const qty = (n: number) => ask(req({ items: [{ lineNo: 1, qty: n, condition: "opened" }] }), three);
    expect([qty(1), qty(2), qty(3), qty(0)]).toEqual([null, null, "BAD_QUANTITY", "BAD_QUANTITY"]);
    expect(ask(req({ items: [{ lineNo: 2, qty: 1, condition: "opened" }] }))).toBe("NOT_IN_ORDER");
    expect(ask(req({ items: [] }))).toBe("NO_ITEMS");
    expect(ask(req({ items: [{ lineNo: 1, qty: 1, condition: "opened" }, { lineNo: 1, qty: 1, condition: "opened" }] }), three)).toBe("DUPLICATE_LINE");
  });
});

describe("an exchange", () => {
  const exchange = (exchangeVariantId: string | undefined, o = order()) => ask(req({ resolution: "exchange", exchangeVariantId }), o);
  it("is for another colour of the same product, at the same price, that is in stock", () => {
    expect(exchange("P-HEAD-BLUE")).toBeNull();
    expect(exchange("P-HEAD-BLACK")).toBe("EXCHANGE_SAME_PRODUCT");
    expect(exchange("P-BUDS-BLACK")).toBe("EXCHANGE_SAME_PRODUCT");
    expect(exchange("P-HEAD-GOLD")).toBe("EXCHANGE_PRICE_DIFFERS");
    expect(exchange("P-HEAD-GONE")).toBe("EXCHANGE_OUT_OF_STOCK");
    expect(exchange(undefined)).toBe("UNKNOWN_VARIANT");
  });
  it("is one line at a time, and moves no money", () => {
    const two = order({ lines: [line(), line({ lineNo: 2 })] });
    expect(ask(req({ resolution: "exchange", exchangeVariantId: "P-HEAD-BLUE", items: [{ lineNo: 1, qty: 1, condition: "opened" }, { lineNo: 2, qty: 1, condition: "opened" }] }), two)).toBe("EXCHANGE_ONE_ITEM");
    expect(marketReturnOutcome(req({ resolution: "exchange", exchangeVariantId: "P-HEAD-BLUE" }), order())).toMatchObject({ worth: 108, refund: 0, toCard: 0, toStoreCredit: 0 });
  });
});

describe("what a return gives back", () => {
  /** Headphones $200, two earbuds at $50, a $20 case; 10% off headphones and earbuds only; shipped to Velmora (8%). */
  const priced = marketPrice({
    items: [{ product: headphones, variant: variant({ price: 200 }), qty: 1 }, { product: earbuds, variant: variant({ id: "P-BUDS-BLACK", productId: "P-BUDS", price: 50 }), qty: 2 }, { product: product({ id: "P-CASE", category: "accessories" }), variant: variant({ id: "P-CASE-STD", productId: "P-CASE", price: 20 }), qty: 1 }],
    promo: promo({ categories: ["headphones", "earbuds"] }),
    address: address(),
    shippingMethod: "express",
  });
  if (isMarketProblem(priced)) throw new Error(priced.message);
  const bought = order({ lines: priced.lines, subtotal: priced.subtotal, discount: priced.discount, shipping: priced.shipping, tax: priced.tax, total: priced.total, paid: priced.total, charges: [{ id: "ch_1", amount: priced.total, refunded: 0 }] });

  it("a line's price, less its share of the order's discount, plus the tax charged on it", () => {
    expect(priced).toMatchObject({ subtotal: 320, discount: 30, shipping: 14.99, tax: 23.2, total: 328.19 });
    expect(priced.lines.map((l) => [l.discount, l.tax])).toEqual([[20, 14.4], [10, 7.2], [0, 1.6]]);
    // The headphones: $200 − $20 + $14.40. The case had no discount to share: $20 + $1.60.
    expect(bought.lines.map((l) => marketLineRefund(l, l.qty))).toEqual([194.4, 97.2, 21.6]);
  });
  it("one of two units is half the line's worth, and the two halves add up to the whole", () => {
    const buds = bought.lines[1]!;
    expect(marketLineRefund(buds, 1)).toBe(48.6);
    expect(marketLineRefund({ ...buds, returnedQty: 1 }, 1)).toBe(48.6);
    const odd = line({ qty: 3, lineTotal: 100, discount: 0, tax: 0 });
    expect([0, 1, 2].map((returnedQty) => marketLineRefund({ ...odd, returnedQty }, 1))).toEqual([33.33, 33.34, 33.33]);
  });
  it("everything returned gives back the order's total less its shipping", () => {
    const all = marketReturnOutcome(req({ items: bought.lines.map((l) => ({ lineNo: l.lineNo, qty: l.qty, condition: "unopened" as const })) }), bought);
    expect(all.worth).toBe(Math.round((bought.total - bought.shipping) * 100) / 100);
  });
  it("as a refund goes to the card; what a gift card paid comes back as store credit; as store credit it all does", () => {
    const one = req({ items: [{ lineNo: 1, qty: 1, condition: "opened" }] });
    expect(marketReturnOutcome(one, bought)).toMatchObject({ refund: 194.4, toCard: 194.4, toStoreCredit: 0, toCharges: [{ chargeId: "ch_1", amount: 194.4 }] });
    const partGift = { ...bought, giftCardApplied: 228.19, paid: 100, charges: [{ id: "ch_1", amount: 100, refunded: 0 }] };
    expect(marketReturnOutcome(one, partGift)).toMatchObject({ refund: 194.4, toCard: 100, toStoreCredit: 94.4 });
    expect(marketReturnOutcome({ ...one, resolution: "store-credit" }, bought)).toMatchObject({ refund: 194.4, toCard: 0, toStoreCredit: 194.4, toCharges: [] });
  });
});

describe("a warranty claim", () => {
  const claim = (o: MarketOrder | null, today = TODAY, claims: { id: string; orderId: string; lineNo: number }[] = []) => marketWarrantyProblem({ orderId: "HA-10001", lineNo: 1, issue: "left side is silent" }, { order: o, product: (id) => [...PRODUCTS, product({ id: "P-LONG", warrantyMonths: 24 })].find((p) => p.id === id), claims, today })?.code ?? null;

  it("is good for 12 months from the delivery day, to the day", () => {
    expect(marketWarrantyEnds("2026-03-01", 12)).toBe("2027-03-01");
    expect(claim(order({ deliveredOn: "2026-03-01" }))).toBeNull();
    expect(claim(order({ deliveredOn: "2026-02-28" }))).toBe("WARRANTY_EXPIRED");
  });
  it("is good for 24 months on a product that carries 24", () => {
    const long = order({ deliveredOn: "2026-02-28", lines: [line({ productId: "P-LONG" })] });
    expect(claim(long)).toBeNull();
    expect(claim({ ...long, deliveredOn: "2025-02-28" })).toBe("WARRANTY_EXPIRED");
  });
  it("covers a clearance item and an order past its return window, and needs a delivered order of the account's", () => {
    expect(claim(of(clearance, { deliveredOn: "2026-12-01" }))).toBeNull();
    expect(claim(order({ status: "shipped", deliveredOn: null }))).toBe("NOT_DELIVERED");
    expect(claim(null)).toBe("UNKNOWN_ORDER");
  });
  it("is one claim per item at a time", () => {
    expect(claim(order(), TODAY, [{ id: "WC-1", orderId: "HA-10001", lineNo: 1 }])).toBe("CLAIM_EXISTS");
    expect(claim(order(), TODAY, [{ id: "WC-1", orderId: "HA-10001", lineNo: 2 }])).toBeNull();
  });
});
