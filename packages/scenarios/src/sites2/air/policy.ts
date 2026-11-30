import type { Cabin, ExtraId, FareFamilyId, FareFamilyInfo, SeatKind, TierId } from "./types.js";

/**
 * Every number Tallowmere Air's rules read, in one place. The rows carry it (`rows.policy`), the policy pages state
 * it (./content.ts writes them from it) and the rules enforce it, so the three cannot disagree. It is the same at
 * every seed: a seed moves the schedule, the loads and the people, never what the airline charges or allows.
 */
export interface AirPolicy {
  /** Most passengers on one booking, lap infants included. Ten or more is a group, booked by phone. */
  maxPassengers: number;
  /** Under this age a passenger pays the infant fee and sits on a lap. */
  childMinAge: number;
  /** From this age a passenger pays the adult fare. */
  adultMinAge: number;
  /** Anyone younger must travel with someone this old: an unaccompanied minor is not booked online. Also the age for an exit row. */
  accompanyingAge: number;
  /** Off the adult fare, for a child. Taxes and fees are not discounted. */
  childDiscount: number;
  /** Per lap infant, per flight. */
  infantFee: number;
  /** Of the fare, per seated passenger, per flight. */
  taxRate: number;
  /** Per seated passenger, per flight. */
  securityFee: number;
  minConnectionMinutes: number;
  maxConnectionMinutes: number;
  /** Booking closes this long before a flight leaves. */
  bookingClosesMinutes: number;
  /** No change or cancellation online inside this long before the flight leaves. */
  changeCutoffMinutes: number;
  /** Counted from when the trip was booked: cancelling inside it refunds everything, whatever the fare. */
  freeCancellationHours: number;
  /** A delay this long (or a cancellation) is a disruption: free rebooking or a full refund, whatever the fare. */
  badDelayMinutes: number;
  /** A disrupted direction is rebooked free onto a flight leaving up to this many days after the original date. */
  disruptionRebookDays: number;
  /** A cabin's seats in the order they sell, cheapest first: each bucket's share of the cabin and what it does to the fare. */
  buckets: Record<Cabin, { share: number; multiplier: number }[]>;
  /** What a date and a departure time do to the fare. `weekday` is indexed 1 (Monday) to 7 (Sunday). */
  demand: { weekday: number[]; bands: { from: string; factor: number }[] };
  /** Added to the adult fare, per flight. */
  familyMarkup: Record<FareFamilyId, number>;
  /** Per seated passenger, per direction changed; null where the fare cannot be changed. */
  changeFee: Record<FareFamilyId, number | null>;
  /** Kept per seated passenger when a Standard trip is cancelled for credit. */
  cancellationFee: number;
  includedBags: Record<FareFamilyId, number>;
  maxCheckedBags: number;
  /** By bag (first, second, third), per passenger, per direction. */
  bagFees: { atBooking: number[]; later: number[] };
  /** Per seat, per flight. A kind a family does not list is free on it. */
  seatFees: Record<FareFamilyId, Partial<Record<SeatKind, number>>>;
  extras: Record<ExtraId, { name: string; price: number; per: "direction" | "trip"; bookingOnly: boolean; includedIn: FareFamilyId[] }>;
  tiers: Record<TierId, { name: string; freeFirstBag: boolean; freeStandardSeats: boolean }>;
  /** A name may be corrected by this many characters, free. More than that is another person. */
  nameCorrectionMaxEdits: number;
}

export const AIR_POLICY: AirPolicy = {
  maxPassengers: 9,
  childMinAge: 2,
  adultMinAge: 12,
  accompanyingAge: 16,
  childDiscount: 0.25,
  infantFee: 25,
  taxRate: 0.08,
  securityFee: 5.6,
  minConnectionMinutes: 45,
  maxConnectionMinutes: 240,
  bookingClosesMinutes: 60,
  changeCutoffMinutes: 120,
  freeCancellationHours: 24,
  badDelayMinutes: 180,
  disruptionRebookDays: 3,
  buckets: {
    economy: [
      { share: 0.3, multiplier: 1 },
      { share: 0.25, multiplier: 1.18 },
      { share: 0.25, multiplier: 1.42 },
      { share: 0.2, multiplier: 1.75 },
    ],
    business: [
      { share: 0.5, multiplier: 1 },
      { share: 0.5, multiplier: 1.35 },
    ],
  },
  demand: {
    weekday: [0, 1, 0.9, 0.92, 1.04, 1.22, 0.88, 1.18],
    bands: [
      { from: "00:00", factor: 0.9 },
      { from: "07:30", factor: 1.15 },
      { from: "09:30", factor: 0.95 },
      { from: "16:30", factor: 1.15 },
      { from: "19:30", factor: 0.85 },
    ],
  },
  familyMarkup: { basic: 0, standard: 32, flex: 85, business: 0 },
  changeFee: { basic: null, standard: 50, flex: 0, business: 0 },
  cancellationFee: 60,
  includedBags: { basic: 0, standard: 1, flex: 2, business: 2 },
  maxCheckedBags: 3,
  bagFees: { atBooking: [38, 50, 80], later: [48, 60, 95] },
  seatFees: {
    basic: { standard: 14, bassinet: 14, "extra-legroom": 32, exit: 32 },
    standard: { "extra-legroom": 24, exit: 24 },
    flex: {},
    business: {},
  },
  extras: {
    priority: { name: "Priority boarding", price: 12, per: "direction", bookingOnly: false, includedIn: ["flex", "business"] },
    lounge: { name: "Lounge pass", price: 39, per: "direction", bookingOnly: false, includedIn: ["business"] },
    insurance: { name: "Travel insurance", price: 24, per: "trip", bookingOnly: true, includedIn: [] },
  },
  tiers: {
    breeze: { name: "Breeze", freeFirstBag: false, freeStandardSeats: false },
    gale: { name: "Gale", freeFirstBag: true, freeStandardSeats: true },
  },
  nameCorrectionMaxEdits: 3,
};

/** The fare table's short words: what a page shows beside each fare. The rules behind them are the fare rules page's. */
export const FARE_FAMILY_INFO: readonly FareFamilyInfo[] = [
  { id: "basic", name: "Basic", cabin: "economy", checkedBags: 0, seats: "Assigned at check-in, or chosen for a fee", changes: "Not allowed", refunds: "Non-refundable" },
  { id: "standard", name: "Standard", cabin: "economy", checkedBags: 1, seats: "Standard seats free", changes: "For a fee, plus any fare difference", refunds: "Travel credit, less a fee" },
  { id: "flex", name: "Flex", cabin: "economy", checkedBags: 2, seats: "Any seat free", changes: "Free; a fare difference may apply", refunds: "Refundable" },
  { id: "business", name: "Business", cabin: "business", checkedBags: 2, seats: "Any Business seat free", changes: "Free; a fare difference may apply", refunds: "Refundable" },
];

export const AIRLINE = { name: "Tallowmere Air", code: "TM", loyalty: "Tallowmere Tailwind" } as const;
