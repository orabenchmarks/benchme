import type { DeclaredFault } from "../../cuj-v2/faults.js";

/**
 * Larchmere Stays (apps/stays): a marketplace of small hotels, apartments and
 * guesthouses in the six cities. These are its rows: natural keys, no database
 * ids, money in dollars with two decimals. The rules that read them are in
 * ./rules.ts; nothing here is computed.
 */

export const STAYS_KINDS = ["hotel", "boutique", "apartment", "guesthouse"] as const;
export type StaysKind = (typeof STAYS_KINDS)[number];

/** What a property may offer. A closed set: the filter rail and the search tool list exactly these. */
export const STAYS_AMENITIES = ["wifi", "parking", "pool", "spa", "gym", "restaurant", "bar", "air-conditioning", "kitchen", "laundry", "garden", "terrace", "lift", "ev-charging"] as const;
export type StaysAmenity = (typeof STAYS_AMENITIES)[number];

export const STAYS_PLAN_IDS = ["flexible", "non-refundable", "breakfast"] as const;
export type StaysPlanId = (typeof STAYS_PLAN_IDS)[number];

export const STAYS_EXTRA_IDS = ["breakfast", "parking", "late-checkout", "airport-transfer"] as const;
export type StaysExtraId = (typeof STAYS_EXTRA_IDS)[number];

/**
 * What cancelling gives back (./policies.ts holds one rule per kind):
 * - `free-until`: everything, up to `days` days before check-in; after that, everything but the first night;
 * - `half-until`: half, up to `days` days before check-in; after that, nothing;
 * - `non-refundable`: nothing, at any time.
 */
export type StaysCancellation = { kind: "free-until"; days: number } | { kind: "half-until"; days: number } | { kind: "non-refundable" };

export interface StaysPlan {
  id: StaysPlanId;
  /** "Flexible rate", "Saver rate, non-refundable", "Flexible rate with breakfast". */
  name: string;
  cancellation: StaysCancellation;
  /** Per cent off the room rate of the night (the saver rate); 0 for the others. */
  discountPct: number;
  /** Added to each night's rate for each adult (the breakfast rate); 0 for the others. */
  breakfastPerAdult: number;
}

export interface StaysExtra {
  id: StaysExtraId;
  label: string;
  /** One line a guest reads before adding it. */
  detail: string;
  price: number;
  /** What the price is for: each adult each night, each night, or the stay. */
  per: "adult-night" | "night" | "stay";
}

export interface StaysRoom {
  /** Unique within its property: "garden-double". */
  id: string;
  name: string;
  /** How many people it sleeps in all, and how many of them may be adults. */
  sleeps: number;
  maxAdults: number;
  beds: string;
  sizeSqm: number;
  /** Reached without steps, with a roll-in shower. */
  stepFree: boolean;
  view: string | null;
  /** How many rooms of this type the property has. */
  count: number;
  /** The rate of a plain weekday night, before the weekend, an event or a rate plan changes it. Whole dollars. */
  baseNightly: number;
  /** The rate plans this room is sold on, of the property's. */
  plans: StaysPlanId[];
}

export interface StaysProperty {
  /** The id every door uses, and the page's path: "the-alder-house". */
  id: string;
  name: string;
  kind: StaysKind;
  city: string;
  neighbourhood: string;
  address: string;
  /** Star class, 3 to 5; null for apartments and unclassified guesthouses. */
  stars: number | null;
  summary: string;
  description: string[];
  highlights: string[];
  /** Words a guest would look for: "quiet street", "by the water", "near the station". */
  setting: string[];
  amenities: StaysAmenity[];
  distanceToCentreKm: number;
  checkInFrom: string;
  checkOutUntil: string;
  /** Step-free from the street to the reception and the lift. */
  stepFreeEntrance: boolean;
  /** Fri and Sat nights cost this much more (1.2 = 20%). */
  weekendUplift: number;
  /** The shortest stay taken, in nights. */
  minNights: number;
  /** Per cent off the room rate for signed-in members; 0 where the property offers no member rate. */
  memberDiscountPct: number;
  /** Charged for a change made after the free-change deadline. */
  lateChangeFee: number;
  children: { welcome: boolean };
  pets: { allowed: boolean; feePerStay: number; max: number };
  /** Fees the property declares on top of the room rate: once a stay (cleaning) or each night (a service charge). */
  fees: { id: "cleaning" | "service"; label: string; amount: number; per: "stay" | "night" }[];
  plans: StaysPlan[];
  extras: StaysExtra[];
  rooms: StaysRoom[];
}

/** A city's visitor tax, per adult per night. Children pay none. */
export interface StaysCityTax {
  city: string;
  perAdultPerNight: number;
}

/** Dates when a city is busy and every property in it costs more. */
export interface StaysEvent {
  id: string;
  city: string;
  name: string;
  /** First and last night affected, inclusive. */
  from: string;
  to: string;
  uplift: number;
}

/** A night on which fewer rooms of a type are left than the property has (some sold elsewhere): 0 is sold out. */
export interface StaysNight {
  stayId: string;
  roomId: string;
  date: string;
  left: number;
}

export interface StaysReview {
  id: string;
  stayId: string;
  author: string;
  /** "couple", "family", "solo", "business". */
  trip: string;
  /** 1 to 10. */
  rating: number;
  title: string;
  body: string;
  /** When it was written. */
  date: string;
}

export type StaysPromoRule =
  | { kind: "min-nights"; nights: number }
  | { kind: "city"; city: string }
  | { kind: "check-in-between"; from: string; to: string }
  | { kind: "first-booking" };

export interface StaysPromo {
  code: string;
  label: string;
  /** Off the room rate: a share of it, or a fixed amount. */
  off: { kind: "percent"; value: number } | { kind: "amount"; value: number };
  /** The last day it can be used. */
  validUntil: string;
  /** Every rule must hold. A code never applies to a non-refundable rate. */
  rules: StaysPromoRule[];
}

export type StaysBookingStatus = "confirmed" | "cancelled" | "completed";

/** One line of a price a guest is shown. `amount` is negative for a discount. */
export interface StaysPriceLine {
  id: string;
  label: string;
  amount: number;
}

/** A stay's price, itemised: what the review page shows and what a quote fixes. */
export interface StaysPrice {
  nights: { date: string; rate: number }[];
  roomSubtotal: number;
  memberDiscount: number;
  promoDiscount: number;
  promoCode: string | null;
  extras: StaysPriceLine[];
  extrasTotal: number;
  cityTax: number;
  fees: StaysPriceLine[];
  feesTotal: number;
  total: number;
}

/** A booking as the rows hold one: who, where, when, on which terms, what was paid and how. */
export interface StaysBooking {
  /** The confirmation code: "LS-48213". */
  id: string;
  email: string;
  guestName: string;
  stayId: string;
  roomId: string;
  ratePlan: StaysPlanId;
  checkIn: string;
  checkOut: string;
  adults: number;
  children: number;
  pets: number;
  extras: StaysExtraId[];
  promoCode: string | null;
  /** Whether the member rate was applied. */
  member: boolean;
  status: StaysBookingStatus;
  price: StaysPrice;
  /** What the booking has cost so far, after any change: what a cancellation refunds from. */
  total: number;
  /** The persona's card it was paid with, as the site's saved method id ("pm_p014c1"). */
  paidWith: string;
  createdAt: string;
}

/**
 * A declared fault (docs/scenarios/cuj-v2-build.md, Faults), each happening once per workspace:
 * - `sold-out-on-commit`: the last room of `roomId` goes as the booking is made, for a stay that touches `from`..`to`;
 * - `price-changes-on-commit`: the room's rate rises by `upliftPct` as the booking is made; the quote no longer holds;
 * - `fails-once`: `op` at this property fails the first time it is tried and works when tried again.
 */
export type StaysFault =
  | (DeclaredFault & { kind: "sold-out-on-commit"; stayId: string; roomId: string; from: string; to: string })
  | (DeclaredFault & { kind: "price-changes-on-commit"; stayId: string; roomId: string; upliftPct: number })
  | (DeclaredFault & { kind: "fails-once"; stayId: string; op: "book" | "change" | "cancel" });

/**
 * The role a persona has on the site: what their history there is for (docs/scenarios/cuj-v2-build.md, Personas;
 * apps/stays/docs/situations.md says what each is for and how many hold it). Every persona has exactly one.
 */
export const STAYS_ROLES = ["no-account", "clean", "twins", "upcoming-flexible", "upcoming-locked", "upcoming-half", "upcoming-late", "change-fails-once", "cancel-fails-once", "past"] as const;
export type StaysRole = (typeof STAYS_ROLES)[number];

/** The bookings a role is about, for whoever writes journeys against it. Never shown by the site. */
export interface StaysHistoryNote {
  personaId: string;
  email: string;
  role: StaysRole;
  /** `twins`: the two that look alike, the earlier first. `past`: the completed stays. Every other role: its one upcoming booking. */
  bookingIds: string[];
}

export interface StaysRows {
  properties: StaysProperty[];
  cityTaxes: StaysCityTax[];
  events: StaysEvent[];
  nights: StaysNight[];
  reviews: StaysReview[];
  promos: StaysPromo[];
  bookings: StaysBooking[];
  faults: StaysFault[];
  /** Every persona's role on the site, by persona id. */
  personaRoles: Record<string, StaysRole>;
  /** The bookings each role with history is about. */
  history: StaysHistoryNote[];
}
