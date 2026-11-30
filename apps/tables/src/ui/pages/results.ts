import { TablesTypes as T, type tablesRules as rules } from "@benchme/scenarios";
import { appliedFilters, button, emptyState, esc, filterRail, href, notice, pager, plural, query, sortBar, type FilterGroup, type Html, type PageCtx, type PageSlice } from "@benchme/site-ui";
import { PhotoPicker, type PhotoBook } from "../photos.js";
import { lookingQuery, restaurantCard, tableSearch, type Looking, type Place } from "../parts.js";
import { AREA, CUISINE, DIETARY, FEATURE, day } from "../words.js";

/** A search as the results page reads it from the address: the rules' own query, and the two filters the page adds. */
export interface ResultsQuery extends Looking {
  q?: string | undefined;
  city?: string | undefined;
  neighbourhood?: string | undefined;
  cuisine?: T.Cuisine | undefined;
  maxPriceBand?: number | undefined;
  dietary: T.Dietary[];
  features: T.Feature[];
  /** Seating the restaurant must have (a terrace, a counter): every one of them. */
  areas: T.AreaKind[];
  minRating?: number | undefined;
  availableOnly: boolean;
  sort: rules.RestaurantSort;
}

export interface ResultsData {
  search: ResultsQuery;
  places: Place[];
  slice: PageSlice<rules.RestaurantCard>;
  /** What the search found before the rail's filters narrowed it: what the rail's counts are of. */
  base: readonly rules.RestaurantCard[];
  rowsById: ReadonlyMap<string, T.Restaurant>;
  photos: PhotoBook;
  problem?: string | undefined;
  title?: string | undefined;
}

const SORTS = [
  { value: "rating", label: "Best rated" },
  { value: "price-low", label: "Price, low to high" },
  { value: "price-high", label: "Price, high to low" },
  { value: "name", label: "Name, A to Z" },
];

/** The search as the address carries it, with `change` laid over it: a link to the same search but for one thing. */
export function resultsQuery(s: ResultsQuery, change: Record<string, string | number | boolean | readonly string[] | undefined> = {}): string {
  return query({
    q: s.q, city: s.city, neighbourhood: s.neighbourhood, cuisine: s.cuisine, maxPriceBand: s.maxPriceBand, dietary: s.dietary, features: s.features, areas: s.areas, minRating: s.minRating,
    ...lookingQuery(s), availableOnly: s.availableOnly ? "true" : undefined, sort: s.sort === "rating" ? undefined : s.sort, ...change,
  });
}

const titleOf = (s: ResultsQuery): string => {
  const what = s.cuisine ? `${CUISINE[s.cuisine]} restaurants` : "Restaurants";
  if (s.neighbourhood && s.city) return `${what} in ${s.neighbourhood}, ${s.city}`;
  if (s.city) return `${what} in ${s.city}`;
  return s.cuisine ? `${what} in six cities` : "All restaurants";
};

function rail(ctx: PageCtx, d: ResultsData): Html {
  const s = d.search;
  const count = (test: (c: rules.RestaurantCard) => boolean) => d.base.filter(test).length;
  const hoods = d.places.find((p) => p.city === s.city)?.neighbourhoods ?? [];
  const groups: FilterGroup[] = [
    ...(s.date && s.time ? [{ kind: "toggles" as const, legend: "Your table", options: [{ name: "availableOnly", label: `Only with a table for ${s.partySize}`, checked: s.availableOnly, detail: `near ${s.time} on ${day(s.date)}` }] }] : []),
    // Under-12s are not seated everywhere, or late: the times shown are the ones the party with them can have.
    ...(s.date && s.partySize > 1 ? [{ kind: "radios" as const, legend: "Under-12s in the party", name: "children", options: [0, 1, 2, 3].filter((n) => n < s.partySize).map((n) => ({ value: n ? String(n) : "", label: n === 0 ? "None" : n === 1 ? "One child" : `${n} children`, checked: s.children === n })) }] : []),
    ...(hoods.length > 1 ? [{ kind: "radios" as const, legend: "Neighbourhood", name: "neighbourhood", options: [{ value: "", label: `All of ${s.city}`, checked: !s.neighbourhood }, ...hoods.map((n) => ({ value: n, label: n, checked: s.neighbourhood === n }))] }] : []),
    { kind: "radios", legend: "Cuisine", name: "cuisine", options: [{ value: "", label: "Any cuisine", checked: !s.cuisine }, ...T.CUISINES.filter((c) => count((x) => x.cuisine === c) > 0 || s.cuisine === c).map((c) => ({ value: c, label: `${CUISINE[c]} (${count((x) => x.cuisine === c)})`, checked: s.cuisine === c }))] },
    { kind: "radios", legend: "Price", name: "maxPriceBand", options: [{ value: "", label: "Any price", checked: s.maxPriceBand === undefined }, { value: "1", label: "$ · under $30 a head", checked: s.maxPriceBand === 1 }, { value: "2", label: "Up to $$", checked: s.maxPriceBand === 2 }, { value: "3", label: "Up to $$$", checked: s.maxPriceBand === 3 }] },
    { kind: "checks", legend: "The kitchen provides", name: "dietary", options: T.DIETARY.map((x) => ({ value: x, label: DIETARY[x], checked: s.dietary.includes(x), count: count((c) => c.dietary.includes(x)) })) },
    { kind: "checks", legend: "Seating", name: "areas", options: (["terrace", "bar", "counter", "private-room"] as const).map((a) => ({ value: a, label: AREA[a].label, checked: s.areas.includes(a), count: count((c) => d.rowsById.get(c.id)?.areas.some((x) => x.kind === a) ?? false) })) },
    { kind: "checks", legend: "Features", name: "features", options: T.FEATURES.filter((f) => f !== "terrace" && f !== "private-room").map((f) => ({ value: f, label: FEATURE[f].label, checked: s.features.includes(f), count: count((c) => c.features.includes(f)) })) },
    { kind: "radios", legend: "Rating", name: "minRating", options: [{ value: "", label: "Any rating", checked: s.minRating === undefined }, { value: "4.5", label: "4.5 and up", checked: s.minRating === 4.5 }, { value: "4", label: "4.0 and up", checked: s.minRating === 4 }] },
  ];
  const hidden: Record<string, string> = {};
  for (const [k, v] of Object.entries({ q: s.q, city: s.city, ...lookingQuery(s), sort: s.sort === "rating" ? undefined : s.sort })) if (v !== undefined && v !== "") hidden[k] = String(v);
  // The rail asks the children itself where it shows the times.
  if (s.date && s.partySize > 1) delete hidden.children;
  const applied = [s.cuisine, s.maxPriceBand, s.minRating, s.neighbourhood, s.availableOnly || undefined].filter((v) => v !== undefined).length + s.dietary.length + s.features.length + s.areas.length;
  return filterRail({ action: href(ctx.prefix, "/restaurants"), groups, hidden, clearHref: href(ctx.prefix, `/restaurants${query({ q: s.q, city: s.city, ...lookingQuery(s) })}`), applied, title: "Narrow it down" });
}

function chipsApplied(ctx: PageCtx, s: ResultsQuery): Html {
  const without = (change: Record<string, string | number | boolean | readonly string[] | undefined>) => href(ctx.prefix, `/restaurants${resultsQuery(s, change)}`);
  return appliedFilters([
    ...(s.q ? [{ label: `“${s.q}”`, removeHref: without({ q: undefined }) }] : []),
    ...(s.neighbourhood ? [{ label: s.neighbourhood, removeHref: without({ neighbourhood: undefined }) }] : []),
    ...(s.cuisine ? [{ label: CUISINE[s.cuisine], removeHref: without({ cuisine: undefined }) }] : []),
    ...(s.maxPriceBand ? [{ label: `Up to ${"$".repeat(s.maxPriceBand)}`, removeHref: without({ maxPriceBand: undefined }) }] : []),
    ...(s.availableOnly ? [{ label: "With a table free", removeHref: without({ availableOnly: undefined }) }] : []),
    ...s.dietary.map((x) => ({ label: DIETARY[x], removeHref: without({ dietary: s.dietary.filter((y) => y !== x) }) })),
    ...s.areas.map((x) => ({ label: AREA[x].label, removeHref: without({ areas: s.areas.filter((y) => y !== x) }) })),
    ...s.features.map((x) => ({ label: FEATURE[x].label, removeHref: without({ features: s.features.filter((y) => y !== x) }) })),
    ...(s.minRating ? [{ label: `Rated ${s.minRating}+`, removeHref: without({ minRating: undefined }) }] : []),
  ]);
}

/** Why nothing was found, in words, and what would find something. */
function nothing(ctx: PageCtx, s: ResultsQuery): Html {
  const filters = [s.cuisine ? CUISINE[s.cuisine] : "", s.maxPriceBand ? `up to ${"$".repeat(s.maxPriceBand)}` : "", ...s.dietary.map((x) => DIETARY[x].toLowerCase()), ...s.areas.map((a) => AREA[a].label.toLowerCase()), ...s.features.map((f) => FEATURE[f].label.toLowerCase()), s.minRating ? `rated ${s.minRating} or more` : ""].filter(Boolean);
  const where = s.neighbourhood ? `${s.neighbourhood}, ${s.city}` : (s.city ?? "any of the six cities");
  const when = s.availableOnly && s.date ? ` with a table for ${s.partySize} near ${s.time} on ${day(s.date)}` : "";
  const text = `No restaurant in ${where}${s.q ? ` matches “${s.q}”` : ""}${filters.length ? `${s.q ? " and is" : " is"} ${filters.join(", ")}` : ""}${when}.`;
  const tries = [
    s.availableOnly ? button({ label: "Show every restaurant, free or not", href: href(ctx.prefix, `/restaurants${resultsQuery(s, { availableOnly: undefined })}`), variant: "secondary" }) : "",
    s.neighbourhood ? button({ label: `Look in all of ${s.city}`, href: href(ctx.prefix, `/restaurants${resultsQuery(s, { neighbourhood: undefined })}`), variant: "secondary" }) : "",
    button({ label: "Clear the filters", href: href(ctx.prefix, `/restaurants${query({ city: s.city, ...lookingQuery(s) })}`), variant: "primary" }),
  ].join("");
  return emptyState({ icon: "search", title: "Nothing fits all of that", text: `${text} Try a nearby time, drop a filter, or look across the city.`, action: `<div class="tt-empty-actions">${tries}</div>` });
}

export function resultsPage(ctx: PageCtx, d: ResultsData): Html {
  const s = d.search;
  const picker = new PhotoPicker();
  const head = `<div class="tt-searchband"><div class="container">${tableSearch(ctx, d.places, { where: s.neighbourhood ? `${s.city}/${s.neighbourhood}` : s.city, date: s.date, time: s.time, partySize: s.partySize }, { compact: true, submit: "Search" })}</div></div>
<header class="container listing__head tt-listing-head"><p class="eyebrow">${esc(s.date ? `${day(s.date)} · ${s.time ?? ""} · ${plural(s.partySize, "guest")}` : "Any day")}</p><h1 class="listing__title">${esc(d.title ?? titleOf(s))}</h1><p class="listing__intro">${esc(s.date ? `The times under each restaurant are the tables free for ${s.partySize} within an hour of ${s.time}. Pick one to see the table and what it takes to book.` : "Add a date, a time and your party above to see the tables each restaurant has free.")}</p></header>`;
  const list = d.slice.total === 0
    ? nothing(ctx, s)
    : `<div class="tt-results">${d.slice.items.map((c) => restaurantCard(ctx, c, { photo: picker.take(d.photos.candidates(c.id, c.cuisine)), looking: s, level: 2 })).join("")}</div>${pager({ page: d.slice.page, pages: d.slice.pages, hrefFor: (n) => href(ctx.prefix, `/restaurants${resultsQuery(s, { page: n > 1 ? n : undefined })}`), label: "Pages of restaurants" })}`;
  const count = d.slice.total === 0 ? "No restaurants" : d.slice.pages > 1 ? `${d.slice.from}–${d.slice.to} of ${plural(d.slice.total, "restaurant")}` : plural(d.slice.total, "restaurant");
  const hidden: Record<string, string | readonly string[]> = {};
  for (const [k, v] of Object.entries({ q: s.q, city: s.city, neighbourhood: s.neighbourhood, cuisine: s.cuisine, maxPriceBand: s.maxPriceBand, dietary: s.dietary, features: s.features, areas: s.areas, minRating: s.minRating, ...lookingQuery(s), availableOnly: s.availableOnly ? "true" : undefined })) {
    if (v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0)) hidden[k] = Array.isArray(v) ? v : String(v);
  }
  const problem = d.problem ? notice({ tone: "warn", title: "We changed your search", body: `<p>${esc(d.problem)}</p>` }) : "";
  return `${head}<div class="container listing tt-listing">${rail(ctx, d)}<div class="listing__main" data-live-region="results">${problem}${sortBar({ action: href(ctx.prefix, "/restaurants"), count, name: "sort", options: SORTS, value: s.sort, hidden })}${chipsApplied(ctx, s)}${list}</div></div>`;
}
