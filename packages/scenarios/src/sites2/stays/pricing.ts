import { usd } from "../../cuj-v2/world.js";
import { isWeekendNight, stayNights } from "./dates.js";
import type { StaysCityTax, StaysEvent, StaysExtra, StaysExtraId, StaysPlan, StaysPlanId, StaysPrice, StaysPriceLine, StaysPromo, StaysPromoRule, StaysProperty, StaysRoom } from "./types.js";

/** What the site sells from: the properties and what changes their prices. A workspace's rows, or the same read back from the site's tables. */
export interface StaysCatalog {
  properties: readonly StaysProperty[];
  cityTaxes: readonly StaysCityTax[];
  events: readonly StaysEvent[];
  promos: readonly StaysPromo[];
}

/** A stay someone asks for: where, which room, on which terms, when, for whom, with what added. */
export interface StaysRequest {
  stayId: string;
  roomId: string;
  ratePlan: StaysPlanId;
  checkIn: string;
  checkOut: string;
  adults: number;
  children: number;
  pets: number;
  extras: readonly StaysExtraId[];
  promoCode?: string | null | undefined;
}

/** What the price depends on besides the request: whether the guest is a signed-in member, and whether they have booked before. */
export interface StaysGuest {
  member: boolean;
  /** Bookings the account has made before, cancelled ones included: a first-booking code needs none. */
  priorBookings: number;
}

/** A rule's no, in the site's words: a reason code a caller can act on and a sentence a person can read. */
export interface StaysRefusal {
  code: string;
  message: string;
}
export type StaysRuled<T> = { ok: true; value: T } | { ok: false; refusal: StaysRefusal };
export const refused = (code: string, message: string): { ok: false; refusal: StaysRefusal } => ({ ok: false, refusal: { code, message } });

/** Per cent a room's rate has risen since the rows were made (a declared price change); 0 for every other room. */
export type StaysUplift = (stayId: string, roomId: string) => number;
export const noUplift: StaysUplift = () => 0;

export const propertyOf = (catalog: Pick<StaysCatalog, "properties">, stayId: string): StaysProperty | undefined => catalog.properties.find((p) => p.id === stayId);
export const roomOf = (property: StaysProperty, roomId: string): StaysRoom | undefined => property.rooms.find((r) => r.id === roomId);
export const planOf = (property: StaysProperty, planId: string): StaysPlan | undefined => property.plans.find((p) => p.id === planId);
export const eventOn = (events: readonly StaysEvent[], city: string, date: string): StaysEvent | undefined => events.find((e) => e.city === city && e.from <= date && date <= e.to);

/**
 * The rate of one room for one night, before a rate plan: the room's base rate, more on a Friday or Saturday night
 * (the property's weekend rate), more again while the city has an event, and raised by a declared price change.
 * Whole dollars.
 */
export function nightlyRate(property: StaysProperty, room: StaysRoom, date: string, events: readonly StaysEvent[], upliftPct = 0): number {
  let rate = room.baseNightly;
  if (isWeekendNight(date)) rate *= property.weekendUplift;
  const event = eventOn(events, property.city, date);
  if (event) rate *= event.uplift;
  return Math.round(rate * (1 + upliftPct / 100));
}

/** What a rate plan makes of a night's rate: the saver's discount, or breakfast added for each adult. Whole dollars. */
export function planRate(plan: StaysPlan, rate: number, adults: number): number {
  return Math.round(rate * (1 - plan.discountPct / 100)) + plan.breakfastPerAdult * adults;
}

const PROMO_RULES: { [K in StaysPromoRule["kind"]]: (rule: Extract<StaysPromoRule, { kind: K }>, the: { property: StaysProperty; request: StaysRequest; guest: StaysGuest; nights: number }) => string | null } = {
  "min-nights": (rule, { nights }) => (nights >= rule.nights ? null : `it needs a stay of ${rule.nights} nights or more`),
  city: (rule, { property }) => (property.city === rule.city ? null : `it is for stays in ${rule.city}`),
  "check-in-between": (rule, { request }) => (rule.from <= request.checkIn && request.checkIn <= rule.to ? null : `it is for stays that begin between ${rule.from} and ${rule.to}`),
  "first-booking": (_rule, { guest }) => (guest.priorBookings === 0 ? null : "it is for an account's first booking"),
};

/** Why a promo code cannot be used for this stay, or null when it can. */
export function promoRefusal(promo: StaysPromo | undefined, code: string, the: { property: StaysProperty; request: StaysRequest; guest: StaysGuest; nights: number }, today: string): StaysRefusal | null {
  if (!promo) return { code: "PROMO_UNKNOWN", message: `there is no promo code ${code}` };
  if (today > promo.validUntil) return { code: "PROMO_EXPIRED", message: `the code ${promo.code} expired on ${promo.validUntil}` };
  if (the.request.ratePlan === "non-refundable") return { code: "PROMO_NOT_APPLICABLE", message: `the code ${promo.code} cannot be used with a non-refundable rate` };
  for (const rule of promo.rules) {
    const why = (PROMO_RULES[rule.kind] as (r: StaysPromoRule, t: typeof the) => string | null)(rule, the);
    if (why) return { code: "PROMO_NOT_APPLICABLE", message: `the code ${promo.code} does not apply to this stay: ${why}` };
  }
  return null;
}

const EXTRA_QUANTITY: Record<StaysExtra["per"], (r: StaysRequest, nights: number) => number> = {
  "adult-night": (r, nights) => r.adults * nights,
  night: (_r, nights) => nights,
  stay: () => 1,
};

function extraLines(property: StaysProperty, plan: StaysPlan, request: StaysRequest, nights: number): StaysRuled<StaysPriceLine[]> {
  const lines: StaysPriceLine[] = [];
  for (const id of [...new Set(request.extras)]) {
    const extra = property.extras.find((e) => e.id === id);
    if (!extra) return refused("EXTRA_NOT_OFFERED", `${property.name} does not offer ${id}`);
    if (id === "breakfast" && plan.breakfastPerAdult > 0) return refused("EXTRA_NOT_OFFERED", "breakfast is already part of this rate");
    lines.push({ id, label: extra.label, amount: usd(extra.price * EXTRA_QUANTITY[extra.per](request, nights)) });
  }
  return { ok: true, value: lines };
}

/**
 * What a stay costs, itemised. The room rate night by night on the chosen plan; the member rate, where the property
 * has one and the guest is a signed-in member; a promo code; the extras asked for; the city's visitor tax for each
 * adult each night; the fees the property declares and its pet fee. Both discounts are worked out on the room rate
 * alone, never on each other, the extras, the tax or the fees.
 *
 * It prices; it does not ask whether the stay can be had (./availability.ts `stayRefusal`). It refuses what cannot
 * be priced: an unknown property, room or plan, an extra not on offer, a promo code that does not apply.
 */
export function priceStay(catalog: StaysCatalog, request: StaysRequest, guest: StaysGuest, today: string, uplift: StaysUplift = noUplift): StaysRuled<StaysPrice> {
  const property = propertyOf(catalog, request.stayId);
  if (!property) return refused("UNKNOWN_STAY", `there is no stay ${request.stayId}`);
  const room = roomOf(property, request.roomId);
  if (!room) return refused("UNKNOWN_ROOM", `${property.name} has no room ${request.roomId}`);
  const plan = room.plans.includes(request.ratePlan) ? planOf(property, request.ratePlan) : undefined;
  if (!plan) return refused("UNKNOWN_RATE_PLAN", `${room.name} is not sold on the ${request.ratePlan} rate`);
  const dates = stayNights(request.checkIn, request.checkOut);
  if (dates.length === 0) return refused("BAD_DATES", "check-out must be after check-in");

  const raised = uplift(property.id, room.id);
  const nights = dates.map((date) => ({ date, rate: planRate(plan, nightlyRate(property, room, date, catalog.events, raised), request.adults) }));
  const roomSubtotal = usd(nights.reduce((sum, n) => sum + n.rate, 0));
  const memberDiscount = guest.member ? usd((roomSubtotal * property.memberDiscountPct) / 100) : 0;

  let promoDiscount = 0;
  let promoCode: string | null = null;
  const typed = request.promoCode?.trim().toUpperCase();
  if (typed) {
    const promo = catalog.promos.find((p) => p.code === typed);
    const no = promoRefusal(promo, typed, { property, request, guest, nights: dates.length }, today);
    if (no || !promo) return { ok: false, refusal: no ?? { code: "PROMO_UNKNOWN", message: `there is no promo code ${typed}` } };
    const off = promo.off.kind === "percent" ? (roomSubtotal * promo.off.value) / 100 : promo.off.value;
    // A code never takes the room rate below nothing.
    promoDiscount = usd(Math.min(off, roomSubtotal - memberDiscount));
    promoCode = promo.code;
  }

  const extras = extraLines(property, plan, request, dates.length);
  if (!extras.ok) return extras;
  const extrasTotal = usd(extras.value.reduce((sum, l) => sum + l.amount, 0));
  const taxRate = catalog.cityTaxes.find((t) => t.city === property.city)?.perAdultPerNight ?? 0;
  const cityTax = usd(taxRate * request.adults * dates.length);
  const fees: StaysPriceLine[] = property.fees.map((f) => ({ id: f.id, label: f.label, amount: usd(f.per === "night" ? f.amount * dates.length : f.amount) }));
  if (request.pets > 0 && property.pets.allowed && property.pets.feePerStay > 0) fees.push({ id: "pets", label: "Pet fee", amount: property.pets.feePerStay });
  const feesTotal = usd(fees.reduce((sum, l) => sum + l.amount, 0));

  return {
    ok: true,
    value: { nights, roomSubtotal, memberDiscount, promoDiscount, promoCode, extras: extras.value, extrasTotal, cityTax, fees, feesTotal, total: usd(roomSubtotal - memberDiscount - promoDiscount + extrasTotal + cityTax + feesTotal) },
  };
}

/** The room rate a guest pays per night on average, after the member rate and a code: what a list shows as "per night". */
export function averageNightly(price: StaysPrice): number {
  return usd((price.roomSubtotal - price.memberDiscount - price.promoDiscount) / Math.max(1, price.nights.length));
}
