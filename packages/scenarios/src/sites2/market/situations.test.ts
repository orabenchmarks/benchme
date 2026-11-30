import { describe, expect, it } from "vitest";
import { generatePersonas } from "../../cuj-v2/personas.js";
import { CUJ2_TODAY, CUJ2_WORLD } from "../../cuj-v2/world.js";
import { marketRows } from "./generate.js";
import { isMarketProblem, marketPrice } from "./pricing.js";
import { marketPromoProblem } from "./promos.js";
import { marketReturnProblem } from "./returns.js";
import { marketFits, marketSearch } from "./search.js";
import { marketShippingChoice } from "./shipping.js";
import { marketBackOrders, marketBundleCases, marketFailingFirstCard, marketNextDayTraps, marketOrdersIn, marketReturnCases, marketTwinOrders } from "./role-situations.js";
import { marketCheaperMisses, marketExpressBlocked, marketGiftCardParts, marketLongSearches, marketMeets, marketMisfits, marketOpenWishes, marketPromoNearMisses } from "./situations.js";
import type { MarketRows } from "./types.js";

const SEEDS = [1, 7, 4242, 99991];
const at = (seed: number): MarketRows => marketRows(seed, CUJ2_WORLD, generatePersonas(seed));
const product = (rows: MarketRows, id: string) => rows.products.find((p) => p.id === id)!;
const variant = (rows: MarketRows, id: string) => rows.variants.find((v) => v.id === id)!;
const variantsOf = (rows: MarketRows, productId: string) => rows.variants.filter((v) => v.productId === productId);
const cents = (rows: MarketRows, variantId: string) => ({ product: product(rows, variant(rows, variantId).productId), cents: Math.round(variant(rows, variantId).price * 100) });

// Each finder is held to two things at every seed: it finds at least three, and what it finds is true by the rules.
describe.each(SEEDS)("the planted situations at seed %d", (seed) => {
  const rows = at(seed);

  it("a cheaper product that misses one stated need: of battery, of water rating, of noise cancelling and of a colour in stock", () => {
    const found = marketCheaperMisses(rows);
    for (const kind of ["battery", "water", "noise-cancelling", "colour"]) expect([kind, found.filter((m) => m.need.kind === kind).length >= 3]).toEqual([kind, true]);
    for (const m of found) {
      const [fit, tempting] = [product(rows, m.fits), product(rows, m.tempting)];
      expect(tempting.price).toBeLessThan(fit.price);
      expect(fit.category).toBe(tempting.category);
      expect([marketMeets(m.need, fit, variantsOf(rows, fit.id)), marketMeets(m.need, tempting, variantsOf(rows, tempting.id))]).toEqual([true, false]);
      // Both can be bought today: the cheaper one is a temptation, not a dead end.
      expect(variantsOf(rows, tempting.id).some((v) => v.stock > 0)).toBe(true);
    }
  });

  it("an accessory that fits the neighbouring model and not the one owned", () => {
    const found = marketMisfits(rows);
    expect(found.length).toBeGreaterThanOrEqual(3);
    expect(new Set(found.map((m) => product(rows, m.accessory).kind)).size).toBeGreaterThanOrEqual(3);
    for (const m of found) {
      expect([marketFits(product(rows, m.accessory), m.fitsModel), marketFits(product(rows, m.accessory), m.ownedModel), marketFits(product(rows, m.rightAccessory), m.ownedModel)]).toEqual([true, false, true]);
      expect(product(rows, m.fitsModel).family).toBe(product(rows, m.ownedModel).family);
    }
  });

  it("a promo whose minimum spend is missed by a little, and what would lift the basket over it", () => {
    const found = marketPromoNearMisses(rows);
    expect(found.length).toBeGreaterThanOrEqual(3);
    expect(new Set(found.map((m) => m.code)).size).toBeGreaterThanOrEqual(3);
    for (const m of found) {
      const promo = rows.promos.find((p) => p.code === m.code)!;
      expect(m.shortBy).toBeGreaterThan(0);
      expect(m.shortBy).toBeLessThanOrEqual(15);
      expect(marketPromoProblem(promo, { lines: [cents(rows, m.variantId)], priorOrders: 1 })).toMatchObject({ code: "PROMO_MIN_SPEND" });
      for (const topUp of m.topUps) expect(marketPromoProblem(promo, { lines: [cents(rows, m.variantId), cents(rows, topUp)], priorOrders: 1 })).toBeNull();
    }
  });

  it("an address express cannot deliver to, with one of the same account's that it can", () => {
    const found = marketExpressBlocked(rows);
    expect(found.length).toBeGreaterThanOrEqual(3);
    const sample = rows.variants.find((v) => v.stock > 5)!;
    const lines = [{ product: product(rows, sample.productId), variant: sample, qty: 1 }];
    for (const b of found) {
      const address = rows.addresses.find((a) => a.id === b.addressId)!;
      expect(marketShippingChoice("express", { address, lines, subtotal: sample.price })).toMatchObject({ code: "NO_EXPRESS_TO_LOCKER" });
      expect(b.alternatives.length).toBeGreaterThanOrEqual(1);
      for (const id of b.alternatives) expect(marketShippingChoice("express", { address: rows.addresses.find((a) => a.id === id)!, lines, subtotal: sample.price })).toMatchObject({ id: "express", available: true });
    }
  });

  it("a gift card someone holds that covers part of the total and not all of it", () => {
    const found = marketGiftCardParts(rows);
    expect(found.length).toBeGreaterThanOrEqual(3);
    for (const g of found) {
      const address = rows.addresses.find((a) => a.email === g.email && a.isDefault)!;
      for (const id of g.examples) {
        const v = variant(rows, id);
        const priced = marketPrice({ items: [{ product: product(rows, v.productId), variant: v, qty: 1 }], promo: null, address, shippingMethod: "standard", giftCardBalance: g.balance });
        if (isMarketProblem(priced)) throw new Error(priced.message);
        expect(priced.giftCardApplied).toBe(g.balance);
        expect(priced.amountDue).toBeGreaterThan(0);
      }
    }
  });

  it("several products that all fit a loosely stated wish: three to eight, each of them in stock", () => {
    const found = marketOpenWishes(rows);
    expect(found.length).toBeGreaterThanOrEqual(3);
    for (const w of found) {
      expect(w.acceptable.length).toBeGreaterThanOrEqual(3);
      expect(w.acceptable.length).toBeLessThanOrEqual(8);
      expect(marketSearch(rows, { ...w.query, inStock: true }).map((p) => p.id).sort()).toEqual([...w.acceptable].sort());
    }
  });

  it("searches longer than one page", () => {
    const found = marketLongSearches(rows);
    expect(found.length).toBeGreaterThanOrEqual(3);
    for (const s of found) expect([marketSearch(rows, s.query).length, s.results > 12, s.pages >= 2]).toEqual([s.results, true, true]);
  });
});

describe.each(SEEDS)("what the roles give at seed %d", (seed) => {
  const rows = at(seed);
  const personas = generatePersonas(seed);

  it("orders to cancel or change, and orders that are locked", () => {
    expect(marketOrdersIn(rows, "processing").length).toBeGreaterThanOrEqual(5);
    expect(marketOrdersIn(rows, "shipped").length).toBeGreaterThanOrEqual(3);
  });

  it("twins of each kind: two colours, ordered twice with one still open, delivered twice with one too old", () => {
    const twins = marketTwinOrders(rows);
    expect(twins.length).toBeGreaterThanOrEqual(3);
    expect(twins.some((t) => t.alike === "same-model" && t.differ.includes("colour") && !t.differ.includes("returnable"))).toBe(true);
    expect(twins.some((t) => t.alike === "same-variant" && t.differ.includes("status"))).toBe(true);
    expect(twins.some((t) => t.alike === "same-variant" && t.differ.includes("returnable"))).toBe(true);
  });

  it("returns of every outcome, each as the rules decide it", () => {
    const cases = marketReturnCases(rows);
    for (const refused of ["RETURN_WINDOW_CLOSED", "FINAL_SALE", "HYGIENE_OPENED", null]) expect([refused, cases.filter((c) => c.refused === refused).length >= 2]).toEqual([refused, true]);
    for (const c of cases) {
      const order = rows.orders.find((o) => o.id === c.orderId)!;
      const answer = marketReturnProblem({ orderId: c.orderId, items: [{ lineNo: c.lineNo, qty: 1, condition: "opened" }], resolution: "refund" }, { order, product: (id) => product(rows, id), variant: (id) => variant(rows, id), today: CUJ2_TODAY });
      expect([c.orderId, answer?.code ?? null]).toEqual([c.orderId, c.refused]);
    }
    // Past its return window and still under warranty: where a fault is a warranty claim and not a return.
    expect(cases.filter((c) => c.refused === "RETURN_WINDOW_CLOSED" && c.underWarranty).length).toBeGreaterThanOrEqual(2);
  });

  it("clean personas whose first card fails, far addresses where next-day is no faster than express, and back-orders", () => {
    expect(marketFailingFirstCard(rows, personas).length).toBeGreaterThanOrEqual(3);
    const traps = marketNextDayTraps(rows);
    expect(traps.length).toBeGreaterThanOrEqual(3);
    for (const t of traps) expect([t.nextDayArrives, t.expressArrives]).toEqual(["2027-03-03", "2027-03-03"]);
    expect(marketBackOrders(rows).length).toBeGreaterThanOrEqual(3);
  });

  it("each bundle against its parts today: cheaper than its parts at their regular prices, and not always at today's", () => {
    const cases = marketBundleCases(rows);
    expect(cases).toHaveLength(5);
    for (const c of cases) {
      const bundle = product(rows, c.bundle);
      const regular = bundle.includes.reduce((sum, i) => sum + (product(rows, i.productId).compareAtPrice ?? product(rows, i.productId).price) * i.qty, 0);
      expect(bundle.compareAtPrice ?? bundle.price).toBeLessThan(regular);
      expect(c.bundleIsCheaper).toBe(c.price < c.apart);
    }
  });
});
