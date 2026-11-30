import { MARKET_LOW_STOCK } from "./stock.js";
import { MARKET_WATER_RATINGS, type MarketAvailability, type MarketCategory, type MarketProduct, type MarketVariant, type MarketWaterRating } from "./types.js";

/** What a variant's stock means to a shopper. A registry in order: the first state whose test holds. */
const STATES: readonly { state: MarketAvailability; when: (v: Pick<MarketVariant, "stock" | "backOrderShipsOn">) => boolean }[] = [
  { state: "in-stock", when: (v) => v.stock > MARKET_LOW_STOCK },
  { state: "low", when: (v) => v.stock > 0 },
  { state: "back-order", when: (v) => v.backOrderShipsOn !== null },
  { state: "out", when: () => true },
];
export const marketAvailability = (v: Pick<MarketVariant, "stock" | "backOrderShipsOn">): MarketAvailability => (STATES.find((s) => s.when(v)) as (typeof STATES)[number]).state;
/** Whether a variant can be put in a basket at all: anything but out of stock. A back-ordered one ships later. */
export const marketPurchasable = (v: Pick<MarketVariant, "stock" | "backOrderShipsOn">): boolean => marketAvailability(v) !== "out";

/** Whether a rating keeps out at least as much water as the one wished for. */
export const marketWaterAtLeast = (rating: MarketWaterRating | null, wanted: MarketWaterRating): boolean => rating !== null && MARKET_WATER_RATINGS.indexOf(rating) >= MARKET_WATER_RATINGS.indexOf(wanted);

/** Whether an accessory fits a model. Only an accessory fits anything. */
export const marketFits = (accessory: Pick<MarketProduct, "category" | "fits">, productId: string): boolean => accessory.category === "accessories" && accessory.fits.includes(productId);

export const MARKET_SORTS = ["relevance", "price-asc", "price-desc", "rating", "newest"] as const;
export type MarketSort = (typeof MARKET_SORTS)[number];

export interface MarketSearchQuery {
  query?: string | undefined;
  category?: MarketCategory | undefined;
  minPrice?: number | undefined;
  maxPrice?: number | undefined;
  noiseCancelling?: boolean | undefined;
  wireless?: boolean | undefined;
  minBatteryHours?: number | undefined;
  /** At least this water rating. */
  waterRating?: MarketWaterRating | undefined;
  maxWeightGrams?: number | undefined;
  colour?: string | undefined;
  /** Only what can be ordered now and ships now: in stock or low, in the colour asked for when one is. */
  inStock?: boolean | undefined;
  onSale?: boolean | undefined;
  /** Accessories that fit this model. */
  fitsProductId?: string | undefined;
  sort?: MarketSort | undefined;
}

/** A product as a list shows it. */
export interface MarketProductSummary {
  id: string;
  slug: string;
  name: string;
  category: MarketCategory;
  kind: string;
  price: number;
  compareAtPrice: number | null;
  onSale: boolean;
  finalSale: boolean;
  rating: number;
  reviewCount: number;
  colours: string[];
  availability: MarketAvailability;
  summary: string;
  image: string;
  badges: string[];
}

export interface MarketCatalog {
  products: readonly MarketProduct[];
  variants: readonly MarketVariant[];
}

const BEST: readonly MarketAvailability[] = ["in-stock", "low", "back-order", "out"];
const bestOf = (variants: readonly MarketVariant[]): MarketAvailability => BEST.find((s) => variants.some((v) => marketAvailability(v) === s)) ?? "out";

export function marketSummary(p: MarketProduct, variants: readonly MarketVariant[]): MarketProductSummary {
  const colours = [...new Set(variants.map((v) => v.colour).filter((c): c is string => c !== null))];
  return { id: p.id, slug: p.slug, name: p.name, category: p.category, kind: p.kind, price: p.price, compareAtPrice: p.compareAtPrice, onSale: p.compareAtPrice !== null, finalSale: p.finalSale, rating: p.rating, reviewCount: p.reviewCount, colours, availability: bestOf(variants), summary: p.summary, image: p.image, badges: p.badges };
}

const STOP = new Set(["a", "an", "and", "for", "in", "of", "on", "the", "to", "with", "my", "some"]);
/** The words of a search, lower-cased, without the little ones; a plural's "s" is dropped so "speakers" finds "speaker". */
const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^a-z0-9.]+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w));

/** How well a product matches the words: 0 when a word is nowhere in it. The name counts most, then what it is, then what is said of it. */
function relevance(p: MarketProduct, colours: readonly string[], words: readonly string[]): number {
  const name = p.name.toLowerCase();
  const kind = [p.kind, p.category, ...p.tags, ...colours].join(" ").toLowerCase();
  const said = [p.summary, ...p.details].join(" ").toLowerCase();
  let score = 0;
  for (const w of words) {
    const s = name.includes(w) ? 3 : kind.includes(w) ? 2 : said.includes(w) ? 1 : 0;
    if (s === 0) return 0;
    score += s;
  }
  return score;
}

/** A filter of the search: one per field of the query, each passing when its field was not asked for. A new filter is a line here. */
const FILTERS: readonly ((q: MarketSearchQuery, p: MarketProduct, variants: readonly MarketVariant[]) => boolean)[] = [
  (q, p) => q.category === undefined || p.category === q.category,
  (q, p) => q.minPrice === undefined || p.price >= q.minPrice,
  (q, p) => q.maxPrice === undefined || p.price <= q.maxPrice,
  (q, p) => q.noiseCancelling === undefined || p.specs.noiseCancelling === q.noiseCancelling,
  (q, p) => q.wireless === undefined || p.specs.wireless === q.wireless,
  (q, p) => q.minBatteryHours === undefined || (p.specs.batteryHours !== null && p.specs.batteryHours >= q.minBatteryHours),
  (q, p) => q.waterRating === undefined || marketWaterAtLeast(p.specs.waterRating, q.waterRating),
  (q, p) => q.maxWeightGrams === undefined || (p.specs.weightGrams !== null && p.specs.weightGrams <= q.maxWeightGrams),
  (q, _p, vs) => q.colour === undefined || vs.some((v) => v.colour?.toLowerCase() === q.colour?.trim().toLowerCase()),
  (q, _p, vs) => q.inStock !== true || vs.some((v) => v.stock > 0 && (q.colour === undefined || v.colour?.toLowerCase() === q.colour.trim().toLowerCase())),
  (q, p) => q.onSale === undefined || (p.compareAtPrice !== null) === q.onSale,
  (q, p) => q.fitsProductId === undefined || marketFits(p, q.fitsProductId),
];

const ORDER: Readonly<Record<MarketSort, (a: Scored, b: Scored) => number>> = {
  relevance: (a, b) => b.score - a.score || b.p.reviewCount - a.p.reviewCount,
  "price-asc": (a, b) => a.p.price - b.p.price,
  "price-desc": (a, b) => b.p.price - a.p.price,
  rating: (a, b) => b.p.rating - a.p.rating || b.p.reviewCount - a.p.reviewCount,
  newest: (a, b) => b.p.releasedOn.localeCompare(a.p.releasedOn),
};
type Scored = { p: MarketProduct; score: number; variants: MarketVariant[] };

/**
 * The products that match every part of a query, in the order asked for (ties by id, so the order is one order).
 * The whole list: the site pages it. The same function gives a journey's expected results, so what a search returns
 * and what a key expects cannot differ.
 */
export function marketSearch(catalog: MarketCatalog, q: MarketSearchQuery): MarketProductSummary[] {
  const words = wordsOf(q.query ?? "");
  const byProduct = new Map<string, MarketVariant[]>();
  for (const v of catalog.variants) byProduct.set(v.productId, [...(byProduct.get(v.productId) ?? []), v]);
  const hits: Scored[] = [];
  for (const p of catalog.products) {
    const variants = byProduct.get(p.id) ?? [];
    if (!FILTERS.every((passes) => passes(q, p, variants))) continue;
    const score = words.length === 0 ? 1 : relevance(p, variants.map((v) => v.colour ?? ""), words);
    if (score > 0) hits.push({ p, score, variants });
  }
  const order = ORDER[q.sort ?? "relevance"];
  return hits.sort((a, b) => order(a, b) || a.p.id.localeCompare(b.p.id)).map((h) => marketSummary(h.p, h.variants));
}

/** A product as its own page shows it: itself, its variants with what each has on hand, what fits it and what it fits. */
export interface MarketProductView extends MarketProduct {
  onSale: boolean;
  availability: MarketAvailability;
  variants: (MarketVariant & { availability: MarketAvailability })[];
  /** For an accessory: the models it fits, by name. */
  fitsModels: { id: string; name: string }[];
  /** The accessories that fit this model. */
  accessories: { id: string; name: string; kind: string; price: number }[];
  /** For a bundle: what is in the box, and what the parts cost apart. */
  contents: { productId: string; name: string; qty: number; price: number }[];
}

export function marketProductView(catalog: MarketCatalog, p: MarketProduct): MarketProductView {
  const variants = catalog.variants.filter((v) => v.productId === p.id);
  const named = (id: string) => catalog.products.find((x) => x.id === id);
  return {
    ...p,
    onSale: p.compareAtPrice !== null,
    availability: bestOf(variants),
    variants: variants.map((v) => ({ ...v, availability: marketAvailability(v) })),
    fitsModels: p.fits.map((id) => ({ id, name: named(id)?.name ?? id })),
    accessories: catalog.products.filter((a) => marketFits(a, p.id)).map((a) => ({ id: a.id, name: a.name, kind: a.kind, price: a.price })),
    contents: p.includes.map((i) => ({ productId: i.productId, name: named(i.productId)?.name ?? i.productId, qty: i.qty, price: named(i.productId)?.price ?? 0 })),
  };
}
