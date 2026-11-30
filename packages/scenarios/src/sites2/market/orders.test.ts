import { describe, expect, it } from "vitest";
import { address, line, order, product, promo, variant } from "./fixtures.js";
import { marketBasketProblem, marketCancelProblem, marketCancelRefund, marketChangeQuote, marketChangeSettlement, marketRefundToCard, marketStockProblem, type MarketChangeContext, type MarketChangeQuote, type MarketOrderChange } from "./orders.js";
import type { MarketOrder, MarketProblem } from "./types.js";

const codeOf = (p: MarketProblem | null) => p?.code ?? null;

describe("what can go in a basket", () => {
  const ask = (over: Partial<Parameters<typeof marketBasketProblem>[0]>) => codeOf(marketBasketProblem({ product: product(), variant: variant(), qty: 1, owned: 0, ...over }));

  it("takes 1 to 10 units of a line, whole", () => {
    expect([0, 1, 10, 11, 1.5].map((qty) => ask({ qty }))).toEqual(["BAD_QUANTITY", null, null, "BAD_QUANTITY", "BAD_QUANTITY"]);
  });
  it("takes no more units than are on the shelf", () => {
    expect([3, 4].map((qty) => ask({ qty, variant: variant({ stock: 3 }) }))).toEqual([null, "INSUFFICIENT_STOCK"]);
  });
  it("refuses a variant that is out of stock, and takes one on back-order however many are asked for", () => {
    expect(ask({ variant: variant({ stock: 0 }) })).toBe("OUT_OF_STOCK");
    expect(ask({ qty: 4, variant: variant({ stock: 0, backOrderShipsOn: "2027-03-10" }) })).toBeNull();
  });
  it("holds a limited product to its limit over everything the account already has", () => {
    const limited = product({ limitPerCustomer: 2 });
    expect([[0, 2], [0, 3], [1, 1], [1, 2], [2, 1]].map(([owned, qty]) => ask({ product: limited, owned: owned!, qty: qty! }))).toEqual([null, "LIMIT_PER_CUSTOMER", null, "LIMIT_PER_CUSTOMER", "LIMIT_PER_CUSTOMER"]);
    // The one thing that differs from the refused case: the product has no limit.
    expect(ask({ owned: 2, qty: 1 })).toBeNull();
    expect(marketBasketProblem({ product: limited, variant: variant(), qty: 2, owned: 1 })?.message).toContain("at most 1 more");
  });
  it("an order needs something in the basket, and every line still on the shelf when it is placed", () => {
    expect(codeOf(marketStockProblem([]))).toBe("EMPTY_BASKET");
    expect(codeOf(marketStockProblem([{ product: product(), variant: variant({ stock: 1 }), qty: 1 }]))).toBeNull();
    expect(codeOf(marketStockProblem([{ product: product(), variant: variant({ stock: 0 }), qty: 1 }]))).toBe("OUT_OF_STOCK");
    expect(codeOf(marketStockProblem([{ product: product(), variant: variant({ stock: 1 }), qty: 2 }]))).toBe("INSUFFICIENT_STOCK");
  });
});

describe("cancelling an order", () => {
  it("is allowed while it is processing and at no other status", () => {
    const by = (status: MarketOrder["status"]) => codeOf(marketCancelProblem(order({ status })));
    expect([by("processing"), by("shipped"), by("delivered"), by("cancelled")]).toEqual([null, "ORDER_ALREADY_SHIPPED", "ORDER_ALREADY_SHIPPED", "ORDER_CANCELLED"]);
  });
  it("refunds in full, each part to where it came from", () => {
    expect(marketCancelRefund(order())).toEqual({ toCharges: [{ chargeId: "ch_1", amount: 108 }], toCard: 108, toStoreCredit: 0, toGiftCard: 0 });
    const mixed = order({ giftCardApplied: 40, storeCreditApplied: 8, paid: 60, charges: [{ id: "ch_1", amount: 60, refunded: 0 }] });
    expect(marketCancelRefund(mixed)).toEqual({ toCharges: [{ chargeId: "ch_1", amount: 60 }], toCard: 60, toStoreCredit: 8, toGiftCard: 40 });
  });
  it("gives money back to the card up to what is left on each charge, and the rest as store credit", () => {
    const charges = [{ id: "ch_1", amount: 60, refunded: 50 }, { id: "ch_2", amount: 15, refunded: 0 }];
    expect(marketRefundToCard(charges, 20)).toEqual({ toCharges: [{ chargeId: "ch_1", amount: 10 }, { chargeId: "ch_2", amount: 10 }], toCard: 20, toStoreCredit: 0 });
    expect(marketRefundToCard(charges, 40)).toEqual({ toCharges: [{ chargeId: "ch_1", amount: 10 }, { chargeId: "ch_2", amount: 15 }], toCard: 25, toStoreCredit: 15 });
  });
});

describe("changing an order that has not shipped", () => {
  const p = product();
  const variants = [variant(), variant({ id: "P-HEAD-BLUE", colour: "Blue" }), variant({ id: "P-HEAD-GOLD", colour: "Gold", price: 120 }), variant({ id: "P-HEAD-GONE", colour: "Red", stock: 0 }), variant({ id: "OTHER", productId: "P-OTHER" })];
  const processing = order({ status: "processing", shippedOn: null, deliveredOn: null, trackingNumber: null });
  const ctx = (over: Partial<MarketChangeContext> = {}): MarketChangeContext => ({ address: undefined, product: (id) => (id === "P-HEAD" ? p : id === "P-OTHER" ? product({ id: "P-OTHER" }) : undefined), variant: (id) => variants.find((v) => v.id === id), promo: null, ...over });
  const quote = (change: MarketOrderChange, over: Partial<MarketChangeContext> = {}, of: MarketOrder = processing) => marketChangeQuote(of, change, ctx(over)) as MarketChangeQuote;
  const refusal = (change: MarketOrderChange, over: Partial<MarketChangeContext> = {}, of: MarketOrder = processing) => (marketChangeQuote(of, change, ctx(over)) as MarketProblem).code;

  it("to express: the difference is the shipping", () => {
    expect(quote({ shippingMethod: "express" })).toMatchObject({ difference: 14.99, shippingMethod: "express", pricing: { total: 122.99, shipping: 14.99 } });
  });
  it("to an address in another city: the difference is the tax", () => {
    const karrow = address({ id: "addr_k", city: "Karrow" });
    expect(quote({ addressId: "addr_k" }, { address: karrow })).toMatchObject({ difference: -2.5, pricing: { tax: 5.5, total: 105.5 } });
  });
  it("to another colour at the same price: nothing to pay; at a dearer one: the price and its tax", () => {
    expect(quote({ swaps: [{ lineNo: 1, variantId: "P-HEAD-BLUE" }] })).toMatchObject({ difference: 0, pricing: { lines: [{ variantId: "P-HEAD-BLUE", colour: "Blue" }] } });
    expect(quote({ swaps: [{ lineNo: 1, variantId: "P-HEAD-GOLD" }] }).difference).toBe(21.6);
  });
  it("keeps the price a line was bought at, whatever the shelf says now", () => {
    const bought = order({ ...processing, lines: [line({ unitPrice: 90, lineTotal: 90, tax: 7.2 })], subtotal: 90, tax: 7.2, total: 97.2 });
    expect(quote({ shippingMethod: "express" }, {}, bought)).toMatchObject({ difference: 14.99, pricing: { subtotal: 90 } });
  });
  it("keeps the code the order was placed with", () => {
    const withCode = order({ ...processing, promoCode: "TEN", lines: [line({ discount: 10, tax: 7.2 })], discount: 10, tax: 7.2, total: 97.2 });
    expect(quote({ shippingMethod: "express" }, { promo: promo() }, withCode)).toMatchObject({ difference: 14.99, pricing: { discount: 10 } });
  });
  it("is refused once the order has shipped, been delivered or been cancelled", () => {
    const at = (status: MarketOrder["status"]) => refusal({ shippingMethod: "express" }, {}, order({ status }));
    expect([at("shipped"), at("delivered"), at("cancelled")]).toEqual(["ORDER_ALREADY_SHIPPED", "ORDER_ALREADY_SHIPPED", "ORDER_CANCELLED"]);
  });
  it("is refused for nothing to change, an address that is not theirs, another product, a variant that is gone, and express to a locker", () => {
    expect(refusal({})).toBe("NO_CHANGE");
    expect(refusal({ addressId: "addr_x" }, { address: null })).toBe("UNKNOWN_ADDRESS");
    expect(refusal({ swaps: [{ lineNo: 1, variantId: "OTHER" }] })).toBe("DIFFERENT_PRODUCT");
    expect(refusal({ swaps: [{ lineNo: 1, variantId: "P-HEAD-BLACK" }] })).toBe("NO_CHANGE");
    expect(refusal({ swaps: [{ lineNo: 1, variantId: "P-HEAD-GONE" }] })).toBe("OUT_OF_STOCK");
    expect(refusal({ swaps: [{ lineNo: 9, variantId: "P-HEAD-BLUE" }] })).toBe("NOT_IN_ORDER");
    expect(refusal({ addressId: "addr_l", shippingMethod: "express" }, { address: address({ id: "addr_l", kind: "locker" }) })).toBe("NO_EXPRESS_TO_LOCKER");
  });
  it("settles a difference: more is charged; less goes back to the card, then to store credit", () => {
    expect(marketChangeSettlement(processing, 14.99)).toEqual({ toCharge: 14.99, toCharges: [], toCard: 0, toStoreCredit: 0 });
    expect(marketChangeSettlement(processing, -2.5)).toEqual({ toCharge: 0, toCharges: [{ chargeId: "ch_1", amount: 2.5 }], toCard: 2.5, toStoreCredit: 0 });
    expect(marketChangeSettlement({ charges: [{ id: "ch_1", amount: 2, refunded: 0 }] }, -2.5)).toMatchObject({ toCard: 2, toStoreCredit: 0.5 });
  });
});
