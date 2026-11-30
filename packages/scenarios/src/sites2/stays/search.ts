import { datesRefusal, partyRefusal, staysRoomsLeft, type StaysInventory } from "./availability.js";
import { freeToCancel } from "./policies.js";
import { averageNightly, noUplift, planOf, priceStay, type StaysCatalog, type StaysGuest, type StaysRefusal, type StaysRuled, type StaysUplift } from "./pricing.js";
import type { StaysAmenity, StaysKind, StaysPlanId, StaysProperty, StaysReview } from "./types.js";

export const STAYS_SORTS = ["recommended", "price-low", "price-high", "rating", "centre"] as const;
export type StaysSort = (typeof STAYS_SORTS)[number];

/** What a search asks. Dates are optional: without them the site lists what it has, with each property's lowest base rate. */
export interface StaysSearch {
  city?: string | undefined;
  checkIn?: string | undefined;
  checkOut?: string | undefined;
  adults: number;
  children: number;
  pets: number;
  neighbourhoods?: readonly string[] | undefined;
  kinds?: readonly StaysKind[] | undefined;
  /** Every one of these. */
  amenities?: readonly StaysAmenity[] | undefined;
  /** Review score at least this, out of 10. */
  minScore?: number | undefined;
  /** Star class at least this. */
  minStars?: number | undefined;
  /** The room rate per night, between these. */
  priceMin?: number | undefined;
  priceMax?: number | undefined;
  /** Only rates that can still be cancelled for everything back. */
  freeCancellation?: boolean | undefined;
  /** Only rooms reached without steps. */
  stepFree?: boolean | undefined;
  /** Only rates with breakfast. */
  breakfast?: boolean | undefined;
  sort?: StaysSort | undefined;
}

/** One property in a list: who it is, and the lowest-priced room and rate that answer the search. */
export interface StaysOffer {
  stayId: string;
  name: string;
  kind: StaysKind;
  city: string;
  neighbourhood: string;
  stars: number | null;
  reviewScore: number;
  reviewCount: number;
  amenities: StaysAmenity[];
  setting: string[];
  distanceToCentreKm: number;
  memberDiscountPct: number;
  from: {
    roomId: string;
    roomName: string;
    ratePlan: StaysPlanId;
    /** The room rate per night: the stay's average when dated, the base rate when not. */
    nightly: number;
    /** Everything for the stay, taxes and fees in; null without dates. */
    total: number | null;
    freeCancellation: boolean;
    breakfastIncluded: boolean;
    /** Rooms of this type left for the dates; null without dates. */
    left: number | null;
  };
}

/** A property's review score (the mean of its reviews' ratings, one decimal) and how many reviews it has. */
export function reviewStats(reviews: readonly StaysReview[], stayId: string): { score: number; count: number } {
  const own = reviews.filter((r) => r.stayId === stayId);
  if (own.length === 0) return { score: 0, count: 0 };
  return { score: Math.round((own.reduce((sum, r) => sum + r.rating, 0) / own.length) * 10) / 10, count: own.length };
}

/** The word the site puts beside a score. */
export function scoreWord(score: number): string {
  if (score >= 9) return "Exceptional";
  if (score >= 8.5) return "Excellent";
  if (score >= 8) return "Very good";
  if (score >= 7) return "Good";
  return "Pleasant";
}

const eq = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function matchesProperty(p: StaysProperty, s: StaysSearch, score: number): boolean {
  if (s.city && !eq(p.city, s.city)) return false;
  if (s.neighbourhoods?.length && !s.neighbourhoods.some((n) => eq(n, p.neighbourhood))) return false;
  if (s.kinds?.length && !s.kinds.includes(p.kind)) return false;
  if (s.amenities?.some((a) => !p.amenities.includes(a))) return false;
  if (s.minScore !== undefined && score < s.minScore) return false;
  if (s.minStars !== undefined && (p.stars ?? 0) < s.minStars) return false;
  return true;
}

const SORTS: Record<StaysSort, (a: StaysOffer, b: StaysOffer) => number> = {
  recommended: (a, b) => b.reviewScore - a.reviewScore || b.reviewCount - a.reviewCount,
  "price-low": (a, b) => a.from.nightly - b.from.nightly,
  "price-high": (a, b) => b.from.nightly - a.from.nightly,
  rating: (a, b) => b.reviewScore - a.reviewScore || b.reviewCount - a.reviewCount,
  centre: (a, b) => a.distanceToCentreKm - b.distanceToCentreKm,
};

/** Whether a search carries dates. One without the other is a mistake, and is refused. */
export function searchDates(s: Pick<StaysSearch, "checkIn" | "checkOut">, today: string): StaysRuled<{ checkIn: string; checkOut: string } | null> {
  if (!s.checkIn && !s.checkOut) return { ok: true, value: null };
  if (!s.checkIn || !s.checkOut) return { ok: false, refusal: { code: "BAD_DATES", message: "give both a check-in and a check-out date, or neither" } };
  const no: StaysRefusal | null = datesRefusal(null, s.checkIn, s.checkOut, today);
  return no ? { ok: false, refusal: no } : { ok: true, value: { checkIn: s.checkIn, checkOut: s.checkOut } };
}

/**
 * The properties that answer a search, each with its lowest-priced room and rate that fit the party, pass the
 * filters and (with dates) are free every night; sorted as asked, ties by name so a list is the same every time.
 * With dates, a price is the stay's own (weekends, events, the member rate when the guest is a member); without,
 * it is the room's base rate, and nothing is said about availability.
 */
export function searchProperties(catalog: StaysCatalog, reviews: readonly StaysReview[], inventory: StaysInventory, search: StaysSearch, guest: StaysGuest, today: string, uplift: StaysUplift = noUplift): StaysRuled<StaysOffer[]> {
  const dates = searchDates(search, today);
  if (!dates.ok) return dates;
  const offers: StaysOffer[] = [];
  for (const p of catalog.properties) {
    const stats = reviewStats(reviews, p.id);
    if (!matchesProperty(p, search, stats.score)) continue;
    if (dates.value && datesRefusal(p, dates.value.checkIn, dates.value.checkOut, today)) continue;
    let best: StaysOffer["from"] | null = null;
    for (const room of p.rooms) {
      if (partyRefusal(p, room, search)) continue;
      if (search.stepFree && !room.stepFree) continue;
      const left = dates.value ? staysRoomsLeft(inventory, p.id, room.id, dates.value.checkIn, dates.value.checkOut) : null;
      if (left !== null && left < 1) continue;
      for (const planId of room.plans) {
        const plan = planOf(p, planId);
        if (!plan) continue;
        const breakfastIncluded = plan.breakfastPerAdult > 0;
        if (search.breakfast && !breakfastIncluded) continue;
        const free = freeToCancel(plan.cancellation, dates.value?.checkIn ?? today, dates.value ? today : "0000-00-00");
        if (search.freeCancellation && !free) continue;
        let nightly = Math.round(room.baseNightly * (1 - plan.discountPct / 100)) + plan.breakfastPerAdult * search.adults;
        let total: number | null = null;
        if (dates.value) {
          const price = priceStay(catalog, { stayId: p.id, roomId: room.id, ratePlan: planId, ...dates.value, adults: search.adults, children: search.children, pets: search.pets, extras: [] }, guest, today, uplift);
          if (!price.ok) continue;
          nightly = averageNightly(price.value);
          total = price.value.total;
        }
        if (search.priceMin !== undefined && nightly < search.priceMin) continue;
        if (search.priceMax !== undefined && nightly > search.priceMax) continue;
        if (!best || (total ?? nightly) < (best.total ?? best.nightly)) best = { roomId: room.id, roomName: room.name, ratePlan: planId, nightly, total, freeCancellation: free, breakfastIncluded, left };
      }
    }
    if (!best) continue;
    offers.push({
      stayId: p.id, name: p.name, kind: p.kind, city: p.city, neighbourhood: p.neighbourhood, stars: p.stars, reviewScore: stats.score, reviewCount: stats.count,
      amenities: p.amenities, setting: p.setting, distanceToCentreKm: p.distanceToCentreKm, memberDiscountPct: p.memberDiscountPct, from: best,
    });
  }
  const order = SORTS[search.sort ?? "recommended"];
  return { ok: true, value: offers.sort((a, b) => order(a, b) || a.name.localeCompare(b.name)) };
}
