import type { DeclaredFault } from "../../cuj-v2/faults.js";

/**
 * Orrowen (apps/tickets): cinema and live-event ticketing in the six cities.
 * These are its rows: natural keys, no database ids, money in dollars with two
 * decimals, dates "YYYY-MM-DD" and times "HH:MM" local to the venue. The rules
 * that read them are in ./rules.ts; nothing here is computed.
 */

export const TICKETS_EVENT_KINDS = ["film", "concert", "theatre", "comedy", "family"] as const;
export type TicketsEventKind = (typeof TICKETS_EVENT_KINDS)[number];

/** How a showing is presented. A film is 2D, 3D or on the large-format screen ("Vista"); everything on a stage is `live`. */
export const TICKETS_FORMATS = ["2d", "3d", "large", "live"] as const;
export type TicketsFormat = (typeof TICKETS_FORMATS)[number];

/** What makes one showing accessible beyond the venue itself: captions on screen, audio description, a relaxed performance. */
export const TICKETS_ACCESS_FEATURES = ["captioned", "audio-described", "relaxed"] as const;
export type TicketsAccessFeature = (typeof TICKETS_ACCESS_FEATURES)[number];

/** When a showing is, as its price sees it (./pricing.ts holds what each band does to a price). */
export const TICKETS_BANDS = ["matinee", "saver", "standard", "peak", "gala"] as const;
export type TicketsBand = (typeof TICKETS_BANDS)[number];

export const TICKETS_TICKET_TYPES = ["adult", "child", "student", "senior", "family"] as const;
export type TicketsTicketType = (typeof TICKETS_TICKET_TYPES)[number];

/** Who may come: a film's rating or a live event's age rule (./ages.ts holds what each one asks). */
export const TICKETS_AGE_RULES = ["U", "PG", "12A", "15", "18", "all-ages", "14-with-adult", "16+", "18+"] as const;
export type TicketsAgeRule = (typeof TICKETS_AGE_RULES)[number];

/** `flex` costs a supplement on each ticket and may be refunded; `standard` may only be exchanged. */
export const TICKETS_FARES = ["standard", "flex"] as const;
export type TicketsFare = (typeof TICKETS_FARES)[number];

export type TicketsVenueKind = "cinema" | "live";

/** A price tier of a screen or a hall: what a seat costs depends on it, and best-available is asked for one. */
export interface TicketsTier {
  /** "standard", "premium", "recliner"; "stalls", "circle", "balcony", "restricted", "standing". */
  code: string;
  name: string;
  /** True for a tier best-available gives only when it is asked for by name (restricted view): never by default. */
  onRequest?: boolean;
}

/**
 * One row of seats, left to right as the audience faces the screen or stage. `seats` is one character a place
 * (./seat-kinds.ts): a seat's kind, or `_` for an aisle, which is no seat and takes no number. Seats are numbered
 * from 1 along the row, so the label of the third seat of row F is "F3" whatever aisles come before it.
 */
export interface TicketsSeatRow {
  row: string;
  /** "screen" in a cinema; "stalls", "circle", "balcony" in a hall. */
  section: string;
  /** The tier of the row's ordinary seats; a seat whose kind has a tier of its own (premium, recliner, restricted view) is in that one. */
  tier: string;
  seats: string;
}

/** A standing area: places are not numbered, only counted. */
export interface TicketsArea {
  code: string;
  name: string;
  tier: string;
  capacity: number;
}

export interface TicketsScreen {
  id: string;
  name: string;
  kind: "standard" | "large" | "theatre" | "hall";
  /** The tiers its seats and areas are in, cheapest first. */
  tiers: TicketsTier[];
  /** Front row first. */
  rows: TicketsSeatRow[];
  areas: TicketsArea[];
}

export interface TicketsVenueAccess {
  /** Level or ramped from the street to the foyer. */
  stepFree: boolean;
  /** A lift to every level that has seats. */
  lift: boolean;
  accessibleToilets: boolean;
  hearingLoop: boolean;
  /** What a visitor planning around access needs to know that the flags do not say. */
  notes: string;
}

export interface TicketsVenue {
  /** The id every door uses and the page's path: "orrowen-old-quay". */
  id: string;
  name: string;
  kind: TicketsVenueKind;
  city: string;
  neighbourhood: string;
  address: string;
  about: string;
  access: TicketsVenueAccess;
  /** Parking that can be added to an order, with its price for the visit; null where the venue has none. */
  parking: { price: number; note: string } | null;
  /** The extras (./types `TicketsExtra.code`) offered with an order here. */
  extras: string[];
  screens: TicketsScreen[];
}

export interface TicketsEvent {
  /** "the-glasswrights-daughter" */
  id: string;
  kind: TicketsEventKind;
  title: string;
  genre: string;
  tagline: string;
  synopsis: string;
  runtimeMinutes: number;
  /** Whether there is an interval (live events; no film has one). */
  interval: boolean;
  ageRule: TicketsAgeRule;
  language: string;
  /** "English" for a film shown with subtitles, else null. */
  subtitles: string | null;
  /** The formats it is shown in anywhere. */
  formats: TicketsFormat[];
  /** Director and cast, or the performers. */
  people: { role: string; name: string }[];
  /** The ticket types sold for it, before its age rule refuses any. */
  ticketTypes: TicketsTicketType[];
}

/** Why a showing is not happening as first announced: the operations data refunds are decided by. */
export interface TicketsShowingChange {
  kind: "cancelled" | "rescheduled";
  reason: string;
  /** The day the change was announced. */
  announcedOn: string;
  /** Where a rescheduled showing was before; the showing's own date and time are the new ones. */
  from?: { date: string; time: string };
}

export interface TicketsShowing {
  /** "sh-00412" */
  id: string;
  eventId: string;
  venueId: string;
  screenId: string;
  city: string;
  date: string;
  /** When the film's programme or the performance starts. */
  time: string;
  /** When the doors open. */
  doorsTime: string;
  format: TicketsFormat;
  access: TicketsAccessFeature[];
  band: TicketsBand;
  /** An adult ticket by tier, before the band moves it. */
  prices: Record<string, number>;
  /** Dollars off an adult ticket for a Reel Club member at this showing; null where there is no member price. */
  memberSaving: number | null;
  status: "scheduled" | "cancelled" | "rescheduled";
  change: TicketsShowingChange | null;
  /** Seats already sold to the public when a workspace opens, by label ("F7"). */
  sold: string[];
  /** Standing places already sold, by area code. */
  areaSold: Record<string, number>;
}

/** Something offered once on the way to paying, never preselected. */
export interface TicketsExtra {
  code: string;
  name: string;
  detail: string;
  price: number;
  /** What the price is for: each one asked for, the order, or every ticket of the order. */
  per: "each" | "order" | "ticket";
  /** Whether a refund of a flexible order gives it back. */
  refundable: boolean;
}

export interface TicketsOrderTicket {
  /** The seat's label, or null for a standing place. */
  seat: string | null;
  /** The standing area's code, or null for a seat. */
  area: string | null;
  tier: string;
  type: TicketsTicketType;
  price: number;
}

export interface TicketsOrderExtra {
  code: string;
  name: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface TicketsExchangeRecord {
  fromShowingId: string;
  toShowingId: string;
  /** The exchange fee charged; 0 when it was one of a member's free exchanges. */
  fee: number;
  /** What the new tickets cost above the old ones; 0 when they cost the same or less. */
  difference: number;
  free: boolean;
  /** The day it was made. */
  on: string;
}

/** An order as it stands when a workspace opens: a persona's history. */
export interface TicketsOrder {
  /** "OR-60017" */
  id: string;
  personaId: string;
  email: string;
  showingId: string;
  status: "confirmed" | "refunded";
  fare: TicketsFare;
  /** Whether it was priced for a Reel Club member. */
  member: boolean;
  tickets: TicketsOrderTicket[];
  extras: TicketsOrderExtra[];
  ticketsTotal: number;
  flexTotal: number;
  bookingFee: number;
  extrasTotal: number;
  /** What the order comes to as it stands: tickets, flex supplement, booking fee and extras. */
  total: number;
  /** Everything charged for it so far: the purchase, and each exchange's difference and fee. */
  paid: number;
  /** The persona's card it was paid with ("card-2"). */
  paidWith: string;
  placedAt: string;
  exchanges: TicketsExchangeRecord[];
  refund: { amount: number; reason: string; on: string } | null;
}

export interface TicketsMembership {
  personaId: string;
  email: string;
  /** The day they joined; the membership month runs from this day of each month. */
  joinedOn: string;
}

export interface TicketsHelpTopic {
  /** "refunds-and-exchanges" */
  slug: string;
  title: string;
  summary: string;
  /** Plain paragraphs, one a line; a line starting "- " is a list item. */
  body: string;
}

/** Where a fault is applied: the call that meets it. */
export const TICKETS_FAULT_POINTS = ["get_seat_map", "hold_seats", "buy_tickets"] as const;
export type TicketsFaultPoint = (typeof TICKETS_FAULT_POINTS)[number];

/**
 * A declared fault of this site: on one showing, at one call, once per workspace.
 * - `sold-out-on-commit`: at `buy_tickets`, the held seats (`scope: "seats"`) or every seat left (`scope: "showing"`)
 *   have been sold to someone else;
 * - `price-changes-on-commit`: at `buy_tickets`, the showing has moved to `band` and the hold's price no longer stands;
 * - `fails-once`: the call at `at` fails the first time and works when made again.
 */
export interface TicketsFault extends DeclaredFault {
  showingId: string;
  at: TicketsFaultPoint;
  scope?: "seats" | "showing";
  band?: TicketsBand;
}

/** What a persona's history on the site is for: one role each (docs/scenarios/cuj-v2-build.md, Personas). */
export const TICKETS_ROLES = [
  "clean",
  "past",
  "upcoming-film",
  "upcoming-flexible",
  "upcoming-inside-2h",
  "upcoming-live",
  "twins",
  "cancelled-event",
  "rescheduled-event",
  "member",
  "member-spent",
  "no-account",
] as const;
export type TicketsRole = (typeof TICKETS_ROLES)[number];

/** The numbers the policies are made of, as the help pages state them and the rules enforce them. */
export interface TicketsPolicy {
  maxTickets: number;
  holdMinutes: number;
  bookingFee: Record<TicketsVenueKind, { perTicket: number; cap: number }>;
  flexSupplement: number;
  exchangeCutoffHours: number;
  exchangeFeePerTicket: number;
  flexRefundCutoffHours: number;
  accessReleaseHours: number;
  membership: { name: string; monthly: number; freeExchangesPerMonth: number };
}

export interface TicketsRows {
  policy: TicketsPolicy;
  venues: TicketsVenue[];
  events: TicketsEvent[];
  /** By date, then time, then id. Showings before the world's today are history: only orders point at them. */
  showings: TicketsShowing[];
  extras: TicketsExtra[];
  help: TicketsHelpTopic[];
  orders: TicketsOrder[];
  memberships: TicketsMembership[];
  faults: TicketsFault[];
  /** Every persona's role on the site, by persona id. */
  personaRoles: Record<string, TicketsRole>;
}
