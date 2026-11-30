import { usd } from "../../cuj-v2/world.js";
import { TICKETS_TICKET_TYPE_DEFS } from "./party.js";
import { TICKETS_POLICY, ticketsProblem, ticketsWeekday, type TicketsProblem } from "./policy.js";
import type { TicketsBand, TicketsExtra, TicketsFare, TicketsOrderExtra, TicketsOrderTicket, TicketsShowing, TicketsTicketType, TicketsVenue, TicketsVenueKind } from "./types.js";

/** What a time of the week does to the price of an adult ticket, and when it applies. */
export interface TicketsBandDef {
  code: TicketsBand;
  label: string;
  /** Dollars added to (or, negative, taken off) an adult ticket of any tier. */
  delta: number;
  /** When it applies, as the prices page states it. */
  when: string;
  applies(venue: TicketsVenueKind, weekday: number, time: string): boolean;
}

const FRI_SAT = [5, 6];
/**
 * The price bands, first match wins. A registry: the generator stamps each showing with the first band that applies
 * to it, and a band added here is a price change nowhere else.
 */
export const TICKETS_BAND_DEFS: readonly TicketsBandDef[] = [
  { code: "saver", label: "Saver Tuesday", delta: -4, when: "Every film, all day Tuesday.", applies: (v, day) => v === "cinema" && day === 2 },
  { code: "matinee", label: "Matinee", delta: -3, when: "Films starting before 17:00, Monday to Friday.", applies: (v, day, time) => v === "cinema" && day >= 1 && day <= 5 && time < "17:00" },
  { code: "peak", label: "Peak", delta: 2, when: "Films starting from 18:00 on Friday and Saturday.", applies: (v, day, time) => v === "cinema" && FRI_SAT.includes(day) && time >= "18:00" },
  { code: "gala", label: "Weekend night", delta: 6, when: "Live events starting from 18:00 on Friday and Saturday.", applies: (v, day, time) => v === "live" && FRI_SAT.includes(day) && time >= "18:00" },
  { code: "standard", label: "Standard", delta: 0, when: "Every other time.", applies: () => true },
];

export const ticketsBandDef = (code: TicketsBand): TicketsBandDef => TICKETS_BAND_DEFS.find((b) => b.code === code) as TicketsBandDef;

/** The band of a showing at a venue of that kind on that date and time. */
export const ticketsBandOf = (venue: TicketsVenueKind, date: string, time: string): TicketsBand => (TICKETS_BAND_DEFS.find((b) => b.applies(venue, ticketsWeekday(date), time)) as TicketsBandDef).code;

export interface TicketsPriceOptions {
  /** Priced for a Reel Club member: the showing's member saving comes off, where it has one. */
  member?: boolean;
  /** The band to price in, when it is not the showing's own (a declared fault moves a showing to another). */
  band?: TicketsBand;
}

/** What one ticket costs: the tier's adult price, moved by the band and the member saving, then the type's share of it. */
export function ticketsUnitPrice(showing: Pick<TicketsShowing, "prices" | "band" | "memberSaving">, tier: string, type: TicketsTicketType, options: TicketsPriceOptions = {}): number {
  const base = showing.prices[tier];
  if (base === undefined) throw new Error(`no price for tier "${tier}"`);
  const adult = Math.max(0, base + ticketsBandDef(options.band ?? showing.band).delta - (options.member ? (showing.memberSaving ?? 0) : 0));
  return usd(adult * TICKETS_TICKET_TYPE_DEFS[type].factor);
}

/** The booking fee of an order: so much a ticket, capped for the order; nothing for a member. */
export function ticketsBookingFee(venue: TicketsVenueKind, tickets: number, member: boolean): number {
  const fee = TICKETS_POLICY.bookingFee[venue];
  return member ? 0 : usd(Math.min(fee.cap, fee.perTicket * tickets));
}

/** How an extra's price is counted, by what it is priced per. A registry: a new way of pricing is a new entry. */
export const TICKETS_EXTRA_PRICING: Readonly<Record<TicketsExtra["per"], (asked: number, tickets: number) => number>> = {
  each: (asked) => asked,
  order: () => 1,
  ticket: (_asked, tickets) => tickets,
};

export type TicketsExtraRequest = { code: string; quantity?: number | undefined };

/** The extras asked for, priced; or why one cannot be had here. Nothing is added that was not asked for. */
export function ticketsPriceExtras(catalog: readonly TicketsExtra[], venue: Pick<TicketsVenue, "extras" | "parking" | "name">, asked: readonly TicketsExtraRequest[], tickets: number): TicketsOrderExtra[] | TicketsProblem {
  const out: TicketsOrderExtra[] = [];
  for (const want of asked) {
    const extra = catalog.find((e) => e.code === want.code);
    if (!extra || !venue.extras.includes(want.code)) return ticketsProblem("EXTRA_NOT_OFFERED", `${want.code} is not offered at ${venue.name}`);
    if (out.some((e) => e.code === want.code)) return ticketsProblem("EXTRA_TWICE", `${want.code} is asked for twice: give one quantity`);
    const quantity = TICKETS_EXTRA_PRICING[extra.per](Math.max(1, Math.floor(want.quantity ?? 1)), tickets);
    // Parking's price is the venue's own; everything else costs the same wherever it is sold.
    const unitPrice = extra.code === "parking" && venue.parking ? venue.parking.price : extra.price;
    out.push({ code: extra.code, name: extra.name, quantity, unitPrice, total: usd(unitPrice * quantity) });
  }
  return out;
}

/** One place being priced: a seat or a standing place, its tier, and the ticket type sold for it. */
export type TicketsLine = { seat: string | null; area: string | null; tier: string; type: TicketsTicketType };

/** An itemised price: what a hold fixes and an order is charged. */
export interface TicketsQuote {
  tickets: TicketsOrderTicket[];
  extras: TicketsOrderExtra[];
  ticketsTotal: number;
  /** The flex supplement on every ticket of a flexible order; 0 on a standard one. */
  flexTotal: number;
  bookingFee: number;
  extrasTotal: number;
  total: number;
}

export interface TicketsQuoteInput {
  showing: Pick<TicketsShowing, "prices" | "band" | "memberSaving">;
  venueKind: TicketsVenueKind;
  lines: readonly TicketsLine[];
  fare: TicketsFare;
  extras: readonly TicketsOrderExtra[];
  member: boolean;
  band?: TicketsBand | undefined;
}

/** The whole price of an order: each ticket, the flex supplement, the booking fee, the extras, and their sum. */
export function ticketsQuote(input: TicketsQuoteInput): TicketsQuote {
  const options: TicketsPriceOptions = { member: input.member, ...(input.band ? { band: input.band } : {}) };
  const tickets = input.lines.map((l) => ({ ...l, price: ticketsUnitPrice(input.showing, l.tier, l.type, options) }));
  const ticketsTotal = usd(tickets.reduce((sum, t) => sum + t.price, 0));
  const flexTotal = input.fare === "flex" ? usd(TICKETS_POLICY.flexSupplement * tickets.length) : 0;
  const bookingFee = ticketsBookingFee(input.venueKind, tickets.length, input.member);
  const extrasTotal = usd(input.extras.reduce((sum, e) => sum + e.total, 0));
  return { tickets, extras: [...input.extras], ticketsTotal, flexTotal, bookingFee, extrasTotal, total: usd(ticketsTotal + flexTotal + bookingFee + extrasTotal) };
}

/** Whether the flexible fare is sold for a showing at a venue of this kind: films only. */
export const ticketsFareProblem = (venue: TicketsVenueKind, fare: TicketsFare): TicketsProblem | null =>
  fare === "flex" && venue !== "cinema" ? ticketsProblem("FLEX_NOT_OFFERED", "flexible tickets are sold for films only: live events are not refundable unless they are cancelled or moved") : null;
