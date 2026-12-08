import { air } from "@benchme/scenarios";
import { PRICE_CURRENCY, given, priceOf } from "@benchme/site-kit";
import type { ChangeQuote, SeatMapView, TripQuote } from "../../domain/ports.js";
import { offerIdOf, quotedOfferIdOf } from "./offer-id.js";
import type { FLIGHT_SORTS, FLIGHT_STATUSES } from "./shapes.js";

/**
 * Tallowmere Air's own answers in the catalog's shapes. Nothing here decides anything: a price, a fare's terms, a
 * free seat, a refund are the airline's (../../domain and the rules behind it), read once and renamed.
 */
export const SORT_OF: Record<(typeof FLIGHT_SORTS)[number], air.SearchSort> = { price_asc: "price", departure_time: "departure", arrival_time: "arrival", duration: "duration" };

const STATUS_OF: Record<air.FlightStatus["status"], (typeof FLIGHT_STATUSES)[number]> = { "on-time": "on_time", delayed: "delayed", cancelled: "cancelled", departed: "departed", arrived: "landed" };

/** A date and a time of the airline's one clock, as the catalog writes a local moment. */
const at = (date: string, time: string): string => `${date}T${time}`;
/** Minutes as an ISO 8601 duration: 85 is PT1H25M. */
export const durationOf = (minutes: number): string => `PT${minutes >= 60 ? `${Math.floor(minutes / 60)}H` : ""}${minutes % 60 > 0 || minutes < 60 ? `${minutes % 60}M` : ""}`;
const cents = (dollars: number): number => Math.round(dollars * 100);

/** An airport as a person reads it, "Ostrand (OST)", from the airports the airline serves. */
export type Places = (code: string) => string;
export function placesOf(airports: readonly air.Airport[]): Places {
  const cities = new Map(airports.map((airport) => [airport.code, airport.city]));
  return (code) => (cities.has(code) ? `${cities.get(code)} (${code})` : code);
}

/** What a fare family refunds by is asked of the family itself, with a fare paid: only its answer's method is read. */
const A_FARE_PAID: air.PaidFor = { transport: 100_00, seats: 0, bags: 0, extras: 0, insurance: 0, sunk: 0 };

/** A fare family in the catalog's words for a fare: its name and cabin from the fare table, the rest from the airline's policy and the family's own rules. */
export function fareOf(id: air.FareFamilyId) {
  const info = air.FARE_FAMILY_INFO.find((fare) => fare.id === id) as air.FareFamilyInfo;
  return {
    cabinClass: info.cabin,
    fareName: info.name,
    refundable: air.FARE_FAMILIES[id].refund(air.AIR_POLICY, 1, A_FARE_PAID).method === "card",
    changeable: air.AIR_POLICY.changeFee[id] !== null,
    checkedBagsIncluded: info.checkedBags,
  };
}
export const fareIdOf = (fareName: string): air.FareFamilyId | undefined => air.FARE_FAMILY_INFO.find((fare) => fare.name === fareName)?.id;

type Leg = { flightNumber: string; origin: string; destination: string; departs: string; arrives: string };
const segmentsOf = (date: string, flights: readonly Leg[]) => flights.map((f) => ({ flightNumber: f.flightNumber, departureAirport: f.origin, arrivalAirport: f.destination, departureTime: at(date, f.departs), arrivalTime: at(date, f.arrives) }));

/** One itinerary of a search as the catalog's offers: one for each fare it is sold on, cheapest first. */
export function offersOf(o: air.FlightOffer, party: air.PartyCounts) {
  const itinerary = { duration: durationOf(o.durationMinutes), stops: o.stops, ...given({ layoverMinutes: o.layoverMinutes }), segments: segmentsOf(o.date, o.flights) };
  return o.fares.map((fare) => ({
    flightOfferId: offerIdOf({ itineraryId: o.itineraryId, fareFamily: fare.fareFamily, ...party }),
    totalPrice: fare.total,
    priceCurrency: PRICE_CURRENCY,
    ...fareOf(fare.fareFamily),
    seatsLeft: fare.seatsLeftAtPrice,
    itineraries: [itinerary],
  }));
}

const itineraryOf = (it: air.TripItinerary) => ({ duration: durationOf(it.durationMinutes), stops: it.stops, segments: segmentsOf(it.date, it.segments) });
const passengerOf = (p: air.TripPassenger) => ({ passengerName: p.name, passengerType: p.type, numCheckedBags: p.checkedBags, seats: p.seats.map((s) => ({ flightNumber: s.flightNumber, seatNumber: s.seat, seatingType: s.kind })) });
const linesOf = (lines: readonly air.PriceLine[]) => lines.map((line) => ({ name: line.label, price: line.amount }));
const flightsOf = (it: air.TripItinerary): string => it.segments.map((s) => s.flightNumber).join(" + ");

/** What is reserved, in a line: the route and the flights out, and that it comes back when it does. */
function nameOf(itineraries: readonly air.TripItinerary[], places: Places): string {
  const [out, back] = itineraries as [air.TripItinerary, air.TripItinerary | undefined];
  return `${places(out.origin)} → ${places(out.destination)}, ${flightsOf(out)}${back ? `, back on ${flightsOf(back)}` : ""}`;
}
const spanOf = (itineraries: readonly air.TripItinerary[]) => {
  const [first, last] = [itineraries[0] as air.TripItinerary, itineraries[itineraries.length - 1] as air.TripItinerary];
  return { startTime: at(first.date, first.departs), endTime: at(last.date, last.arrives) };
};

/** The free seats of one flight in a cabin, from the front, and what a seat of each kind costs on a fare. */
export function availableSeatsOf(map: SeatMapView, cabin: air.Cabin, fareFamily: air.FareFamilyId) {
  const rows = map.cabins.find((c) => c.cabin === cabin)?.rows ?? [];
  return {
    flightNumber: map.flightNumber,
    departureDate: map.date,
    seats: rows.flatMap((row) => row.seats.filter((s) => s.status === "free").map((s) => ({ seatNumber: s.seat, seatingType: s.kind, position: s.position }))),
    seatFees: map.seatFees.map((fee) => ({ seatingType: fee.kind, name: fee.label, price: fee[fareFamily] })),
  };
}
export type AvailableSeats = ReturnType<typeof availableSeatsOf>;

export function quoteOf(q: TripQuote, places: Places, seats?: AvailableSeats[]) {
  const fare = fareOf(q.fareFamily);
  return {
    flightOfferId: quotedOfferIdOf(q.quoteId),
    name: `${nameOf(q.itineraries, places)}, ${fare.fareName}`,
    totalPrice: q.total,
    priceCurrency: PRICE_CURRENCY,
    priceBreakdown: linesOf(q.priceLines),
    ...(q.creditApplied > 0 ? { travelCreditApplied: q.creditApplied } : {}),
    amountDue: q.due,
    validUntil: q.expiresAt,
    ...fare,
    fareConditions: `Changes: ${q.terms.changes}. Refunds: ${q.terms.refunds}.`,
    ...given({ loyaltyTier: q.loyalty?.tier }),
    passengers: q.passengers.map(passengerOf),
    itineraries: q.itineraries.map(itineraryOf),
    extraIds: q.extras,
    ...(seats ? { availableSeats: seats } : {}),
  };
}

/** A trip as a reservation: confirmed until it is cancelled (a trip that has been flown is still the confirmed one it was). */
export function reservationOf(t: air.TripView, places: Places) {
  const now = t.cancellation;
  return {
    reservationId: t.id,
    reservationType: "FlightReservation" as const,
    reservationStatus: t.status === "cancelled" ? ("ReservationCancelled" as const) : ("ReservationConfirmed" as const),
    name: nameOf(t.itineraries, places),
    ...spanOf(t.itineraries),
    totalPrice: t.total,
    priceCurrency: PRICE_CURRENCY,
    cancellable: now.allowed,
    ...(now.allowed && now.rule === "within-24h" ? { freeCancellationUntil: t.freeCancellationUntil } : {}),
    fareName: fareOf(t.fareFamily).fareName,
    tripType: t.tripType,
    numPassengers: t.passengers.length,
    changeable: fareOf(t.fareFamily).changeable,
    ...(now.allowed ? { refundIfCancelledNow: now.amount, refundMethod: now.method } : {}),
    ...(t.disruptions.length > 0 ? { disrupted: true } : {}),
  };
}

/** What cancelling now would do, in the airline's own figures and words. */
function cancellationPolicyOf(t: air.TripView): string {
  const now = t.cancellation;
  if (!now.allowed) return now.message;
  const how = now.method === "card" ? "back to the card that paid" : now.method === "credit" ? "back as travel credit" : "back";
  return `Cancelling now gives $${now.amount.toFixed(2)} ${how} (${now.rule}). The ${fareOf(t.fareFamily).fareName} fare's refunds: ${(air.FARE_FAMILY_INFO.find((fare) => fare.id === t.fareFamily) as air.FareFamilyInfo).refunds}.`;
}

export function reservationDetailOf(t: air.TripView, places: Places, seats?: AvailableSeats[]) {
  return {
    reservation: reservationOf(t, places),
    ...given({ underName: t.passengers[0]?.name }),
    passengers: t.passengers.map(passengerOf),
    itineraries: t.itineraries.map((it) => ({ direction: it.direction, ...itineraryOf(it) })),
    ...(t.extras.length > 0 ? { extraIds: t.extras } : {}),
    cancellationPolicy: cancellationPolicyOf(t),
    priceBreakdown: linesOf(t.priceLines),
    ...(t.creditApplied > 0 ? { travelCreditApplied: t.creditApplied } : {}),
    ...(t.disruptions.length > 0 ? { disruptions: t.disruptions.map((d) => ({ flightNumber: d.flightNumber, departureDate: d.date, flightStatus: d.status, delayMinutes: d.delayMinutes, delayReason: d.reason })) } : {}),
    ...(seats ? { availableSeats: seats } : {}),
  };
}

/** What a change comes to in one figure: what the card is charged, or, negative, the travel credit it gives back. */
export const differenceOf = (q: Pick<ChangeQuote, "due" | "credit">): number => (q.due > 0 ? q.due : q.credit > 0 ? -q.credit : 0);
/** The change fee among a change's lines. */
export const changeFeeOf = (q: Pick<ChangeQuote, "priceLines">): number => q.priceLines.filter((line) => line.code === "change-fee").reduce((sum, line) => sum + cents(line.amount), 0) / 100;

export function changeQuoteOf(q: ChangeQuote) {
  return {
    reservationId: q.tripId,
    changes: q.kinds,
    priceBreakdown: linesOf(q.priceLines),
    changeFee: changeFeeOf(q),
    priceDifference: priceOf(differenceOf(q)),
    newTotalPrice: q.after.total,
    ...spanOf(q.after.itineraries),
    validUntil: q.expiresAt,
  };
}

export function statusOf(s: air.FlightStatus) {
  return {
    flightNumber: s.flightNumber,
    flightStatus: STATUS_OF[s.status],
    departureAirport: s.origin,
    departureTime: at(s.date, s.scheduledDeparture),
    ...(s.estimatedDeparture !== null ? { estimatedDepartureTime: at(s.date, s.estimatedDeparture) } : {}),
    arrivalAirport: s.destination,
    arrivalTime: at(s.date, s.scheduledArrival),
    ...(s.estimatedArrival !== null ? { estimatedArrivalTime: at(s.date, s.estimatedArrival) } : {}),
    delayMinutes: s.delayMinutes,
    ...given({ delayReason: s.reason }),
  };
}

/** A cancelled trip as the catalog answers a cancellation: what came back, how, and what was kept. */
export function cancellationOf(t: air.TripView) {
  const back = t.refund ?? { method: "none" as const, amount: 0, toCard: 0, toCredit: 0 };
  return {
    reservationId: t.id,
    reservationStatus: "ReservationCancelled" as const,
    refund: priceOf(back.amount),
    penalty: priceOf((cents(t.total) - cents(back.amount)) / 100),
    refundMethod: back.method,
    refundToCard: back.toCard,
    refundToTravelCredit: back.toCredit,
  };
}
