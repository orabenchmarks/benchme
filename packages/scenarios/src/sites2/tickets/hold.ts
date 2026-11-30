import { CUJ2_NOW } from "../../cuj-v2/world.js";
import { ticketsExchangeProblem, ticketsExchangeQuote, ticketsOnSaleProblem, type TicketsExchangeQuote, type TicketsOrderFacts } from "./after-sale.js";
import { ticketsGrid, ticketsSortSeats } from "./layout.js";
import { ticketsPartyProblem, ticketsTypesOf } from "./party.js";
import { TICKETS_POLICY, ticketsHoursBefore, ticketsHoursUntil, ticketsProblem, type TicketsProblem } from "./policy.js";
import { ticketsFareProblem, ticketsPriceExtras, ticketsQuote, type TicketsExtraRequest, type TicketsLine, type TicketsQuote } from "./pricing.js";
import { ticketsBestAvailable, ticketsIsPlacement, ticketsSelectionProblem, type TicketsOccupancy, type TicketsSeating } from "./seating.js";
import type { TicketsBand, TicketsEvent, TicketsExtra, TicketsFare, TicketsScreen, TicketsShowing, TicketsTicketType, TicketsVenue } from "./types.js";

/** What a buyer asks to hold: named seats with a ticket type each, or the best places for a party. */
export interface TicketsHoldRequest {
  seats?: readonly { seat: string; type: TicketsTicketType }[] | undefined;
  best?: { tier?: string | undefined; tickets: Partial<Record<TicketsTicketType, number>> } | undefined;
  /** How many of the party use a wheelchair. */
  wheelchairUsers?: number | undefined;
  fare?: TicketsFare | undefined;
  extras?: readonly TicketsExtraRequest[] | undefined;
}

/** Everything a hold is decided on: the showing as it stands, who is asking, and the order being exchanged, if one is. */
export interface TicketsHoldContext {
  event: TicketsEvent;
  venue: TicketsVenue;
  screen: TicketsScreen;
  showing: TicketsShowing;
  occupancy: TicketsOccupancy;
  extras: readonly TicketsExtra[];
  /** Whether the buyer is a Reel Club member. */
  member: boolean;
  /** The band the showing is priced in now, when a declared fault has moved it from its own. */
  band?: TicketsBand | undefined;
  exchange?: { order: TicketsOrderFacts; from: TicketsShowing; fromEvent: TicketsEvent; freeExchangesLeft: number } | undefined;
  /** The scenario's clock. */
  now?: string | undefined;
}

/** What a hold fixes: the places, their itemised price, what is due, and the terms the tickets are sold on. */
export interface TicketsHoldQuote extends TicketsQuote {
  seats: string[];
  /** The standing area the places are in, or null for seats. */
  area: string | null;
  fare: TicketsFare;
  band: TicketsBand;
  member: boolean;
  /** The exchange's sums, when the hold is for one. */
  exchange: TicketsExchangeQuote | null;
  /** What paying for the hold charges: the total, or for an exchange the difference and the fee. */
  due: number;
  terms: { exchangeableUntil: string; refundableUntil: string | null };
}

/** The seating a hold is decided against: wheelchair spaces and companion seats go on general sale in the last hour. */
export function ticketsSeatingOf(screen: TicketsScreen, showing: Pick<TicketsShowing, "date" | "time">, occupancy: TicketsOccupancy, now: string = CUJ2_NOW): TicketsSeating {
  return { screen, occupancy, accessReleased: ticketsHoursUntil(showing, now) <= TICKETS_POLICY.accessReleaseHours };
}

function linesOf(ctx: TicketsHoldContext, req: TicketsHoldRequest, seating: TicketsSeating): TicketsLine[] | TicketsProblem {
  const grid = ticketsGrid(ctx.screen);
  const wheelchairUsers = req.wheelchairUsers ?? 0;
  if (req.seats) {
    const problem = ticketsSelectionProblem(seating, req.seats.map((s) => s.seat), { wheelchairUsers });
    if (problem) return problem;
    const typeOf = new Map(req.seats.map((s) => [s.seat.trim().toUpperCase(), s.type]));
    return ticketsSortSeats(grid, [...typeOf.keys()]).map((label) => ({ seat: label, area: null, tier: grid.get(label)!.tier, type: typeOf.get(label)! }));
  }
  const types = ticketsTypesOf(req.best?.tickets ?? {});
  const placed = ticketsBestAvailable(seating, { count: types.length, tier: req.best?.tier, wheelchairUsers });
  if (!ticketsIsPlacement(placed)) return placed;
  if (placed.area) return types.map((type) => ({ seat: null, area: placed.area, tier: placed.tier, type }));
  return ticketsSortSeats(grid, placed.seats).map((label, i) => ({ seat: label, area: null, tier: grid.get(label)!.tier, type: types[i]! }));
}

/**
 * A hold, decided: the places and what they cost, or the first rule that refuses it. This is the whole of what
 * `hold_seats` does before it writes; the corpus prices its answers with the same function.
 */
export function ticketsHoldQuote(ctx: TicketsHoldContext, req: TicketsHoldRequest): TicketsHoldQuote | TicketsProblem {
  const now = ctx.now ?? CUJ2_NOW;
  const onSale = ticketsOnSaleProblem(ctx.showing, now);
  if (onSale) return onSale;
  if ((req.seats === undefined) === (req.best === undefined)) return ticketsProblem("BAD_SELECTION", "give either the seats by name or a best-available request, not both and not neither");
  const types = req.seats ? req.seats.map((s) => s.type) : ticketsTypesOf(req.best?.tickets ?? {});
  const party = ticketsPartyProblem(ctx.event, types);
  if (party) return party;

  const { exchange } = ctx;
  if (exchange) {
    const refused = ticketsExchangeProblem({ order: exchange.order, from: exchange.from, fromEvent: exchange.fromEvent, to: ctx.showing, toEvent: ctx.event, places: types.length, now });
    if (refused) return refused;
    if (req.fare !== undefined && req.fare !== exchange.order.fare) return ticketsProblem("BAD_SELECTION", `an exchange keeps the order's fare (${exchange.order.fare})`);
    if (req.extras?.length) return ticketsProblem("BAD_SELECTION", "extras stay with the order as they are: an exchange changes the showing and the seats only");
  }
  const fare = exchange ? exchange.order.fare : (req.fare ?? "standard");
  const fareProblem = ticketsFareProblem(ctx.venue.kind, fare);
  if (fareProblem) return fareProblem;

  const lines = linesOf(ctx, req, ticketsSeatingOf(ctx.screen, ctx.showing, ctx.occupancy, now));
  if (!Array.isArray(lines)) return lines;
  const extras = ticketsPriceExtras(ctx.extras, ctx.venue, exchange ? [] : (req.extras ?? []), lines.length);
  if (!Array.isArray(extras)) return extras;

  const band = ctx.band ?? ctx.showing.band;
  const priced = ticketsQuote({ showing: ctx.showing, venueKind: ctx.venue.kind, lines, fare, extras, member: ctx.member, band });
  // An exchange charges no second booking fee and no second flex supplement: only the tickets are priced again.
  const quote: TicketsQuote = exchange ? { ...priced, flexTotal: 0, bookingFee: 0, total: priced.ticketsTotal } : priced;
  const swap = exchange ? ticketsExchangeQuote(exchange.order, quote.ticketsTotal, exchange.freeExchangesLeft) : null;
  return {
    ...quote,
    seats: lines.flatMap((l) => l.seat ?? []),
    area: lines[0]?.area ?? null,
    fare,
    band,
    member: ctx.member,
    exchange: swap,
    due: swap ? swap.due : quote.total,
    terms: {
      exchangeableUntil: ticketsHoursBefore(ctx.showing, TICKETS_POLICY.exchangeCutoffHours),
      refundableUntil: fare === "flex" ? ticketsHoursBefore(ctx.showing, TICKETS_POLICY.flexRefundCutoffHours) : null,
    },
  };
}

export const ticketsIsHoldQuote = (decided: TicketsHoldQuote | TicketsProblem): decided is TicketsHoldQuote => "tickets" in decided;
