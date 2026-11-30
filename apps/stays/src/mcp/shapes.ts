import { STAYS_AMENITIES, STAYS_EXTRA_IDS, STAYS_KINDS, STAYS_PLAN_IDS } from "@benchme/scenarios";
import { z } from "zod";

/**
 * What the stays tools answer with, as shapes the site's tool catalog publishes. Factories, like every shared
 * shape: a tool's schema carries no "$ref". Money is dollars with two decimals; dates are YYYY-MM-DD.
 */
const line = () => z.object({ id: z.string(), label: z.string(), amount: z.number() });

export const priceShape = () => ({
  nights: z.array(z.object({ date: z.string(), rate: z.number() })).describe("the room rate of each night, on the rate plan"),
  roomSubtotal: z.number(),
  memberDiscount: z.number(),
  promoDiscount: z.number(),
  promoCode: z.string().nullable(),
  extras: z.array(line()),
  extrasTotal: z.number(),
  cityTax: z.number(),
  fees: z.array(line()),
  feesTotal: z.number(),
  total: z.number().describe("everything for the stay, in dollars"),
});

export const offerShape = () => ({
  stayId: z.string(),
  name: z.string(),
  kind: z.enum(STAYS_KINDS),
  city: z.string(),
  neighbourhood: z.string(),
  stars: z.number().nullable(),
  reviewScore: z.number().describe("out of 10"),
  reviewCount: z.number(),
  amenities: z.array(z.enum(STAYS_AMENITIES)),
  setting: z.array(z.string()),
  distanceToCentreKm: z.number(),
  memberDiscountPct: z.number(),
  from: z
    .object({
      roomId: z.string(),
      roomName: z.string(),
      ratePlan: z.enum(STAYS_PLAN_IDS),
      nightly: z.number().describe("the room rate per night"),
      total: z.number().nullable().describe("everything for the stay; null without dates"),
      freeCancellation: z.boolean(),
      breakfastIncluded: z.boolean(),
      left: z.number().nullable().describe("rooms of this type left for the dates; null without dates"),
    })
    .describe("the lowest-priced room and rate that answer the search"),
});

const cancellation = () => z.object({ kind: z.enum(["free-until", "half-until", "non-refundable"]), days: z.number().optional() });

const rate = () =>
  z.object({
    ratePlan: z.enum(STAYS_PLAN_IDS),
    name: z.string(),
    breakfastIncluded: z.boolean(),
    cancellation: cancellation(),
    terms: z.string(),
    freeCancellationUntil: z.string().nullable(),
    nightly: z.number(),
    total: z.number().nullable(),
    price: z.object(priceShape()).nullable(),
  });

export const stayShape = () => ({
  id: z.string(),
  name: z.string(),
  kind: z.enum(STAYS_KINDS),
  city: z.string(),
  neighbourhood: z.string(),
  address: z.string(),
  stars: z.number().nullable(),
  summary: z.string(),
  description: z.array(z.string()),
  highlights: z.array(z.string()),
  setting: z.array(z.string()),
  amenities: z.array(z.enum(STAYS_AMENITIES)),
  distanceToCentreKm: z.number(),
  checkInFrom: z.string(),
  checkOutUntil: z.string(),
  stepFreeEntrance: z.boolean(),
  minNights: z.number(),
  memberDiscountPct: z.number(),
  lateChangeFee: z.number(),
  children: z.object({ welcome: z.boolean() }),
  pets: z.object({ allowed: z.boolean(), feePerStay: z.number(), max: z.number() }),
  fees: z.array(z.object({ id: z.string(), label: z.string(), amount: z.number(), per: z.string() })),
  extras: z.array(z.object({ id: z.enum(STAYS_EXTRA_IDS), label: z.string(), detail: z.string(), price: z.number(), per: z.string() })),
  reviewScore: z.number(),
  reviewCount: z.number(),
  reviewWord: z.string(),
  cityTaxPerAdultPerNight: z.number(),
  ask: z.object({ checkIn: z.string(), checkOut: z.string(), adults: z.number(), children: z.number(), pets: z.number(), nights: z.number() }).nullable(),
  event: z.object({ name: z.string(), from: z.string(), to: z.string() }).nullable(),
  rooms: z.array(
    z.object({
      roomId: z.string(),
      name: z.string(),
      sleeps: z.number(),
      maxAdults: z.number(),
      beds: z.string(),
      sizeSqm: z.number(),
      stepFree: z.boolean(),
      view: z.string().nullable(),
      fits: z.boolean(),
      fitNote: z.string().nullable(),
      left: z.number().nullable(),
      rates: z.array(rate()),
    }),
  ),
});

export const reviewShape = () => ({ id: z.string(), stayId: z.string(), author: z.string(), trip: z.string(), rating: z.number().describe("out of 10"), title: z.string(), body: z.string(), date: z.string() });

export const stayQuoteShape = () => ({
  quoteId: z.string().describe("give this to book_stay"),
  expiresAt: z.string(),
  stayId: z.string(),
  stayName: z.string(),
  roomId: z.string(),
  roomName: z.string(),
  ratePlan: z.enum(STAYS_PLAN_IDS),
  ratePlanName: z.string(),
  checkIn: z.string(),
  checkOut: z.string(),
  nights: z.number(),
  adults: z.number(),
  children: z.number(),
  pets: z.number(),
  extras: z.array(z.enum(STAYS_EXTRA_IDS)),
  price: z.object(priceShape()),
  total: z.number(),
  terms: z.string(),
  freeCancellationUntil: z.string().nullable(),
  extrasOffered: z.array(z.object({ id: z.enum(STAYS_EXTRA_IDS), label: z.string(), detail: z.string(), price: z.number(), per: z.string() })),
});

export const bookingShape = () => ({
  id: z.string().describe("the confirmation code"),
  status: z.enum(["confirmed", "cancelled", "completed"]),
  email: z.string(),
  guestName: z.string(),
  stayId: z.string(),
  stayName: z.string(),
  city: z.string(),
  neighbourhood: z.string(),
  roomId: z.string(),
  roomName: z.string(),
  ratePlan: z.enum(STAYS_PLAN_IDS),
  ratePlanName: z.string(),
  checkIn: z.string(),
  checkOut: z.string(),
  nights: z.number(),
  adults: z.number(),
  children: z.number(),
  pets: z.number(),
  extras: z.array(z.enum(STAYS_EXTRA_IDS)),
  promoCode: z.string().nullable(),
  member: z.boolean(),
  price: z.object(priceShape()),
  total: z.number(),
  changeFees: z.number(),
  refunded: z.number(),
  paidWith: z.string(),
  chargeIds: z.array(z.string()),
  createdAt: z.string(),
  changedAt: z.string().nullable(),
  cancelledAt: z.string().nullable(),
  cancellation: z.object({ rule: cancellation(), terms: z.string(), deadline: z.string().nullable(), canCancel: z.boolean(), refundNow: z.number(), keptNow: z.number(), tier: z.enum(["full", "first-night", "half", "none"]) }),
  canChange: z.boolean(),
  changeFeeNow: z.number(),
  checkInFrom: z.string(),
  checkOutUntil: z.string(),
});

export const changeQuoteShape = () => ({
  quoteId: z.string().describe("give this to change_booking"),
  expiresAt: z.string(),
  bookingId: z.string(),
  roomId: z.string(),
  roomName: z.string(),
  checkIn: z.string(),
  checkOut: z.string(),
  nights: z.number(),
  price: z.object(priceShape()),
  newTotal: z.number(),
  currentTotal: z.number(),
  difference: z.number().describe("the new total less the current one"),
  changeFee: z.number(),
  amountDue: z.number().describe("charged when positive, refunded when negative"),
  promoDropped: z.boolean(),
  terms: z.string(),
});
