import { describe, expect, it } from "vitest";
import { address, product, promo, variant } from "./fixtures.js";
import { allocate, shareOf } from "./money.js";
import { isMarketProblem, marketPrice, type MarketPricing, type MarketPricingInput } from "./pricing.js";
import { marketPromoEffect, marketPromoProblem } from "./promos.js";
import type { MarketProblem } from "./types.js";

const headphones = product();
const tips = product({ id: "P-TIPS", name: "Test Tips", category: "accessories", price: 10 });
const items = (price = 100, qty = 1) => [{ product: headphones, variant: variant({ price }), qty }];
const priced = (input: Partial<MarketPricingInput>): MarketPricing => {
  const p = marketPrice({ items: items(), promo: null, address: address(), shippingMethod: "standard", ...input });
  if (isMarketProblem(p)) throw new Error(`${p.code}: ${p.message}`);
  return p;
};
const refused = (input: Partial<MarketPricingInput>): MarketProblem => marketPrice({ items: items(), promo: null, address: address(), shippingMethod: "standard", ...input }) as MarketProblem;
const lines = (cents: number, p = headphones) => [{ product: p, cents }];
const codeOf = (p: MarketProblem | null) => p?.code ?? null;

describe("the order total", () => {
  it("is items − discount + shipping + tax, then gift card, then store credit, then the card", () => {
    const p = priced({ items: items(50), promo: promo({ value: 10 }), giftCardBalance: 20, storeCredit: 5 });
    // $50 − $5 = $45 of items; standard shipping (under $75) $5.99; Velmora's 8% on $45 = $3.60.
    expect(p).toMatchObject({ subtotal: 50, discount: 5, shipping: 5.99, tax: 3.6, total: 54.59, giftCardApplied: 20, storeCreditApplied: 5, amountDue: 29.59 });
  });

  it("charges tax on the items after the discount and never on shipping", () => {
    expect(priced({ items: items(50) }).tax).toBe(4);
    expect(priced({ items: items(50), shippingMethod: "express" }).tax).toBe(4);
    expect(priced({ items: items(50), promo: promo({ value: 50 }) }).tax).toBe(2);
  });

  it.each([["Velmora", 8], ["Ostrand", 6.5], ["Quillhaven", 7.25], ["Brenmoor", 0], ["Tessalind", 9], ["Karrow", 5.5]])("charges %s's tax: %d on $100", (city, tax) => {
    expect(priced({ address: address({ city }) })).toMatchObject({ tax, taxRate: tax });
  });

  it("gives every line its share of the discount and of the tax, to the cent, adding up to the order's", () => {
    const three = [{ product: headphones, variant: variant({ price: 33.33 }), qty: 1 }, { product: headphones, variant: variant({ id: "B", price: 33.33 }), qty: 1 }, { product: headphones, variant: variant({ id: "C", price: 33.34 }), qty: 1 }];
    const p = priced({ items: three, promo: promo({ kind: "amount", value: 10 }) });
    expect(p.lines.map((l) => l.discount)).toEqual([3.33, 3.33, 3.34]);
    expect(p.lines.reduce((sum, l) => sum + Math.round(l.tax * 100), 0)).toBe(Math.round(p.tax * 100));
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(100, [0, 5, 0])).toEqual([0, 100, 0]);
    expect([1, 2, 3].map((k) => shareOf(100, 3, k) - shareOf(100, 3, k - 1))).toEqual([33, 34, 33]);
  });
});

describe("a gift card and store credit", () => {
  it("a card with less than the total pays what it has, and the rest is due", () => {
    expect(priced({ giftCardBalance: 40 })).toMatchObject({ total: 108, giftCardApplied: 40, amountDue: 68 });
  });
  it("a card with more than the total pays the total and keeps the rest", () => {
    expect(priced({ giftCardBalance: 150 })).toMatchObject({ total: 108, giftCardApplied: 108, amountDue: 0 });
  });
  it("store credit pays after the gift card, and only what is left", () => {
    expect(priced({ giftCardBalance: 100, storeCredit: 50 })).toMatchObject({ giftCardApplied: 100, storeCreditApplied: 8, amountDue: 0 });
    expect(priced({ storeCredit: 50 })).toMatchObject({ giftCardApplied: 0, storeCreditApplied: 50, amountDue: 58 });
  });
});

describe("promo codes", () => {
  it("percent: takes its percentage off the eligible items", () => {
    expect(marketPromoEffect(promo({ kind: "percent", value: 15 }), lines(20000))).toMatchObject({ total: 3000, freeShipping: false });
  });
  it("amount: takes its dollars off, and never more than the items come to", () => {
    expect(marketPromoEffect(promo({ kind: "amount", value: 20 }), lines(20000)).total).toBe(2000);
    expect(marketPromoEffect(promo({ kind: "amount", value: 20 }), lines(1500)).total).toBe(1500);
  });
  it("free shipping: takes nothing off the items and makes standard shipping free, and only standard", () => {
    const free = promo({ kind: "free-shipping", value: 0 });
    expect(marketPromoEffect(free, lines(5000))).toMatchObject({ total: 0, freeShipping: true });
    expect(priced({ items: items(50) }).shipping).toBe(5.99);
    expect(priced({ items: items(50), promo: free })).toMatchObject({ shipping: 0, discount: 0 });
    expect(priced({ items: items(50), promo: free, shippingMethod: "express" }).shipping).toBe(14.99);
  });

  it("a minimum spend is met at the amount exactly and missed a cent under it, and the refusal says by how much", () => {
    const min = promo({ minSpend: 100 });
    expect(marketPromoProblem(min, { lines: lines(10000), priorOrders: 0 })).toBeNull();
    const short = marketPromoProblem(min, { lines: lines(9999), priorOrders: 0 });
    expect(short).toMatchObject({ code: "PROMO_MIN_SPEND" });
    expect(short?.message).toContain("$0.01 short");
  });

  it("a category limit discounts the lines of its categories only, and counts only those toward its minimum", () => {
    const earbudsOnly = promo({ kind: "percent", value: 10, categories: ["accessories"], minSpend: 10 });
    const both = [{ product: headphones, cents: 10000 }, { product: tips, cents: 1000 }];
    expect(marketPromoEffect(earbudsOnly, both)).toMatchObject({ perLine: [0, 100], total: 100 });
    expect(marketPromoProblem(earbudsOnly, { lines: both, priorOrders: 0 })).toBeNull();
    // The same basket with a cent less of the eligible category: the $100 of headphones does not help.
    expect(codeOf(marketPromoProblem(earbudsOnly, { lines: [{ product: headphones, cents: 10000 }, { product: tips, cents: 999 }], priorOrders: 0 }))).toBe("PROMO_MIN_SPEND");
    expect(codeOf(marketPromoProblem(earbudsOnly, { lines: lines(10000), priorOrders: 0 }))).toBe("PROMO_NOT_APPLICABLE");
  });

  it("never applies to a clearance item", () => {
    const cleared = product({ finalSale: true });
    expect(codeOf(marketPromoProblem(promo(), { lines: lines(10000, cleared), priorOrders: 0 }))).toBe("PROMO_NOT_APPLICABLE");
    expect(marketPromoEffect(promo(), [{ product: cleared, cents: 10000 }, { product: headphones, cents: 10000 }]).perLine).toEqual([0, 1000]);
  });

  it("is good from its first day to its last by the world's clock, and on no other day", () => {
    const march = promo({ validFrom: "2027-03-01", validTo: "2027-03-31" });
    const on = (today: string) => codeOf(marketPromoProblem(march, { lines: lines(10000), priorOrders: 0, today }));
    expect([on("2027-02-28"), on("2027-03-01"), on("2027-03-31"), on("2027-04-01")]).toEqual(["PROMO_NOT_YET_VALID", null, null, "PROMO_EXPIRED"]);
  });

  it("a first-order code is refused to an account that has ordered before, and a code that is none is unknown", () => {
    const first = promo({ firstOrderOnly: true });
    expect(marketPromoProblem(first, { lines: lines(10000), priorOrders: 0 })).toBeNull();
    expect(codeOf(marketPromoProblem(first, { lines: lines(10000), priorOrders: 1 }))).toBe("PROMO_FIRST_ORDER_ONLY");
    expect(marketPromoProblem(undefined, { lines: lines(10000), priorOrders: 0 })).toMatchObject({ code: "UNKNOWN_PROMO", status: 404 });
  });
});

describe("shipping", () => {
  it("standard is free at the threshold exactly and charged a cent under it, measured before any discount", () => {
    expect(priced({ items: items(74.99) }).shipping).toBe(5.99);
    expect(priced({ items: items(75) }).shipping).toBe(0);
    // $75 of items with half off is $37.50 to pay: still free, the threshold is the items' price.
    expect(priced({ items: items(75), promo: promo({ value: 50 }) }).shipping).toBe(0);
  });

  it("express and next-day cost the same whatever the basket comes to", () => {
    expect([priced({ items: items(20), shippingMethod: "express" }).shipping, priced({ items: items(500), shippingMethod: "express" }).shipping]).toEqual([14.99, 14.99]);
    expect(priced({ items: items(500), shippingMethod: "next-day" }).shipping).toBe(24.99);
  });

  it("express does not go to a parcel locker; standard does", () => {
    const locker = address({ kind: "locker" });
    expect(refused({ address: locker, shippingMethod: "express" })).toMatchObject({ code: "NO_EXPRESS_TO_LOCKER" });
    expect(refused({ address: locker, shippingMethod: "next-day" })).toMatchObject({ code: "NO_NEXT_DAY_TO_LOCKER" });
    expect(priced({ address: locker, shippingMethod: "standard" }).shippingOption.available).toBe(true);
    expect(priced({ address: address({ kind: "work" }), shippingMethod: "express" }).shipping).toBe(14.99);
  });

  it("an oversized item goes by standard or express to a street address, never next-day and never to a locker", () => {
    const big = [{ product: product({ oversized: true, name: "Big Speakers" }), variant: variant(), qty: 1 }];
    expect(refused({ items: big, shippingMethod: "next-day" })).toMatchObject({ code: "OVERSIZED_NO_NEXT_DAY" });
    expect(refused({ items: big, address: address({ kind: "locker" }) })).toMatchObject({ code: "LOCKER_TOO_SMALL" });
    expect(priced({ items: big, shippingMethod: "express" }).shipping).toBe(14.99);
    expect(priced({ items: big }).shippingOption.available).toBe(true);
  });

  it("does not deliver outside the six cities, by any method", () => {
    for (const shippingMethod of ["standard", "express", "next-day"] as const) expect(refused({ address: address({ city: "Portmere" }), shippingMethod })).toMatchObject({ code: "OUTSIDE_DELIVERY_AREA" });
  });
});

describe("delivery dates, from the world's clock (Monday 1 March 2027)", () => {
  const arrives = (input: Partial<MarketPricingInput>) => {
    const o = priced(input).shippingOption;
    return [o.shipsOn, o.earliestDelivery, o.estimatedDelivery];
  };
  it("standard leaves today and takes three to five business days", () => {
    expect(arrives({})).toEqual(["2027-03-01", "2027-03-04", "2027-03-08"]);
  });
  it("express takes one business day to a near city and two to a far one", () => {
    expect(arrives({ shippingMethod: "express" })).toEqual(["2027-03-01", "2027-03-02", "2027-03-02"]);
    expect(arrives({ shippingMethod: "express", address: address({ city: "Karrow" }) })).toEqual(["2027-03-01", "2027-03-03", "2027-03-03"]);
  });
  it("next-day to a near city makes its 14:00 cut-off at 14:00 and misses it at 14:01", () => {
    expect(arrives({ shippingMethod: "next-day", now: "2027-03-01T14:00:00Z" })).toEqual(["2027-03-01", "2027-03-02", "2027-03-02"]);
    expect(arrives({ shippingMethod: "next-day", now: "2027-03-01T14:01:00Z" })).toEqual(["2027-03-02", "2027-03-03", "2027-03-03"]);
  });
  it("next-day to a far city has an 08:00 cut-off, which the world's 09:00 has passed: it arrives when express does", () => {
    const karrow = address({ city: "Karrow" });
    expect(arrives({ shippingMethod: "next-day", address: karrow, now: "2027-03-01T08:00:00Z" })[2]).toBe("2027-03-02");
    expect(arrives({ shippingMethod: "next-day", address: karrow })).toEqual(["2027-03-02", "2027-03-03", "2027-03-03"]);
    expect(arrives({ shippingMethod: "express", address: karrow })[2]).toBe("2027-03-03");
  });
  it("an order placed after 15:00, or at the weekend, leaves on the next business day", () => {
    expect(arrives({ now: "2027-03-01T15:00:00Z" })[0]).toBe("2027-03-01");
    expect(arrives({ now: "2027-03-01T15:01:00Z" })[0]).toBe("2027-03-02");
    expect(arrives({ now: "2027-03-06T09:00:00Z" })[0]).toBe("2027-03-08");
    expect(arrives({ shippingMethod: "express", now: "2027-03-05T16:00:00Z" })).toEqual(["2027-03-08", "2027-03-09", "2027-03-09"]);
  });
  it("an order with a back-ordered item leaves whole, on the day that item ships", () => {
    const waiting = [{ product: headphones, variant: variant({ stock: 0, backOrderShipsOn: "2027-03-10" }), qty: 1 }, { product: tips, variant: variant({ id: "T", productId: "P-TIPS", price: 10 }), qty: 1 }];
    expect(arrives({ items: waiting, shippingMethod: "express" })).toEqual(["2027-03-10", "2027-03-11", "2027-03-11"]);
    expect(arrives({ items: [waiting[1]!], shippingMethod: "express" })[0]).toBe("2027-03-01");
  });
});
