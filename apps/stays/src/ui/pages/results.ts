import { STAYS_AMENITIES, STAYS_KINDS, cityProfile, daysBetween, scoreWord, type StaysEvent, type StaysOffer } from "@benchme/scenarios";
import { appliedFilters, button, dateRange, emptyState, esc, filterRail, href, money, notice, pager, plural, query, resultCard, score, sortBar, stars, type FilterGroup, type Html, type PageCtx, type PageSlice } from "@benchme/site-ui";
import type { SearchInput } from "../../api/inputs.js";
import { leadPhoto, type Place } from "../../photos.js";
import type { CityView } from "../../service/stays.js";
import { AMENITY, KIND_LABEL, lookingLine, lookingQuery, picture, stayHref, staySearchBar } from "../parts.js";

export interface ResultsData {
  search: SearchInput;
  cities: CityView[];
  /** One page of the offers, and where it is in the whole list. */
  slice: PageSlice<StaysOffer>;
  /** Every offer the search found, before its own filters narrow it: what the rail's counts are of. */
  base: readonly StaysOffer[];
  places: Map<string, Place>;
  event: StaysEvent | null;
  member: boolean;
  /** Why the search could not be run as asked (dates that are not a stay), in the site's words. */
  problem?: string | undefined;
}

const SORT_LABELS = [
  { value: "recommended", label: "Recommended" },
  { value: "price-low", label: "Price, low to high" },
  { value: "price-high", label: "Price, high to low" },
  { value: "rating", label: "Guest rating" },
  { value: "centre", label: "Distance to centre" },
];

/** The search as the address carries it, with `change` laid over it: a link to the same search but for one thing. */
function searchQuery(s: SearchInput, change: Record<string, string | number | boolean | readonly string[] | undefined> = {}): string {
  return query({
    city: s.city, ...lookingQuery(s), neighbourhoods: s.neighbourhoods, kinds: s.kinds, amenities: s.amenities, minScore: s.minScore, minStars: s.minStars, priceMin: s.priceMin, priceMax: s.priceMax,
    freeCancellation: s.freeCancellation, stepFree: s.stepFree, breakfast: s.breakfast, sort: s.sort === "recommended" ? undefined : s.sort, ...change,
  });
}

function offerCard(ctx: PageCtx, o: StaysOffer, d: ResultsData): Html {
  const s = d.search;
  const dated = o.from.total !== null;
  const nights = dated && s.checkIn && s.checkOut ? daysBetween(s.checkIn, s.checkOut) : 0;
  const perks = [o.from.freeCancellation ? "Free cancellation" : "", o.from.breakfastIncluded ? "Breakfast included" : "", d.member && o.memberDiscountPct > 0 ? `Member rate: ${o.memberDiscountPct}% off` : ""].filter(Boolean);
  const badges = [
    ...(o.from.left !== null && o.from.left <= 1 ? [{ label: "Last room at this price", tone: "warn" as const }] : []),
    ...(!d.member && o.memberDiscountPct > 0 ? [{ label: `Members save ${o.memberDiscountPct}%`, tone: "accent" as const }] : []),
  ];
  return resultCard({
    id: o.stayId,
    href: stayHref(ctx, o.stayId, s),
    image: picture(ctx, leadPhoto(o, d.places.get(o.stayId) ?? { cityIndex: 0, placeInCity: 0 })),
    eyebrow: `${KIND_LABEL[o.kind]} · ${o.neighbourhood}`,
    title: o.name,
    ...(o.stars ? { titleAside: stars(o.stars, `${o.stars}-star`) } : {}),
    meta: [`${o.city} · ${o.distanceToCentreKm} km from the centre`, `${o.from.roomName}${o.setting.length ? ` · ${o.setting.slice(0, 2).join(", ")}` : ""}`],
    chips: o.amenities.filter((a) => a !== "wifi").slice(0, 4).map((a) => AMENITY[a].label),
    badges,
    aside: score({ value: o.reviewScore, word: scoreWord(o.reviewScore), count: o.reviewCount }),
    perks,
    price: dated
      ? { amount: money(o.from.nightly), unit: "a night", note: `${money(o.from.total as number, { cents: true })} in all for ${plural(nights, "night")}, taxes and fees in` }
      : { prefix: "from", amount: money(o.from.nightly), unit: "a night", note: "Add dates for the price of your stay" },
    cta: dated ? "See rooms" : "See the place",
  });
}

function rail(ctx: PageCtx, d: ResultsData): Html {
  const s = d.search;
  const count = (test: (o: StaysOffer) => boolean) => d.base.filter(test).length;
  const hoods = [...new Set(d.base.map((o) => o.neighbourhood))].sort();
  const groups: FilterGroup[] = [
    { kind: "range", legend: "Price per night", unit: "$", min: { name: "priceMin", label: "From", value: s.priceMin }, max: { name: "priceMax", label: "To", value: s.priceMax } },
    {
      kind: "toggles", legend: "Good to have",
      options: [
        { name: "freeCancellation", label: "Free cancellation", checked: s.freeCancellation ?? false },
        { name: "breakfast", label: "Breakfast included", checked: s.breakfast ?? false },
        { name: "stepFree", label: "Step-free room", checked: s.stepFree ?? false },
      ],
    },
    { kind: "radios", legend: "Guest rating", name: "minScore", options: [{ value: "", label: "Any", checked: s.minScore === undefined }, ...[9, 8, 7].map((n) => ({ value: String(n), label: `${n}+ ${scoreWord(n)}`, checked: s.minScore === n }))] },
    { kind: "checks", legend: "Kind of place", name: "kinds", options: STAYS_KINDS.map((k) => ({ value: k, label: KIND_LABEL[k], checked: s.kinds?.includes(k) ?? false, count: count((o) => o.kind === k) })) },
    ...(hoods.length > 1 && s.city ? [{ kind: "checks" as const, legend: "Neighbourhood", name: "neighbourhoods", options: hoods.map((n) => ({ value: n, label: n, checked: s.neighbourhoods?.includes(n) ?? false, count: count((o) => o.neighbourhood === n) })) }] : []),
    { kind: "checks", legend: "Amenities", name: "amenities", options: STAYS_AMENITIES.filter((a) => a !== "wifi").map((a) => ({ value: a, label: AMENITY[a].label, checked: s.amenities?.includes(a) ?? false, count: count((o) => o.amenities.includes(a)) })) },
  ];
  const hidden: Record<string, string> = {};
  for (const [k, v] of Object.entries({ city: s.city, ...lookingQuery(s), sort: s.sort === "recommended" ? undefined : s.sort })) if (v !== undefined && v !== "") hidden[k] = String(v);
  const applied = (s.kinds?.length ?? 0) + (s.amenities?.length ?? 0) + (s.neighbourhoods?.length ?? 0) + [s.priceMin, s.priceMax, s.minScore, s.freeCancellation, s.breakfast, s.stepFree].filter((v) => v !== undefined && v !== false).length;
  return filterRail({ action: href(ctx.prefix, "/search"), groups, hidden, clearHref: href(ctx.prefix, `/search${query({ city: s.city, ...lookingQuery(s) })}`), applied });
}

function chipsApplied(ctx: PageCtx, s: SearchInput): Html {
  const without = (change: Record<string, string | number | boolean | readonly string[] | undefined>) => href(ctx.prefix, `/search${searchQuery(s, change)}`);
  const items = [
    ...(s.priceMin !== undefined ? [{ label: `From ${money(s.priceMin)}`, removeHref: without({ priceMin: undefined }) }] : []),
    ...(s.priceMax !== undefined ? [{ label: `Up to ${money(s.priceMax)}`, removeHref: without({ priceMax: undefined }) }] : []),
    ...(s.freeCancellation ? [{ label: "Free cancellation", removeHref: without({ freeCancellation: undefined }) }] : []),
    ...(s.breakfast ? [{ label: "Breakfast included", removeHref: without({ breakfast: undefined }) }] : []),
    ...(s.stepFree ? [{ label: "Step-free room", removeHref: without({ stepFree: undefined }) }] : []),
    ...(s.minScore !== undefined ? [{ label: `Rated ${s.minScore}+`, removeHref: without({ minScore: undefined }) }] : []),
    ...(s.kinds ?? []).map((k) => ({ label: KIND_LABEL[k], removeHref: without({ kinds: (s.kinds ?? []).filter((x) => x !== k) }) })),
    ...(s.neighbourhoods ?? []).map((n) => ({ label: n, removeHref: without({ neighbourhoods: (s.neighbourhoods ?? []).filter((x) => x !== n) }) })),
    ...(s.amenities ?? []).map((a) => ({ label: AMENITY[a].label, removeHref: without({ amenities: (s.amenities ?? []).filter((x) => x !== a) }) })),
  ];
  return appliedFilters(items);
}

export function resultsPage(ctx: PageCtx, d: ResultsData): Html {
  const s = d.search;
  const dated = Boolean(s.checkIn && s.checkOut);
  const nights = dated ? daysBetween(s.checkIn as string, s.checkOut as string) : 0;
  const title = s.city ? `Stays in ${s.city}` : "All stays";
  const intro = s.city ? cityProfile(s.city).about : "Every place we list, in six cities. Add dates for prices and availability.";
  const head = `<div class="ls-searchband"><div class="container">${staySearchBar(ctx, d.cities.map((c) => c.city), s, { compact: true, submit: "Update" })}</div></div>
<header class="container listing__head"><h1 class="listing__title">${esc(title)}</h1><p class="listing__intro">${esc(dated ? lookingLine(s, nights) : intro)}</p></header>`;
  const eventNote = d.event
    ? notice({ tone: "info", title: `${d.event.name} is on, ${dateRange(d.event.from, d.event.to)}`, body: `<p>${esc(d.event.city)} is busy on those nights: rooms cost more and go early.</p>` })
    : "";
  const list = d.problem
    ? notice({ tone: "warn", title: "We could not search those dates", body: `<p>${esc(d.problem)}</p>` })
    : d.slice.total === 0
      ? emptyState({ icon: "search", title: "Nothing matches all of that", text: dated ? "No place has a room free on every night for your party with those filters. Try other dates, or clear a filter." : "No place matches every filter. Clear one and try again.", action: button({ label: "Clear the filters", href: href(ctx.prefix, `/search${query({ city: s.city, ...lookingQuery(s) })}`), variant: "secondary" }) })
      : `<div class="results">${d.slice.items.map((o) => offerCard(ctx, o, d)).join("")}</div>${pager({ page: d.slice.page, pages: d.slice.pages, hrefFor: (n) => href(ctx.prefix, `/search${searchQuery(s, { page: n > 1 ? n : undefined })}`), label: "Pages of stays" })}`;
  const count = d.slice.total === 0 ? "No stays" : d.slice.pages > 1 ? `${d.slice.from}–${d.slice.to} of ${plural(d.slice.total, "stay")}` : plural(d.slice.total, "stay");
  const hidden: Record<string, string | readonly string[]> = {};
  for (const [k, v] of Object.entries({ city: s.city, ...lookingQuery(s), neighbourhoods: s.neighbourhoods, kinds: s.kinds, amenities: s.amenities, minScore: s.minScore, priceMin: s.priceMin, priceMax: s.priceMax, freeCancellation: s.freeCancellation ? "1" : undefined, stepFree: s.stepFree ? "1" : undefined, breakfast: s.breakfast ? "1" : undefined })) {
    if (v !== undefined && v !== "") hidden[k] = Array.isArray(v) ? v : String(v);
  }
  return `${head}<div class="container listing">${rail(ctx, d)}<div class="listing__main" data-live-region="results">${eventNote}${sortBar({ action: href(ctx.prefix, "/search"), count, name: "sort", options: SORT_LABELS, value: s.sort, hidden })}${chipsApplied(ctx, s)}${list}</div></div>`;
}
