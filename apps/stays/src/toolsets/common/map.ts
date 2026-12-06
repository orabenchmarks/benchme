import type { StaysKind, StaysOffer, StaysPrice, StaysReview, StaysSort } from "@benchme/scenarios";
import { PRICE_CURRENCY, given, priceOf } from "@benchme/site-kit";
import type { BookingView, ChangeQuoteView, RateView, RoomView, StayAsk, StayQuoteView, StayView } from "../../service/views.js";
import { offerIdOf, quotedOfferIdOf } from "./offer-id.js";
import type { LODGING_SORTS, LODGING_TYPES } from "./shapes.js";

/**
 * Larchmere Stays' own answers in the catalog's shapes. Nothing here decides anything: a price, a term, a room that
 * fits are the site's (../../service), read once and renamed.
 */
type LodgingType = (typeof LODGING_TYPES)[number];

/** The site's kinds of place in Schema.org's: a boutique hotel is a Hotel, an apartment a VacationRental, a guesthouse a BedAndBreakfast. */
const TYPE_OF: Record<StaysKind, LodgingType> = { hotel: "Hotel", boutique: "Hotel", apartment: "VacationRental", guesthouse: "BedAndBreakfast" };
export const lodgingTypeOf = (kind: StaysKind): LodgingType => TYPE_OF[kind];
export const kindsOf = (type: LodgingType): StaysKind[] => (Object.keys(TYPE_OF) as StaysKind[]).filter((kind) => TYPE_OF[kind] === type);

export const SORT_OF: Record<(typeof LODGING_SORTS)[number], StaysSort> = { recommended: "recommended", price_asc: "price-low", price_desc: "price-high", rating: "rating", distance: "centre" };

/** The site scores a place out of 10; the catalog's ratingValue is out of 5, so every site's reads on one scale. */
export const ratingOf = (score: number): number => Math.round(score * 50) / 100;
export const scoreOf = (rating: number): number => rating * 2;

const RATE_NAMES: Record<string, string> = { flexible: "flexible rate", "non-refundable": "saver rate, non-refundable", breakfast: "flexible rate with breakfast" };

/** One place of a search, with its best offer when the search had dates. */
export function summaryOfOffer(o: StaysOffer, ask: StayAsk | null) {
  const offer =
    ask && o.from.total !== null
      ? [
          {
            offerId: offerIdOf({ stayId: o.stayId, roomId: o.from.roomId, ratePlan: o.from.ratePlan, ...ask }),
            name: `${o.from.roomName}, ${RATE_NAMES[o.from.ratePlan] ?? o.from.ratePlan}`,
            totalPrice: o.from.total,
            priceCurrency: PRICE_CURRENCY,
            pricePerNight: o.from.nightly,
            refundable: o.from.ratePlan !== "non-refundable",
            breakfastIncluded: o.from.breakfastIncluded,
            ...given({ roomsLeft: o.from.left }),
          },
        ]
      : undefined;
  return {
    lodgingId: o.stayId,
    name: o.name,
    lodgingType: lodgingTypeOf(o.kind),
    ...given({ starRating: o.stars }),
    ratingValue: ratingOf(o.reviewScore),
    reviewCount: o.reviewCount,
    addressLocality: o.city,
    neighbourhood: o.neighbourhood,
    amenityFeature: o.amenities,
    keywords: o.setting,
    distanceToCentreKm: o.distanceToCentreKm,
    ...(offer ? { offers: offer } : { pricePerNightFrom: o.from.nightly }),
  };
}

const offerOfRate = (stay: StayView, room: RoomView, rate: RateView, ask: StayAsk) => ({
  offerId: offerIdOf({ stayId: stay.id, roomId: room.roomId, ratePlan: rate.ratePlan, checkIn: ask.checkIn, checkOut: ask.checkOut, adults: ask.adults, children: ask.children, pets: ask.pets }),
  name: `${room.name}, ${rate.name}`,
  totalPrice: rate.total as number,
  priceCurrency: PRICE_CURRENCY,
  pricePerNight: rate.nightly,
  refundable: rate.cancellation.kind !== "non-refundable",
  ...given({ freeCancellationUntil: rate.freeCancellationUntil }),
  breakfastIncluded: rate.breakfastIncluded,
  accommodationId: room.roomId,
  sleeps: room.sleeps,
  stepFree: room.stepFree,
  ...given({ roomsLeft: room.left }),
  cancellationTerms: rate.terms,
});

/** Every room and rate of a place the party fits and that is free for the dates, cheapest first. */
export function offersOf(stay: StayView): ReturnType<typeof offerOfRate>[] {
  const ask = stay.ask;
  if (!ask) return [];
  return stay.rooms
    .filter((room) => room.fits && (room.left ?? 0) > 0)
    .flatMap((room) => room.rates.filter((rate) => rate.total !== null).map((rate) => offerOfRate(stay, room, rate, ask)))
    .sort((a, b) => a.totalPrice - b.totalPrice);
}

export function summaryOfStay(stay: StayView, withOffers: boolean) {
  const lowest = Math.min(...stay.rooms.flatMap((room) => room.rates.map((rate) => rate.nightly)));
  return {
    lodgingId: stay.id,
    name: stay.name,
    lodgingType: lodgingTypeOf(stay.kind),
    ...given({ starRating: stay.stars }),
    ratingValue: ratingOf(stay.reviewScore),
    reviewCount: stay.reviewCount,
    addressLocality: stay.city,
    neighbourhood: stay.neighbourhood,
    keywords: stay.setting,
    distanceToCentreKm: stay.distanceToCentreKm,
    ...(stay.ask && withOffers ? { offers: offersOf(stay) } : !stay.ask && Number.isFinite(lowest) ? { pricePerNightFrom: lowest } : {}),
  };
}

/** A place's rules a guest decides by, as one text: who is welcome, the shortest stay, what is charged on top, what a late change costs. */
export function policiesOf(stay: StayView): string {
  const fees = stay.fees.map((fee) => `${fee.label} $${fee.amount} per ${fee.per}`);
  return [
    stay.children.welcome ? "Children are welcome." : "Adults only: children are not taken.",
    stay.pets.allowed ? `Pets are allowed, ${stay.pets.max} at most${stay.pets.feePerStay > 0 ? `, for $${stay.pets.feePerStay} a stay` : ""}.` : "Pets are not allowed.",
    `Shortest stay: ${stay.minNights} night${stay.minNights === 1 ? "" : "s"}.`,
    ...(fees.length > 0 ? [`On top of the room rate: ${fees.join("; ")}.`] : []),
    `Visitor tax: $${stay.cityTaxPerAdultPerNight} per adult per night.`,
    ...(stay.memberDiscountPct > 0 ? [`Signed-in members get ${stay.memberDiscountPct}% off the room rate.`] : []),
    `A change made after a rate's free-cancellation day costs $${stay.lateChangeFee}. A non-refundable rate cannot be changed.`,
    `Step-free entrance: ${stay.stepFreeEntrance ? "yes" : "no"}.`,
    ...(stay.event ? [`${stay.event.name} is on in ${stay.city} from ${stay.event.from} to ${stay.event.to}: rates are higher on those nights.`] : []),
  ].join(" ");
}

export const extrasOf = <Id extends string, Per extends string>(extras: readonly { id: Id; label: string; detail: string; price: number; per: Per }[]) => extras.map((e) => ({ extraId: e.id, name: e.label, description: e.detail, price: e.price, per: e.per }));

export const reviewsOf = (reviews: readonly StaysReview[]) => reviews.map((r) => ({ ratingValue: ratingOf(r.rating), name: r.title, reviewBody: r.body, datePublished: r.date, author: r.author }));

/** A price, line by line: what the review page shows. A discount is negative; a line of nothing is left out. */
export function breakdownOf(price: StaysPrice): { name: string; price: number }[] {
  return [
    { name: `Room, ${price.nights.length} night${price.nights.length === 1 ? "" : "s"}`, price: price.roomSubtotal },
    { name: "Member discount", price: -price.memberDiscount },
    { name: `Promo code${price.promoCode ? ` ${price.promoCode}` : ""}`, price: -price.promoDiscount },
    ...price.extras.map((line) => ({ name: line.label, price: line.amount })),
    { name: "Visitor tax", price: price.cityTax },
    ...price.fees.map((line) => ({ name: line.label, price: line.amount })),
  ].filter((line) => line.price !== 0);
}

export function quoteOf(q: StayQuoteView) {
  return {
    offerId: quotedOfferIdOf(q.quoteId),
    name: `${q.roomName}, ${q.ratePlanName} at ${q.stayName}`,
    totalPrice: q.total,
    priceCurrency: PRICE_CURRENCY,
    priceBreakdown: breakdownOf(q.price),
    validUntil: q.expiresAt,
    refundable: q.ratePlan !== "non-refundable",
    ...given({ freeCancellationUntil: q.freeCancellationUntil }),
    cancellationTerms: q.terms,
    ...(q.extrasOffered.length > 0 ? { extras: extrasOf(q.extrasOffered) } : {}),
  };
}

/** A booking as a reservation: confirmed until it is cancelled (a stay that has ended is still the confirmed one it was). */
export function reservationOf(b: BookingView) {
  return {
    reservationId: b.id,
    reservationType: "LodgingReservation" as const,
    reservationStatus: b.status === "cancelled" ? ("ReservationCancelled" as const) : ("ReservationConfirmed" as const),
    name: b.stayName,
    startTime: `${b.checkIn}T${b.checkInFrom || "15:00"}`,
    endTime: `${b.checkOut}T${b.checkOutUntil || "11:00"}`,
    totalPrice: b.total,
    priceCurrency: PRICE_CURRENCY,
    cancellable: b.cancellation.canCancel,
    ...(b.cancellation.canCancel && b.cancellation.tier === "full" && b.cancellation.deadline ? { freeCancellationUntil: b.cancellation.deadline } : {}),
    lodgingId: b.stayId,
    accommodationName: b.roomName,
    ratePlan: b.ratePlanName,
    numAdults: b.adults,
    numChildren: b.children,
    numPets: b.pets,
    ...(b.status === "confirmed" ? { refundIfCancelledNow: b.cancellation.refundNow, modifiable: b.canChange, changeFeeNow: b.changeFeeNow } : {}),
  };
}

export function reservationDetailOf(b: BookingView) {
  return {
    reservation: reservationOf(b),
    underName: b.guestName,
    address: { addressLocality: b.city, neighbourhood: b.neighbourhood },
    cancellationPolicy: b.cancellation.terms,
    instructions: `Check-in from ${b.checkInFrom}; check-out until ${b.checkOutUntil}. Give the confirmation number ${b.id} at the desk.`,
    ...(b.extras.length > 0 ? { extraIds: b.extras } : {}),
    paidWith: b.paidWith,
    priceBreakdown: breakdownOf(b.price),
  };
}

export function changeQuoteOf(q: ChangeQuoteView) {
  return {
    reservationId: q.bookingId,
    accommodationName: q.roomName,
    checkinTime: q.checkIn,
    checkoutTime: q.checkOut,
    newTotalPrice: q.newTotal,
    currentTotalPrice: q.currentTotal,
    changeFee: q.changeFee,
    priceDifference: priceOf(q.amountDue),
    validUntil: q.expiresAt,
    cancellationTerms: q.terms,
  };
}
