import {
  averageNightly,
  cancelRefusal,
  cancellationDeadline,
  cancellationOutcome,
  cancellationTerms,
  changeRefusal,
  daysBetween,
  freeToCancel,
  partyRefusal,
  planOf,
  priceStay,
  reviewStats,
  roomOf,
  staysRoomsLeft,
  scoreWord,
  type StaysBookingStatus,
  type StaysCancellation,
  type StaysExtraId,
  type StaysGuest,
  type StaysInventory,
  type StaysPlanId,
  type StaysPrice,
  type StaysProperty,
  type StaysRequest,
  type StaysUplift,
} from "@benchme/scenarios";
import type { Catalog } from "../db/catalog.js";

/** What every door answers with: the same shapes through pages, REST and tools. Money is dollars with two decimals; dates are YYYY-MM-DD. */

/** The dates and party a property is looked at for. */
export interface StayAsk {
  checkIn: string;
  checkOut: string;
  adults: number;
  children: number;
  pets: number;
}

export interface RateView {
  ratePlan: StaysPlanId;
  name: string;
  breakfastIncluded: boolean;
  /** The plan's cancellation rule, and its terms in words for these dates. */
  cancellation: StaysCancellation;
  terms: string;
  /** The last day the stay can be cancelled for everything back; null when it never can, or no dates were given. */
  freeCancellationUntil: string | null;
  /** The room rate per night (the stay's average with dates; the base rate without). */
  nightly: number;
  /** Everything for the stay, taxes and fees in; null without dates. */
  total: number | null;
  /** The whole price, itemised; null without dates. */
  price: StaysPrice | null;
}

export interface RoomView {
  roomId: string;
  name: string;
  sleeps: number;
  maxAdults: number;
  beds: string;
  sizeSqm: number;
  stepFree: boolean;
  view: string | null;
  /** Whether the party fits, and why not when it does not. */
  fits: boolean;
  fitNote: string | null;
  /** Rooms of this type free on every night; null without dates. */
  left: number | null;
  rates: RateView[];
}

export interface StayView extends Omit<StaysProperty, "rooms"> {
  reviewScore: number;
  reviewCount: number;
  reviewWord: string;
  cityTaxPerAdultPerNight: number;
  /** The dates this view was priced for, or null: then rates are base rates and nothing is said about availability. */
  ask: (StayAsk & { nights: number }) | null;
  /** An event in the city during the dates, which is why they cost more. */
  event: { name: string; from: string; to: string } | null;
  rooms: RoomView[];
}

export function stayView(catalog: Catalog, property: StaysProperty, ask: StayAsk | null, inventory: StaysInventory, guest: StaysGuest, today: string, uplift: StaysUplift): StayView {
  const stats = reviewStats(catalog.reviews, property.id);
  const party = ask ?? { adults: 2, children: 0, pets: 0 };
  const rooms = property.rooms.map((room): RoomView => {
    const unfit = partyRefusal(property, room, party);
    const rates = room.plans.flatMap((planId): RateView[] => {
      const plan = planOf(property, planId);
      if (!plan) return [];
      const base = { ratePlan: planId, name: plan.name, breakfastIncluded: plan.breakfastPerAdult > 0, cancellation: plan.cancellation };
      if (!ask) {
        return [{ ...base, terms: termsWithoutDates(plan.cancellation), freeCancellationUntil: null, nightly: Math.round(room.baseNightly * (1 - plan.discountPct / 100)) + plan.breakfastPerAdult * party.adults, total: null, price: null }];
      }
      const request: StaysRequest = { stayId: property.id, roomId: room.id, ratePlan: planId, ...ask, extras: [] };
      const price = priceStay(catalog, request, guest, today, uplift);
      if (!price.ok) return [];
      return [{ ...base, terms: cancellationTerms(plan.cancellation, ask.checkIn), freeCancellationUntil: freeToCancel(plan.cancellation, ask.checkIn, today) ? cancellationDeadline(plan.cancellation, ask.checkIn) : null, nightly: averageNightly(price.value), total: price.value.total, price: price.value }];
    });
    return {
      roomId: room.id, name: room.name, sleeps: room.sleeps, maxAdults: room.maxAdults, beds: room.beds, sizeSqm: room.sizeSqm, stepFree: room.stepFree, view: room.view,
      fits: unfit === null, fitNote: unfit?.message ?? null, left: ask ? staysRoomsLeft(inventory, property.id, room.id, ask.checkIn, ask.checkOut) : null, rates,
    };
  });
  const { rooms: _rooms, ...rest } = property;
  const event = ask ? catalog.events.find((e) => e.city === property.city && e.from < ask.checkOut && ask.checkIn <= e.to) : undefined;
  return {
    ...rest,
    reviewScore: stats.score, reviewCount: stats.count, reviewWord: scoreWord(stats.score),
    cityTaxPerAdultPerNight: catalog.cityTaxes.find((t) => t.city === property.city)?.perAdultPerNight ?? 0,
    ask: ask ? { ...ask, nights: daysBetween(ask.checkIn, ask.checkOut) } : null,
    event: event ? { name: event.name, from: event.from, to: event.to } : null,
    rooms,
  };
}

/** A rule's terms before any dates are chosen: the same rule, said by its days and not by a date. */
export function termsWithoutDates(rule: StaysCancellation): string {
  if (rule.kind === "free-until") return `Free cancellation up to ${rule.days} day${rule.days === 1 ? "" : "s"} before check-in. After that, the first night is charged.`;
  if (rule.kind === "half-until") return `Cancel ${rule.days} days or more before check-in for half back. After that, nothing is refunded.`;
  return "Non-refundable: cancelling gives nothing back, and the dates and room cannot be changed.";
}

/** A booking as its row holds it. */
export interface BookingRow {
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
  member: boolean;
  status: StaysBookingStatus;
  price: StaysPrice;
  total: number;
  changeFees: number;
  refunded: number;
  paidWith: string;
  createdAt: string;
  changedAt: string | null;
  cancelledAt: string | null;
  chargeIds: string[];
}

/** A booking as every door answers it: the row, what it is of by name, and what its terms come to today. */
export interface BookingView extends BookingRow {
  stayName: string;
  city: string;
  neighbourhood: string;
  roomName: string;
  ratePlanName: string;
  nights: number;
  cancellation: {
    rule: StaysCancellation;
    terms: string;
    /** The last day the rule's better terms hold, and a change is free; null for terms with no such day. */
    deadline: string | null;
    /** Whether it can be cancelled now, and what that would give back and keep. */
    canCancel: boolean;
    refundNow: number;
    keptNow: number;
    tier: "full" | "first-night" | "half" | "none";
  };
  /** Whether its dates or room can be changed now, and what a change made now would cost on top of any difference. */
  canChange: boolean;
  changeFeeNow: number;
  checkInFrom: string;
  checkOutUntil: string;
}

export function bookingView(catalog: Catalog, row: BookingRow, today: string): BookingView {
  const property = catalog.properties.find((p) => p.id === row.stayId);
  const plan = property && planOf(property, row.ratePlan);
  const rule: StaysCancellation = plan?.cancellation ?? { kind: "non-refundable" };
  const outcome = cancellationOutcome(rule, row, today);
  const canCancel = cancelRefusal(row, today) === null;
  const deadline = cancellationDeadline(rule, row.checkIn);
  return {
    ...row,
    stayName: property?.name ?? row.stayId,
    city: property?.city ?? "",
    neighbourhood: property?.neighbourhood ?? "",
    roomName: (property && roomOf(property, row.roomId)?.name) ?? row.roomId,
    ratePlanName: plan?.name ?? row.ratePlan,
    nights: daysBetween(row.checkIn, row.checkOut),
    cancellation: { rule, terms: cancellationTerms(rule, row.checkIn), deadline, canCancel, refundNow: canCancel ? outcome.refund : 0, keptNow: canCancel ? outcome.kept : row.total, tier: canCancel ? outcome.tier : "none" },
    canChange: changeRefusal(row, rule, today) === null,
    changeFeeNow: deadline !== null && today <= deadline ? 0 : (property?.lateChangeFee ?? 0),
    checkInFrom: property?.checkInFrom ?? "",
    checkOutUntil: property?.checkOutUntil ?? "",
  };
}

/** A quote for a stay as the quote tool and the review page answer it. */
export interface StayQuoteView {
  quoteId: string;
  expiresAt: string;
  stayId: string;
  stayName: string;
  roomId: string;
  roomName: string;
  ratePlan: StaysPlanId;
  ratePlanName: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  adults: number;
  children: number;
  pets: number;
  extras: StaysExtraId[];
  price: StaysPrice;
  total: number;
  terms: string;
  freeCancellationUntil: string | null;
  /** Extras the property offers that are not in this quote, with what each would add: the site offers them, and adds none itself. */
  extrasOffered: { id: StaysExtraId; label: string; detail: string; price: number; per: string }[];
}

/** A quote for a change as the change tool and the change page answer it. */
export interface ChangeQuoteView {
  quoteId: string;
  expiresAt: string;
  bookingId: string;
  roomId: string;
  roomName: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  price: StaysPrice;
  newTotal: number;
  currentTotal: number;
  difference: number;
  changeFee: number;
  /** Charged when positive, refunded when negative. */
  amountDue: number;
  promoDropped: boolean;
  terms: string;
}
