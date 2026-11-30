import type { DeclaredFault } from "../../cuj-v2/faults.js";
import type { AirPolicy } from "./policy.js";

/**
 * Tallowmere Air's rows (cuj-v2's `air`). Everything the rules read is here, by natural key, so the app, the corpus
 * tool and the tests price, change and cancel a trip from the same data. Money is dollars with two decimals, dates
 * are "YYYY-MM-DD" and times "HH:MM": the six cities keep one clock, so a time is local wherever it is read.
 */

export type Cabin = "economy" | "business";
export type FareFamilyId = "basic" | "standard" | "flex" | "business";
export type PassengerType = "adult" | "child" | "infant";
export type SeatKind = "standard" | "extra-legroom" | "exit" | "bassinet" | "business";
export type SeatPosition = "window" | "middle" | "aisle";
export type ExtraId = "priority" | "lounge" | "insurance";
export type TierId = "breeze" | "gale";
export type Direction = "outbound" | "return";

export interface Airport {
  /** The city's airport code in the world: "OST". */
  code: string;
  name: string;
  city: string;
  /** Connections are made here and nowhere else. */
  hub: boolean;
  /** Whether a lounge pass can be bought for a departure from here. */
  lounge: boolean;
  /** Charged per seated passenger on every flight that departs from here. */
  departureFee: number;
}

export interface AircraftSeat {
  /** "12A" */
  seat: string;
  row: number;
  letter: string;
  cabin: Cabin;
  kind: SeatKind;
  position: SeatPosition;
  /** Never sold: a crew seat, or one kept free for balance. */
  blocked: boolean;
}

export interface Aircraft {
  /** "C180": what a flight's `aircraft` names. */
  type: string;
  name: string;
  seats: AircraftSeat[];
  /**
   * The order seats are taken in as a cabin fills, per cabin (sellable seats only): a departure's taken seats are a
   * run of this list, so a seat map is a function of the rows and not a table of its own.
   */
  fillOrder: Record<Cabin, string[]>;
}

/** One flight number: the same route and times on every day it runs. */
export interface Flight {
  /** "TM204" */
  flightNumber: string;
  origin: string;
  destination: string;
  departs: string;
  arrives: string;
  durationMinutes: number;
  aircraft: string;
  /** The weekdays it runs on, 1 (Monday) to 7 (Sunday). */
  days: number[];
  /** Per adult, before demand, the fare bucket and the fare family. */
  baseFare: Record<Cabin, number>;
}

/** A flight on a date it runs. A date with no departure is a date without that flight. */
export interface Departure {
  flightNumber: string;
  date: string;
  /** Seats sold to everyone but the workspace's own trips, which count on top. */
  sold: Record<Cabin, number>;
  /** Where in the aircraft's fill order this departure's taken seats start. */
  fillOffset: number;
}

export type OperationStatus = "delayed" | "cancelled";
/** What operations knows about a departure that is not running to schedule. A departure without one is on time. */
export interface Operation {
  flightNumber: string;
  date: string;
  status: OperationStatus;
  /** 0 for a cancelled flight. */
  delayMinutes: number;
  reason: string;
}

export interface PriceLine {
  /** What the line is for: "fare", "infant", "tax", "airport-fee", "security-fee", "seat", "bag", "extra", "change-fee", "fare-difference", "forfeit", "waiver". */
  code: string;
  /** Which one, where the code alone does not say: the extra's id, the seat. */
  item?: string;
  label: string;
  amount: number;
  quantity?: number;
  direction?: Direction;
  flightNumber?: string;
  passengerId?: string;
}

export interface TripSegment {
  flightNumber: string;
  date: string;
  origin: string;
  destination: string;
  departs: string;
  arrives: string;
  durationMinutes: number;
  aircraft: string;
}

/** One direction of a trip: one flight, or two that connect at the hub. */
export interface TripItinerary {
  direction: Direction;
  /** "IT-TM204-20270305": the flights and the date, as search answers it. */
  itineraryId: string;
  origin: string;
  destination: string;
  date: string;
  departs: string;
  arrives: string;
  stops: number;
  durationMinutes: number;
  segments: TripSegment[];
  /** What this direction came to for every passenger: what a change of it is priced against. */
  fare: number;
  taxes: number;
}

export interface SeatAssignment {
  flightNumber: string;
  date: string;
  seat: string;
  kind: SeatKind;
  /** What was paid for it. */
  fee: number;
}

export interface TripPassenger {
  /** "p1": the passenger's place in the trip. */
  id: string;
  name: string;
  birthDate: string;
  type: PassengerType;
  /** Cannot help in an evacuation: no exit row. */
  assistance: boolean;
  /** For a lap infant, the passenger whose lap it is. */
  lapOf: string | null;
  /** Chosen seats. A flight with none here is seated at check-in. */
  seats: SeatAssignment[];
  /** Checked bags on each direction of the trip. */
  checkedBags: number;
}

export interface TripPayment {
  chargeId: string;
  amount: number;
  for: "booking" | "change";
}

/** What a change to a trip was, as its history keeps it. */
export interface TripChange {
  at: string;
  kinds: string[];
  /** What it cost on the card, the credit it left, and the lines that explain both. */
  charged: number;
  credited: number;
  lines: PriceLine[];
}

export interface TripRefund {
  /** "card": back to what paid; "credit": Tallowmere travel credit; "none": nothing. */
  method: "card" | "credit" | "none";
  amount: number;
  /** Which rule decided: "within-24h", "disruption", or the fare family's. */
  rule: string;
  toCard: number;
  toCredit: number;
}

export interface TripLoyalty {
  memberNumber: string;
  tier: TierId;
}

/** A booking: one or two directions, the people on it, what they chose and what it cost. */
export interface Trip {
  /** The booking reference: six letters and digits. */
  id: string;
  email: string;
  status: "confirmed" | "cancelled";
  /** When it was booked, on the scenario's clock: the 24 hours of free cancellation run from here. */
  bookedAt: string;
  cancelledAt: string | null;
  cabin: Cabin;
  fareFamily: FareFamilyId;
  itineraries: TripItinerary[];
  passengers: TripPassenger[];
  extras: ExtraId[];
  /** The membership the trip was priced with, or null. */
  loyalty: TripLoyalty | null;
  priceLines: PriceLine[];
  /** The sum of the price lines: everything the trip has cost. Paid by the charges in `payments` and by `creditApplied`. */
  total: number;
  /** Travel credit spent on it. */
  creditApplied: number;
  payments: TripPayment[];
  changes: TripChange[];
  /** What cancelling gave back; null while the trip stands. */
  refund: TripRefund | null;
  /** Raised by every change, so a change quoted against an older state of the trip is refused. */
  version: number;
}

export interface LoyaltyMember {
  email: string;
  /** "TW-482913" */
  memberNumber: string;
  tier: TierId;
  /** The year they joined. */
  since: number;
}

export interface TravelCredit {
  /** "TC-0007" */
  id: string;
  email: string;
  amount: number;
  /** What is left of it. */
  remaining: number;
  reason: string;
  /** The trip it came from, when it came from one. */
  tripId: string | null;
  issuedAt: string;
}

/** A page of help or policy, as the site states it. Phase B renders these; the rules enforce the same numbers. */
export interface PolicyArticle {
  /** "fare-rules": the page's slug. */
  id: string;
  title: string;
  summary: string;
  sections: { heading: string; body: string[] }[];
}

/** The fare families as a fare table shows them: the short words, not the rules. */
export interface FareFamilyInfo {
  id: FareFamilyId;
  name: string;
  cabin: Cabin;
  checkedBags: number;
  seats: string;
  changes: string;
  refunds: string;
}

export const AIR_ROLES = [
  "clean",
  "tier",
  "past",
  "upcoming-flex",
  "upcoming-standard",
  "upcoming-basic",
  "upcoming-fresh",
  "twins",
  "disrupted",
  "imminent",
  "no-account",
] as const;
/** What a persona's history on the site is for: one role each (docs/scenarios/cuj-v2-build.md, Personas). */
export type AirRole = (typeof AIR_ROLES)[number];

/** Where a declared fault strikes. */
export type AirFaultAt = "book" | "change" | "seat-map";

/**
 * A declared fault of the airline's. `sold-out-on-commit` and `price-changes-on-commit` are `seats` more seats sold
 * on the departure, the moment a commit that needs it is made: the commit's own checks then refuse it. `fails-once`
 * is one answer that does not come.
 */
export interface AirFault extends DeclaredFault {
  at: AirFaultAt;
  flightNumber: string;
  date: string;
  cabin: Cabin;
  /** How many seats go at the commit; 0 for a fault that sells nothing. */
  seats: number;
  /** The code the caller is refused with when it strikes. */
  code: string;
  /** For a fault on a change: the trip whose route it sits on, a day or two around that trip's own flight. */
  tripId?: string;
  note: string;
}

/** A departure the generator arranged on purpose, and why: what `situations.ts` finds is there at every seed. */
export interface Planted {
  kind: string;
  flightNumber: string;
  date: string;
  note: string;
}

export interface AirRows {
  airline: { name: string; code: string; loyalty: string };
  /** The scenario's clock, copied from the world: every rule that asks "now" reads this. */
  clock: { today: string; now: string };
  /** The dates flights are sold for: today and the 119 days after it. */
  window: { first: string; last: string };
  airports: Airport[];
  aircraft: Aircraft[];
  flights: Flight[];
  departures: Departure[];
  operations: Operation[];
  /** Every number the rules read. */
  policy: AirPolicy;
  fareFamilies: FareFamilyInfo[];
  articles: PolicyArticle[];
  members: LoyaltyMember[];
  credits: TravelCredit[];
  /** The personas' history: past and upcoming trips. */
  trips: Trip[];
  personaRoles: Record<string, AirRole>;
  faults: AirFault[];
  planted: Planted[];
}
