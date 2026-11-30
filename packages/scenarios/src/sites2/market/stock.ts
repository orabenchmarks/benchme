import { int, shuffle, substream, type Rng } from "../../prng.js";
import { MARKET_CATALOG, detailsOf, slugOf, type CatalogItem } from "./catalog/index.js";
import { MARKET_TODAY, addDays, businessDayOnOrAfter } from "./dates.js";
import { marketFaultPicks, saleEndingProducts, type MarketFaultPick } from "./faults.js";
import { allocate } from "./money.js";
import type { MarketFault, MarketProduct, MarketVariant } from "./types.js";

/** How many models are cleared out as final sale, and how many more are on sale, at any seed. */
const CLEARANCE_COUNT = 4;
const SALE_COUNT = 9;
/** Units on hand at or under this are "low". */
export const MARKET_LOW_STOCK = 5;

/**
 * Pairs of neighbours that share a colour, cheaper first. At every seed four of them are planted: the cheaper model
 * is out of stock in the shared colour and the dearer one has it, which is one way a cheaper product misses a stated
 * need (./situations.ts).
 */
export const MARKET_COLOUR_NEIGHBOURS: readonly (readonly [cheaper: string, dearer: string, colour: string])[] = [
  ["HA-HP-DRIFT", "HA-HP-DRIFT-PRO", "Chalk White"],
  ["HA-HP-BREAKWATER-SE", "HA-HP-BREAKWATER", "Stone"],
  ["HA-EB-SHOAL", "HA-EB-SHOAL-PRO", "White"],
  ["HA-SP-BEACON", "HA-SP-BEACON-XL", "Stone"],
  ["HA-SP-BUOY", "HA-SP-BUOY-MAX", "Graphite"],
  ["HA-HP-FELL", "HA-HP-FELL-AIR", "Sand"],
  ["HA-EB-SQUALL", "HA-EB-SQUALL-FREE", "Volt"],
];
const PLANTED_NEIGHBOURS = 4;

/** A photograph of one colour, where the store has one; every other variant shows its product's. */
const COLOUR_IMAGES: Readonly<Record<string, string>> = {
  "HA-SP-BUOY/Lagoon Blue": "buoy-lagoon",
  "HA-SP-BUOY-MAX/Coral": "buoy-coral",
  "HA-HP-DRIFT/Chalk White": "drift-front",
  "HA-AC-CASE/Grey": "carry-case",
  "HA-HP-BREAKWATER/Midnight Blue": "breakwater-midnight",
  "HA-HP-DRIFT-PRO/Forest": "drift-pro-forest",
  "HA-HP-FELL-AIR/Coral": "fell-air-coral",
};

export const imagePath = (slug: string): string => `img/${slug}.jpg`;
export const variantIdOf = (productId: string, colour: string | null, size: string | null): string => [productId, ...[colour, size].filter((x): x is string => x !== null).map((x) => slugOf(x).toUpperCase())].join("-") + (colour === null && size === null ? "-STD" : "");

/** A sale price: the regular one less `pct` percent, to the dollar, less a cent. */
const reduced = (regular: number, pct: number): number => Math.max(1, Math.round((regular * (100 - pct)) / 100)) - 0.01;

/** How many ratings of each star a product has: more of them the more it sells, and more low ones where buyers fault it. */
function ratingsOf(rng: Rng, entry: CatalogItem): MarketProduct["ratingCounts"] {
  const total = entry.popularity * int(rng, 18, 40) + int(rng, 5, 30);
  const weights = entry.flaw ? [6, 8, 14, 32, 40] : [2, 3, 8, 30, 57];
  return allocate(total, weights.map((w) => w + int(rng, 0, 4))) as MarketProduct["ratingCounts"];
}

const averageOf = (counts: readonly number[]): number => {
  const n = counts.reduce((a, b) => a + b, 0);
  return n === 0 ? 0 : Math.round((counts.reduce((sum, c, i) => sum + c * (i + 1), 0) / n) * 10) / 10;
};

/** What a variant has on hand, drawn: most are in stock, some low, some out, some on back-order with a ship date. */
function stockOf(rng: Rng): Pick<MarketVariant, "stock" | "backOrderShipsOn"> {
  const r = rng();
  if (r < 0.68) return { stock: int(rng, 8, 40), backOrderShipsOn: null };
  if (r < 0.8) return { stock: int(rng, 1, MARKET_LOW_STOCK), backOrderShipsOn: null };
  if (r < 0.9) return { stock: 0, backOrderShipsOn: null };
  return { stock: 0, backOrderShipsOn: businessDayOnOrAfter(addDays(MARKET_TODAY, int(rng, 4, 18))) };
}

export interface MarketCatalogRows {
  products: MarketProduct[];
  variants: MarketVariant[];
  faults: MarketFault[];
}

/**
 * The catalogue at one seed: the same products, with the seed's sales, clearance, stock and ratings, and the
 * declared faults given their variants. What a journey needs is planted after the draws, so it is there at every
 * seed: the colour neighbours, a last unit for each sold-out fault, a sale for each price that changes.
 */
export function marketCatalogRows(seed: number): MarketCatalogRows {
  const byId = new Map(MARKET_CATALOG.map((e) => [e.id, e]));
  const picks = marketFaultPicks(seed, (id) => byId.get(id)?.name ?? id);
  const faulted = new Set(picks.map((p) => p.productId));
  const endingSale = new Set(saleEndingProducts(picks));

  const sales = substream(seed, "market:sales");
  const clearance = new Set(shuffle(sales, MARKET_CATALOG.filter((e) => e.clearance)).slice(0, CLEARANCE_COUNT).map((e) => e.id));
  const saleable = MARKET_CATALOG.filter((e) => !clearance.has(e.id) && !faulted.has(e.id) && e.category !== "accessories" && e.price >= 39);
  const onSale = new Map<string, number>(shuffle(sales, saleable).slice(0, SALE_COUNT - endingSale.size).map((e) => [e.id, int(sales, 2, 5) * 5]));
  for (const id of endingSale) onSale.set(id, int(sales, 3, 5) * 5);
  const clearancePct = new Map([...clearance].map((id) => [id, int(sales, 6, 8) * 5]));

  const ratings = substream(seed, "market:ratings");
  const products: MarketProduct[] = MARKET_CATALOG.map((e) => {
    const pct = clearancePct.get(e.id) ?? onSale.get(e.id);
    const ratingCounts = ratingsOf(ratings, e);
    return {
      id: e.id,
      slug: slugOf(e.name),
      name: e.name,
      category: e.category,
      kind: e.kind,
      family: e.family,
      price: pct === undefined ? e.price : reduced(e.price, pct),
      compareAtPrice: pct === undefined ? null : e.price,
      summary: e.summary,
      description: e.description,
      specs: { ...e.specs, codecs: [...e.specs.codecs] },
      details: detailsOf(e),
      image: imagePath(e.image),
      badges: [...e.badges, ...(clearance.has(e.id) ? ["Clearance"] : pct !== undefined ? ["Sale"] : [])],
      tags: [...e.tags],
      warrantyMonths: e.warrantyMonths,
      finalSale: clearance.has(e.id),
      hygiene: e.hygiene,
      oversized: e.oversized,
      limitPerCustomer: e.limitPerCustomer,
      fits: [...e.fits],
      includes: e.includes.map((i) => ({ ...i })),
      rating: averageOf(ratingCounts),
      reviewCount: ratingCounts.reduce((a, b) => a + b, 0),
      ratingCounts,
      releasedOn: e.releasedOn,
    };
  });

  const stock = substream(seed, "market:stock");
  const variants: MarketVariant[] = [];
  for (const [i, e] of MARKET_CATALOG.entries()) {
    const product = products[i] as MarketProduct;
    const mine: MarketVariant[] = [];
    for (const colour of e.colours.length > 0 ? e.colours : [null]) {
      for (const size of e.sizes.length > 0 ? e.sizes : [null]) {
        const image = imagePath(COLOUR_IMAGES[`${e.id}/${colour}`] ?? e.image);
        mine.push({ id: variantIdOf(e.id, colour, size?.label ?? null), productId: e.id, colour, size: size?.label ?? null, price: Math.round((product.price + (size?.extra ?? 0)) * 100) / 100, ...stockOf(stock), image });
      }
    }
    // Every product can be bought in some variant: a product nobody can order is not on the shelf.
    if (mine.every((v) => v.stock === 0 && v.backOrderShipsOn === null)) (mine[0] as MarketVariant).stock = int(stock, 8, 40);
    variants.push(...mine);
  }

  const variantsOf = (productId: string) => variants.filter((v) => v.productId === productId);
  const inStock = (v: MarketVariant, rng: Rng) => Object.assign(v, { stock: Math.max(v.stock, int(rng, 8, 30)), backOrderShipsOn: null });
  const plant = substream(seed, "market:plant");
  // A pair a fault owns half of is left out: a fault's product is kept exactly as the fault needs it.
  const free = MARKET_COLOUR_NEIGHBOURS.filter(([cheaper, dearer]) => !faulted.has(cheaper) && !faulted.has(dearer));
  for (const [cheaper, dearer, colour] of shuffle(plant, free).slice(0, PLANTED_NEIGHBOURS)) {
    for (const v of variantsOf(cheaper)) if (v.colour === colour) Object.assign(v, { stock: 0, backOrderShipsOn: null });
    for (const v of variantsOf(dearer)) if (v.colour === colour) inStock(v, plant);
    // The cheaper model is still on the shelf in another colour, or the choice would be no choice.
    const rest = variantsOf(cheaper).filter((v) => v.colour !== colour);
    if (rest.length > 0 && rest.every((v) => v.stock === 0)) inStock(rest[0] as MarketVariant, plant);
  }

  const faults = picks.map((p) => faultOf(p, variantsOf(p.productId), byId.get(p.productId) as CatalogItem, plant));
  return { products, variants, faults };
}

/** A fault with its variant, and the stock it needs: one unit of the colour that sells out, plenty of everything else. */
function faultOf(p: MarketFaultPick, mine: MarketVariant[], entry: CatalogItem, rng: Rng): MarketFault {
  const target = mine[Math.floor(p.draw * mine.length)] as MarketVariant;
  for (const v of mine) Object.assign(v, { stock: Math.max(v.stock, int(rng, 8, 30)), backOrderShipsOn: null });
  if (p.kind === "sold-out-on-commit") target.stock = 1;
  return {
    key: `${p.at}:${target.id}:${p.kind}`,
    kind: p.kind,
    at: p.at,
    variantId: target.id,
    productId: p.productId,
    newPrice: p.kind === "price-changes-on-commit" ? entry.price : null,
    note: p.note,
  };
}
