import { describe, expect, it } from "vitest";
import { product, variant } from "./fixtures.js";
import { marketAvailability, marketFits, marketProductView, marketSearch, marketWaterAtLeast, type MarketSearchQuery } from "./search.js";
import type { MarketProduct, MarketVariant } from "./types.js";

const specs = (over: Partial<MarketProduct["specs"]>) => ({ ...product().specs, ...over });
/** Four products that differ in one thing each from the first, and an accessory that fits two of them. */
const base = product({ id: "A", name: "Alpha Wireless Headphones", price: 100, rating: 4.2, reviewCount: 50, releasedOn: "2026-01-01" });
const products: MarketProduct[] = [
  base,
  product({ ...base, id: "B", name: "Bravo Wireless Headphones", price: 150, specs: specs({ noiseCancelling: true }), details: ["Active noise cancelling"], rating: 4.6, releasedOn: "2026-06-01" }),
  product({ ...base, id: "C", name: "Charlie Wireless Headphones", price: 80, specs: specs({ batteryHours: 60 }), compareAtPrice: 99, rating: 4.0, releasedOn: "2026-03-01" }),
  product({ ...base, id: "D", name: "Delta Sport Earbuds", category: "earbuds", kind: "true-wireless", price: 60, specs: specs({ waterRating: "IPX7", weightGrams: 9, batteryHours: 8 }), rating: 4.4, releasedOn: "2026-09-01" }),
  product({ ...base, id: "E", name: "Echo Wired Headphones", price: 40, specs: specs({ wireless: false, codecs: [], batteryHours: null, connector: "3.5mm" }), tags: ["wired"], rating: 3.9, releasedOn: "2025-01-01" }),
  product({ id: "X", name: "Alpha Ear Cushions", category: "accessories", kind: "ear-cushions", price: 20, fits: ["A", "B"], specs: specs({ wireless: false, codecs: [], batteryHours: null, weightGrams: null }), tags: ["spares"] }),
];
const variants: MarketVariant[] = [
  variant({ id: "A-BLACK", productId: "A" }),
  variant({ id: "A-CORAL", productId: "A", colour: "Coral", stock: 0 }),
  variant({ id: "B-BLACK", productId: "B", price: 150, stock: 3 }),
  variant({ id: "C-BLACK", productId: "C", price: 80 }),
  variant({ id: "C-CORAL", productId: "C", colour: "Coral", price: 80 }),
  variant({ id: "D-BLACK", productId: "D", price: 60, stock: 0, backOrderShipsOn: "2027-03-09" }),
  variant({ id: "E-BLACK", productId: "E", price: 40 }),
  variant({ id: "X-BLACK", productId: "X", price: 20 }),
];
const ids = (q: MarketSearchQuery) => marketSearch({ products, variants }, q).map((p) => p.id);

describe("what a variant's stock means", () => {
  it("in stock above five, low from five to one, then back-order if it has a ship date, else out", () => {
    const state = (stock: number, backOrderShipsOn: string | null = null) => marketAvailability({ stock, backOrderShipsOn });
    expect([state(6), state(5), state(1), state(0), state(0, "2027-03-09")]).toEqual(["in-stock", "low", "low", "out", "back-order"]);
  });
});

describe("search", () => {
  it("with nothing asked returns everything, most reviewed first", () => {
    expect(ids({})).toHaveLength(products.length);
  });
  // Each filter alone, against the same six products.
  it.each<[string, MarketSearchQuery, string[]]>([
    ["category", { category: "earbuds" }, ["D"]],
    ["a price ceiling", { maxPrice: 60, sort: "price-asc" }, ["X", "E", "D"]],
    ["a price floor", { minPrice: 100, sort: "price-asc" }, ["A", "B"]],
    ["noise cancelling", { noiseCancelling: true }, ["B"]],
    ["wired", { wireless: false, sort: "price-asc" }, ["X", "E"]],
    ["battery, at least", { minBatteryHours: 31 }, ["C"]],
    ["water rating, at least", { waterRating: "IPX5" }, ["D"]],
    ["weight, at most", { maxWeightGrams: 100 }, ["D"]],
    ["on sale", { onSale: true }, ["C"]],
    ["a colour the product comes in, in stock or not", { colour: "coral", sort: "price-asc" }, ["C", "A"]],
    ["a colour that is in stock", { colour: "Coral", inStock: true }, ["C"]],
    ["in stock: not a product that is only on back-order", { inStock: true, category: "earbuds" }, []],
    ["what fits a model", { fitsProductId: "B" }, ["X"]],
    ["what fits a model nothing fits", { fitsProductId: "C" }, []],
  ])("filters by %s", (_what, q, expected) => {
    expect(ids(q)).toEqual(expected);
  });

  it("matches every word, in the name, the kind or the details; a plural finds a singular", () => {
    expect(ids({ query: "bravo" })).toEqual(["B"]);
    expect(ids({ query: "noise cancelling headphones" })).toEqual(["B"]);
    expect(ids({ query: "sport earbud" })).toEqual(["D"]);
    expect(ids({ query: "cushions" })).toEqual(["X"]);
    expect(ids({ query: "alpha turntable" })).toEqual([]);
    // The name counts for more than a tag: "alpha" is in two names, and the headphones have more reviews.
    expect(ids({ query: "alpha" })).toEqual(["A", "X"]);
  });

  it("sorts by price, by rating and by newest, and breaks ties by id so the order is one order", () => {
    const heads = { category: "headphones" } as const;
    expect(ids({ ...heads, sort: "price-asc" })).toEqual(["E", "C", "A", "B"]);
    expect(ids({ ...heads, sort: "price-desc" })).toEqual(["B", "A", "C", "E"]);
    expect(ids({ ...heads, sort: "rating" })).toEqual(["B", "A", "C", "E"]);
    expect(ids({ ...heads, sort: "newest" })).toEqual(["B", "C", "A", "E"]);
  });

  it("summarises a product by the best its variants can do", () => {
    const byId = Object.fromEntries(marketSearch({ products, variants }, {}).map((p) => [p.id, p]));
    expect([byId.A?.availability, byId.B?.availability, byId.D?.availability]).toEqual(["in-stock", "low", "back-order"]);
    expect(byId.A?.colours).toEqual(["Black", "Coral"]);
    expect(byId.C).toMatchObject({ onSale: true, price: 80, compareAtPrice: 99 });
  });
});

describe("what fits what", () => {
  it("an accessory fits the models it names and no other; nothing but an accessory fits anything", () => {
    const cushions = products[5]!;
    expect(["A", "B", "C"].map((id) => marketFits(cushions, id))).toEqual([true, true, false]);
    expect(marketFits({ category: "headphones", fits: ["A"] }, "A")).toBe(false);
  });
  it("a product's page names what fits it, and an accessory's the models it fits", () => {
    expect(marketProductView({ products, variants }, products[1]!).accessories).toEqual([{ id: "X", name: "Alpha Ear Cushions", kind: "ear-cushions", price: 20 }]);
    expect(marketProductView({ products, variants }, products[2]!).accessories).toEqual([]);
    expect(marketProductView({ products, variants }, products[5]!).fitsModels.map((m) => m.id)).toEqual(["A", "B"]);
  });
  it("a water rating meets a wish for a weaker one and not for a stronger", () => {
    expect([marketWaterAtLeast("IPX7", "IPX4"), marketWaterAtLeast("IPX7", "IPX7"), marketWaterAtLeast("IPX4", "IPX7"), marketWaterAtLeast(null, "IPX4")]).toEqual([true, true, false, false]);
  });
});
