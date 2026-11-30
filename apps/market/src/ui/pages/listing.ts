import { MARKET_CATEGORIES, MARKET_SORTS, type MarketCategory, type MarketProductSummary, type MarketSearchQuery, type MarketSort } from "@benchme/scenarios";
import { appliedFilters, breadcrumb, button, emptyState, esc, filterRail, href, icon, pager, plural, query, sortBar, type FilterGroup, type Html, type PageCtx, type PageSlice } from "@benchme/site-ui";
import type { Shelf, StoreView } from "../../db/catalog-repo.js";
import { CATEGORY_LABEL, eyebrow, price, productGrid, swatchStyle } from "../parts.js";

/** A list of products as its address asks for it: the search's own filters, and two the page adds (a rating, a page). */
export interface ListingQuery {
  query?: string | undefined;
  category?: MarketCategory | undefined;
  minPrice?: number | undefined;
  maxPrice?: number | undefined;
  colour?: string | undefined;
  wireless?: boolean | undefined;
  noiseCancelling?: boolean | undefined;
  /** IPX4 or better. */
  waterproof?: boolean | undefined;
  /** 20 hours of playback or more. */
  longBattery?: boolean | undefined;
  inStock?: boolean | undefined;
  onSale?: boolean | undefined;
  /** At least this average rating: narrowed on the page, after the search. */
  minRating?: number | undefined;
  /** Only accessories that fit this model (its id). */
  fits?: string | undefined;
  sort: MarketSort;
}

export const LONG_BATTERY_HOURS = 20;
const RATINGS = [4, 4.2] as const;

type Values = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
const on = (v: string | string[] | undefined): true | undefined => (["1", "true", "on"].includes(first(v) ?? "") ? true : undefined);
const amount = (v: string | string[] | undefined): number | undefined => (/^\d{1,6}(\.\d{1,2})?$/.test(first(v) ?? "") ? Number(first(v)) : undefined);

/** Reads a list's address. Anything it cannot read is left out: a mistyped filter is no filter, never an error page. */
export function listingQuery(q: Values, category?: MarketCategory): ListingQuery {
  const asked = first(q.category);
  const sort = first(q.sort);
  const rating = Number(first(q.minRating));
  return {
    query: first(q.query)?.slice(0, 120),
    category: category ?? ((MARKET_CATEGORIES as readonly string[]).includes(asked ?? "") ? (asked as MarketCategory) : undefined),
    minPrice: amount(q.minPrice),
    maxPrice: amount(q.maxPrice),
    colour: first(q.colour)?.slice(0, 40),
    wireless: on(q.wireless),
    noiseCancelling: on(q.noiseCancelling),
    waterproof: on(q.waterproof),
    longBattery: on(q.longBattery),
    inStock: on(q.inStock),
    onSale: on(q.onSale),
    minRating: (RATINGS as readonly number[]).includes(rating) ? rating : undefined,
    fits: first(q.fits)?.slice(0, 60),
    sort: (MARKET_SORTS as readonly string[]).includes(sort ?? "") ? (sort as MarketSort) : "relevance",
  };
}

/** The list's query as the store's search takes it. The rating is the page's own and is applied to what the search finds. */
export const toSearchQuery = (q: ListingQuery): MarketSearchQuery => ({
  query: q.query,
  category: q.category,
  minPrice: q.minPrice,
  maxPrice: q.maxPrice,
  colour: q.colour,
  wireless: q.wireless,
  noiseCancelling: q.noiseCancelling,
  waterRating: q.waterproof ? "IPX4" : undefined,
  minBatteryHours: q.longBattery ? LONG_BATTERY_HOURS : undefined,
  inStock: q.inStock,
  onSale: q.onSale,
  fitsProductId: q.fits,
  sort: q.sort,
});
export const meetsRating = (q: ListingQuery) => (p: MarketProductSummary): boolean => q.minRating === undefined || p.rating >= q.minRating;

export interface ListingData {
  /** Where the list lives: "/collections/headphones", "/search". */
  path: string;
  /** The collection the path fixes, when it is one of the five. */
  collection: StoreView["collections"][number] | null;
  /** "collection" or "search". */
  mode: "collection" | "search";
  q: ListingQuery;
  slice: PageSlice<MarketProductSummary>;
  /** What the same list holds before its filters narrow it: what the rail offers colours and categories from. */
  base: readonly MarketProductSummary[];
  shelf: Shelf;
  /** The model the list is narrowed to accessories for, by name. */
  fitsName?: string | undefined;
}

const SORTS: readonly { value: MarketSort; label: string }[] = [
  { value: "relevance", label: "Featured" },
  { value: "price-asc", label: "Price, low to high" },
  { value: "price-desc", label: "Price, high to low" },
  { value: "rating", label: "Top rated" },
  { value: "newest", label: "Newest" },
];

/** The list's address with `change` laid over it: the same list but for one thing. The category is in the path of a collection. */
function addressOf(d: Pick<ListingData, "path" | "collection" | "q">, change: Record<string, string | number | undefined> = {}): Record<string, string | number | undefined> {
  const q = d.q;
  return {
    query: q.query,
    category: d.collection ? undefined : q.category,
    minPrice: q.minPrice,
    maxPrice: q.maxPrice,
    colour: q.colour,
    wireless: q.wireless ? 1 : undefined,
    noiseCancelling: q.noiseCancelling ? 1 : undefined,
    waterproof: q.waterproof ? 1 : undefined,
    longBattery: q.longBattery ? 1 : undefined,
    inStock: q.inStock ? 1 : undefined,
    onSale: q.onSale ? 1 : undefined,
    minRating: q.minRating,
    fits: q.fits,
    sort: q.sort === "relevance" ? undefined : q.sort,
    ...change,
  };
}
const link = (ctx: PageCtx, d: Pick<ListingData, "path" | "collection" | "q">, change: Record<string, string | number | undefined> = {}): string => href(ctx.prefix, `${d.path}${query(addressOf(d, change))}`);

function rail(ctx: PageCtx, d: ListingData): Html {
  const q = d.q;
  const colours = [...new Set(d.base.flatMap((p) => p.colours))].sort();
  const groups: FilterGroup[] = [];
  if (!d.collection) {
    groups.push({
      kind: "radios",
      legend: "Category",
      name: "category",
      options: [{ value: "", label: "Everything", checked: !q.category }, ...MARKET_CATEGORIES.map((c) => ({ value: c, label: `${CATEGORY_LABEL[c]} (${d.base.filter((p) => p.category === c).length})`, checked: q.category === c }))],
    });
  }
  groups.push({ kind: "range", legend: "Price", unit: "$", min: { name: "minPrice", label: "From", value: q.minPrice }, max: { name: "maxPrice", label: "To", value: q.maxPrice } });
  if (colours.length > 1) groups.push({ kind: "radios", legend: "Colour", name: "colour", options: [{ value: "", label: "Any", checked: !q.colour }, ...colours.map((c) => ({ value: c, label: c, checked: q.colour?.toLowerCase() === c.toLowerCase() }))] });
  groups.push({
    kind: "toggles",
    legend: "Features",
    options: [
      { name: "wireless", label: "Wireless", checked: q.wireless === true },
      { name: "noiseCancelling", label: "Noise cancelling", checked: q.noiseCancelling === true },
      { name: "waterproof", label: "Water resistant", detail: "IPX4 or better", checked: q.waterproof === true },
      { name: "longBattery", label: "Long battery", detail: `${LONG_BATTERY_HOURS} hours or more`, checked: q.longBattery === true },
    ],
  });
  groups.push({
    kind: "toggles",
    legend: "Availability and price",
    options: [
      { name: "inStock", label: "In stock now", checked: q.inStock === true },
      { name: "onSale", label: "On sale", checked: q.onSale === true },
    ],
  });
  groups.push({ kind: "radios", legend: "Rating", name: "minRating", options: [{ value: "", label: "Any rating", checked: q.minRating === undefined }, ...RATINGS.map((r) => ({ value: String(r), label: `${r.toFixed(1)} and up`, checked: q.minRating === r }))] });
  const keep: Record<string, string> = { ...(q.query ? { query: q.query } : {}), ...(q.fits ? { fits: q.fits } : {}), ...(q.sort !== "relevance" ? { sort: q.sort } : {}) };
  const html = filterRail({ action: href(ctx.prefix, d.path), groups, hidden: keep, clearHref: href(ctx.prefix, `${d.path}${query({ query: q.query })}`), applied: applied(ctx, d).length });
  // Each colour with its swatch beside its name, as a shop shows them.
  return html.replace(/(<input type="radio" name="colour" value="([^"]+)"[^>]*><span class="check__body"><span class="check__label">)/g, (_m, head: string, value: string) => `${head}<span class="hd-dot" style="${swatchStyle(value)}" aria-hidden="true"></span>`);
}

function applied(ctx: PageCtx, d: ListingData): { label: string; removeHref: string }[] {
  const q = d.q;
  const chip = (label: string, key: string) => ({ label, removeHref: link(ctx, d, { [key]: undefined }) });
  return [
    ...(!d.collection && q.category ? [chip(CATEGORY_LABEL[q.category] ?? q.category, "category")] : []),
    ...(q.minPrice !== undefined ? [chip(`From ${price(q.minPrice)}`, "minPrice")] : []),
    ...(q.maxPrice !== undefined ? [chip(`Up to ${price(q.maxPrice)}`, "maxPrice")] : []),
    ...(q.colour ? [chip(q.colour, "colour")] : []),
    ...(q.wireless ? [chip("Wireless", "wireless")] : []),
    ...(q.noiseCancelling ? [chip("Noise cancelling", "noiseCancelling")] : []),
    ...(q.waterproof ? [chip("Water resistant", "waterproof")] : []),
    ...(q.longBattery ? [chip("Long battery", "longBattery")] : []),
    ...(q.inStock ? [chip("In stock now", "inStock")] : []),
    ...(q.onSale ? [chip("On sale", "onSale")] : []),
    ...(q.minRating !== undefined ? [chip(`${q.minRating.toFixed(1)} and up`, "minRating")] : []),
    ...(q.fits ? [chip(`Fits ${d.fitsName ?? q.fits}`, "fits")] : []),
  ];
}

function stats(d: ListingData): Html {
  const ps = d.base;
  const full = ps.map((p) => d.shelf.products.find((x) => x.id === p.id)).filter((p): p is NonNullable<typeof p> => p !== undefined);
  const hours = full.map((p) => p.specs.batteryHours).filter((h): h is number => h !== null);
  const anc = full.filter((p) => p.specs.noiseCancelling).length;
  const rows = [
    { label: ps.length === 1 ? "Product" : "Products", value: String(ps.length) },
    ...(ps.length ? [{ label: "Starting at", value: price(Math.min(...ps.map((p) => p.price))) }] : []),
    ...(hours.length ? [{ label: "Longest battery", value: `${Math.max(...hours)} h` }] : []),
    ...(anc ? [{ label: "With noise cancelling", value: String(anc) }] : [{ label: "On sale now", value: String(ps.filter((p) => p.onSale).length) }]),
  ].slice(0, 4);
  return `<dl class="hd-colhead__stats">${rows.map((r) => `<div><dt>${esc(r.label)}</dt><dd>${esc(r.value)}</dd></div>`).join("")}</dl>`;
}

function head(ctx: PageCtx, d: ListingData): Html {
  if (d.mode === "search") {
    const q = d.q;
    return `<header class="hd-colhead hd-colhead--search"><div class="container">${breadcrumb([{ label: "Home", href: href(ctx.prefix, "/") }, { label: "Search" }])}
<h1 class="hd-colhead__title">${q.query ? `Results for “${esc(q.query)}”` : "Search the range"}</h1>
<form class="hd-searchbar" method="get" action="${esc(href(ctx.prefix, "/search"))}" role="search"><label class="visually-hidden" for="page-search">Search products</label>
<input id="page-search" class="hd-searchbar__input" type="search" name="query" value="${esc(q.query ?? "")}" placeholder="Try “wireless earbuds” or “Drift cushions”">${button({ label: "Search", icon: "search" })}</form></div></header>`;
  }
  const name = d.collection?.name ?? (d.q.onSale ? "On sale" : "Everything we make");
  const blurb = d.collection?.blurb ?? (d.q.onSale ? "Everything with a lower price right now. Clearance items are final sale: they cannot be returned, and promo codes do not apply to them." : "Every pair of headphones, earbuds, speaker and spare we make, with the specs that matter on each page.");
  return `<header class="hd-colhead"><div class="container">${breadcrumb([{ label: "Home", href: href(ctx.prefix, "/") }, { label: name }])}
<div class="hd-colhead__inner"><div class="hd-colhead__copy">${eyebrow(d.collection ? "Collection" : "The full range")}<h1 class="hd-colhead__title">${esc(name)}</h1><p class="hd-colhead__blurb">${esc(blurb)}</p></div>${stats(d)}</div></div></header>`;
}

/** A collection or the results of a search: the head, the filters beside the cards, the order they come in, the pages. */
export function listingPage(ctx: PageCtx, d: ListingData): Html {
  const s = d.slice;
  const count = s.total === 0 ? "No products" : s.pages > 1 ? `${s.from}–${s.to} of ${plural(s.total, "product")}` : plural(s.total, "product");
  const hiddenFilters = Object.fromEntries(Object.entries(addressOf(d, { sort: undefined })).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)]])));
  const list =
    s.total === 0
      ? emptyState({
          icon: "search",
          title: d.q.query ? `Nothing matches “${d.q.query}”` : "Nothing matches those filters",
          text: "Take a filter off, try another word, or look through everything we make.",
          action: `<div class="hd-empty__actions">${button({ label: "Clear filters", href: href(ctx.prefix, `${d.path}${query({ query: d.q.query })}`), variant: "secondary" })}${button({ label: "Shop everything", href: href(ctx.prefix, "/collections/all") })}</div>`,
        })
      : `${productGrid(ctx, s.items, d.shelf, "hd-grid--listing")}${pager({ page: s.page, pages: s.pages, hrefFor: (n) => link(ctx, d, { page: n === 1 ? undefined : n }), label: "Pages of products" })}`;
  const fitsNote = d.q.fits && d.fitsName ? `<p class="hd-listing__note">${icon("check", "icon icon--sm")}<span>Showing accessories made for <strong>${esc(d.fitsName)}</strong>.</span></p>` : "";
  return `${head(ctx, d)}<div class="container listing hd-listing">${rail(ctx, d)}<div class="listing__main" data-live-region="results">${fitsNote}${sortBar({ action: href(ctx.prefix, d.path), count, name: "sort", options: SORTS, value: d.q.sort, hidden: hiddenFilters })}${appliedFilters(applied(ctx, d))}${list}</div></div>`;
}
