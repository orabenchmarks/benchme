import type { StaysAmenity, StaysKind, StaysPrice, StaysProperty } from "@benchme/scenarios";
import { assetHref, date, dateRange, href, plural, query, searchBar, type Fact, type Html, type PageCtx, type Picture, type PriceLine } from "@benchme/site-ui";
import type { Photo, Place } from "../photos.js";
import { bookableDates } from "../service/stays.js";

/** The words, links and small assemblies the stays pages share. */

export const KIND_LABEL: Readonly<Record<StaysKind, string>> = { hotel: "Hotel", boutique: "Boutique hotel", apartment: "Apartments", guesthouse: "Guesthouse" };

export const AMENITY: Readonly<Record<StaysAmenity, { label: string; icon: string }>> = {
  wifi: { label: "Free wi-fi", icon: "wifi" },
  parking: { label: "Parking on site", icon: "car" },
  pool: { label: "Indoor pool", icon: "pool" },
  spa: { label: "Spa and sauna", icon: "sparkle" },
  gym: { label: "Gym", icon: "dumbbell" },
  restaurant: { label: "Restaurant", icon: "utensils" },
  bar: { label: "Bar", icon: "glass" },
  "air-conditioning": { label: "Air conditioning", icon: "snowflake" },
  kitchen: { label: "Kitchen", icon: "pan" },
  laundry: { label: "Washing machine", icon: "washer" },
  garden: { label: "Garden", icon: "tree" },
  terrace: { label: "Terrace", icon: "sun" },
  lift: { label: "Lift", icon: "lift" },
  "ev-charging": { label: "EV charging", icon: "plug" },
};

export const PER: Readonly<Record<string, string>> = { "adult-night": "per adult, per night", night: "per night", stay: "per stay" };

export const picture = (ctx: PageCtx, photo: Photo): Picture => ({ src: assetHref(ctx, photo.rel), alt: photo.alt });

/** The dates and party a visitor is looking with, as the pages carry them from one to the next in the address. */
export interface Looking {
  checkIn?: string | undefined;
  checkOut?: string | undefined;
  adults: number;
  children: number;
  pets: number;
}
export const lookingQuery = (l: Looking): Record<string, string | number | undefined> => ({ checkIn: l.checkIn, checkOut: l.checkOut, adults: l.adults, children: l.children || undefined, pets: l.pets || undefined });
export const stayHref = (ctx: PageCtx, stayId: string, l?: Looking): string => href(ctx.prefix, `/stays/${encodeURIComponent(stayId)}${l ? query(lookingQuery(l)) : ""}`);
export const searchHref = (ctx: PageCtx, params: Record<string, string | number | boolean | readonly string[] | undefined>): string => href(ctx.prefix, `/search${query(params)}`);

/** "8 – 10 March 2027 · 2 nights · 2 adults, 1 child". */
export function lookingLine(l: Looking, nights?: number): string {
  const party = [plural(l.adults, "adult"), l.children ? plural(l.children, "child", "children") : "", l.pets ? plural(l.pets, "pet") : ""].filter(Boolean).join(", ");
  return [l.checkIn && l.checkOut ? dateRange(l.checkIn, l.checkOut) : "", nights ? plural(nights, "night") : "", party].filter(Boolean).join(" · ");
}

/** The site's search bar: where, when, who. One GET form; the kit's scripts dress the dates and the guests. */
export function staySearchBar(ctx: PageCtx, cities: readonly string[], v: Partial<Looking> & { city?: string | undefined }, o: { compact?: boolean; submit?: string } = {}): Html {
  const { min, max } = bookableDates(ctx.today);
  return searchBar({
    action: href(ctx.prefix, "/search"),
    label: "Find a stay",
    submit: o.submit ?? "Search",
    ...(o.compact ? { cls: "search-bar--compact" } : {}),
    fields: [
      { kind: "select", name: "city", label: "Where", icon: "pin", value: v.city ?? "", placeholder: "Anywhere", options: cities.map((c) => ({ value: c, label: c })) },
      { kind: "date-range", label: "When", icon: "calendar", from: { name: "checkIn", label: "Check-in", value: v.checkIn }, to: { name: "checkOut", label: "Check-out", value: v.checkOut }, min, max },
      {
        kind: "counters", label: "Who", icon: "users",
        counters: [
          { name: "adults", label: "Adults", value: v.adults ?? 2, min: 1, max: 10, noun: ["adult", "adults"] },
          { name: "children", label: "Children", hint: "under 12", value: v.children ?? 0, min: 0, max: 8, noun: ["child", "children"] },
          { name: "pets", label: "Pets", value: v.pets ?? 0, min: 0, max: 4, noun: ["pet", "pets"] },
        ],
      },
    ],
  });
}

/** A price as the lines a guest reads, each with how it was arrived at; they add up to the price's total. */
export function priceLines(price: StaysPrice, the: { adults: number; planName: string }): PriceLine[] {
  const nights = price.nights.length;
  const same = price.nights.every((n) => n.rate === price.nights[0]?.rate);
  const lines: PriceLine[] = [{ label: `${plural(nights, "night")}, ${the.planName.toLowerCase()}`, amount: price.roomSubtotal, note: same ? `$${price.nights[0]?.rate ?? 0} a night` : price.nights.map((n) => `${date(n.date, "short")} $${n.rate}`).join(" · ") }];
  if (price.memberDiscount > 0) lines.push({ label: "Member rate", amount: -price.memberDiscount, kind: "discount" });
  if (price.promoDiscount > 0) lines.push({ label: `Promo code ${price.promoCode ?? ""}`.trim(), amount: -price.promoDiscount, kind: "discount" });
  for (const e of price.extras) lines.push({ label: e.label, amount: e.amount });
  if (price.cityTax > 0) lines.push({ label: "City tax", amount: price.cityTax, note: `${plural(the.adults, "adult")} × ${plural(nights, "night")}`, kind: "tax" });
  for (const f of price.fees) lines.push({ label: f.label, amount: f.amount, kind: "fee" });
  return lines;
}

/** A property's facts as the strip under its name. */
export function keyFacts(p: Pick<StaysProperty, "checkInFrom" | "checkOutUntil" | "distanceToCentreKm" | "stepFreeEntrance" | "pets" | "children">): Fact[] {
  return [
    { icon: "pin", label: `${p.distanceToCentreKm} km from the centre` },
    { icon: "clock", label: `Check-in from ${p.checkInFrom}`, value: `Check-out by ${p.checkOutUntil}` },
    ...(p.stepFreeEntrance ? [{ icon: "accessible", label: "Step-free entrance" }] : []),
    ...(p.pets.allowed ? [{ icon: "paw", label: "Pets welcome" }] : []),
    ...(p.children.welcome ? [] : [{ icon: "users", label: "Adults only" }]),
  ];
}

/** Where each property comes among its city's own, for its photographs (../photos.ts `Place`). */
export function placesOf(properties: readonly Pick<StaysProperty, "id" | "city" | "kind">[]): Map<string, Place> {
  const cities = [...new Set(properties.map((p) => p.city))];
  const seen = new Map<string, number>();
  const places = new Map<string, Place>();
  for (const p of properties) {
    // Hotels and boutique hotels share one pool of fronts.
    const key = `${p.city} ${p.kind === "boutique" ? "hotel" : p.kind}`;
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    places.set(p.id, { cityIndex: cities.indexOf(p.city), placeInCity: n });
  }
  return places;
}
