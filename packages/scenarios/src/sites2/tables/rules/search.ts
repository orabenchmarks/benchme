import type { Cuisine, Dietary, Feature, Restaurant } from "../types.js";
import { TABLES_CLOCK, isDate, isTime, type Clock } from "./clock.js";
import { closedOn } from "./hours.js";
import type { DayState } from "./offer.js";
import { timesNear } from "./slots.js";

export const RESTAURANT_SORTS = ["rating", "price-low", "price-high", "name"] as const;
export type RestaurantSort = (typeof RESTAURANT_SORTS)[number];

/** What a person searches restaurants by. Every part is optional; all that are given must hold. */
export interface RestaurantQuery {
  /** Words, each of which the name, cuisine, neighbourhood or description must carry. */
  q?: string;
  city?: string;
  neighbourhood?: string;
  cuisine?: Cuisine;
  maxPriceBand?: number;
  /** Every one of these the kitchen must provide. */
  dietary?: readonly Dietary[];
  /** Every one of these the restaurant must have. */
  features?: readonly Feature[];
  /** A table for this party near this time: with all three, each card says which seating times are free. */
  date?: string;
  time?: string;
  partySize?: number;
  children?: number;
  /** Only restaurants with a table near the time. Needs date, time and partySize. */
  availableOnly?: boolean;
  sort?: RestaurantSort;
}

/** A restaurant as a list shows it. */
export interface RestaurantCard {
  id: string;
  name: string;
  city: string;
  neighbourhood: string;
  cuisine: Cuisine;
  priceBand: number;
  typicalSpend: number;
  rating: number;
  reviews: number;
  dietary: Dietary[];
  features: Feature[];
  description: string;
  /** With a date: whether it opens that day. */
  open?: boolean;
  /** With a date, a time and a party: the free seating times within an hour of the time. */
  times?: string[];
}

const SORTS: Readonly<Record<RestaurantSort, (a: Restaurant, b: Restaurant) => number>> = {
  rating: (a, b) => b.rating - a.rating || b.reviews - a.reviews,
  "price-low": (a, b) => a.priceBand - b.priceBand || a.typicalSpend - b.typicalSpend,
  "price-high": (a, b) => b.priceBand - a.priceBand || b.typicalSpend - a.typicalSpend,
  name: () => 0,
};

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Whether a restaurant is what a query asks for, tables aside. */
export function matchesQuery(r: Restaurant, q: RestaurantQuery): boolean {
  if (q.city && !same(r.city, q.city)) return false;
  if (q.neighbourhood && !same(r.neighbourhood, q.neighbourhood)) return false;
  if (q.cuisine && r.cuisine !== q.cuisine) return false;
  if (q.maxPriceBand !== undefined && r.priceBand > q.maxPriceBand) return false;
  if (q.dietary?.some((d) => !r.dietary.includes(d))) return false;
  if (q.features?.some((f) => !r.features.includes(f))) return false;
  const text = `${r.name} ${r.cuisine} ${r.neighbourhood} ${r.city} ${r.description}`.toLowerCase();
  return (q.q ?? "").toLowerCase().split(/\s+/).filter(Boolean).every((word) => text.includes(word));
}

/**
 * The restaurants a query finds, in the order asked for (best rated first when it does not say; ties by name, so a
 * page of them is the same page every time). `dayOf` gives what is taken at a restaurant on the query's date.
 */
export function searchRestaurants(restaurants: readonly Restaurant[], q: RestaurantQuery, dayOf: (restaurant: Restaurant, date: string) => DayState, clock: Clock = TABLES_CLOCK): RestaurantCard[] {
  const dated = q.date !== undefined && isDate(q.date) ? q.date : undefined;
  const timed = dated && q.time !== undefined && isTime(q.time) && q.partySize !== undefined ? { date: dated, time: q.time, partySize: q.partySize, children: q.children ?? 0 } : undefined;
  const sort = SORTS[q.sort ?? "rating"];
  const cards = restaurants
    .filter((r) => matchesQuery(r, q))
    .sort((a, b) => sort(a, b) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    .map((r): RestaurantCard => ({
      id: r.id,
      name: r.name,
      city: r.city,
      neighbourhood: r.neighbourhood,
      cuisine: r.cuisine,
      priceBand: r.priceBand,
      typicalSpend: r.typicalSpend,
      rating: r.rating,
      reviews: r.reviews,
      dietary: r.dietary,
      features: r.features,
      description: r.description,
      ...(dated ? { open: !closedOn(r, dated) } : {}),
      ...(timed ? { times: timesNear(r, timed, dayOf(r, timed.date), clock) } : {}),
    }));
  return q.availableOnly && timed ? cards.filter((c) => (c.times ?? []).length > 0) : cards;
}
