import type { Persona } from "../../cuj-v2/personas.js";
import { usd } from "../../cuj-v2/world.js";
import { ticketsHoldQuote, ticketsIsHoldQuote, type TicketsHoldRequest } from "./hold.js";
import { ticketsAgeOn, ticketsTicketFor } from "./party.js";
import type { TicketsExtraRequest } from "./pricing.js";
import type { TicketsEvent, TicketsExchangeRecord, TicketsExtra, TicketsFare, TicketsOrder, TicketsShowing, TicketsTicketType, TicketsVenue } from "./types.js";

export interface TicketsBookingOptions {
  fare?: TicketsFare;
  extras?: TicketsExtraRequest[];
  member?: boolean;
  tier?: string;
  /** When the order was placed: the booking is decided as of that moment. */
  placedAt: string;
  exchanges?: TicketsExchangeRecord[];
}

/**
 * Makes the personas' orders the way the site would have sold them: every one goes through the hold rules
 * (./hold.ts) as of the moment it was placed, against the seats the public and the earlier orders have taken. So no
 * seeded order breaks a rule the site enforces, and its price is the price the rules give.
 */
export class TicketsBooker {
  readonly orders: TicketsOrder[] = [];
  /** Showings no further order may be put on: the planted ones, the faulted ones, and those already in someone's history. */
  readonly reserved = new Set<string>();
  private readonly taken = new Map<string, Set<string>>();
  private readonly standing = new Map<string, number>();
  private counter = 60000;

  constructor(
    private readonly venues: ReadonlyMap<string, TicketsVenue>,
    private readonly events: ReadonlyMap<string, TicketsEvent>,
    private readonly extras: readonly TicketsExtra[],
  ) {}

  event = (showing: TicketsShowing): TicketsEvent => this.events.get(showing.eventId) as TicketsEvent;
  venue = (showing: TicketsShowing): TicketsVenue => this.venues.get(showing.venueId) as TicketsVenue;

  /**
   * The tickets a persona's household buys for an event on a day: themselves, a partner, a parent as a senior where
   * the event sells that, and each child by their age on the day. A child the age rule does not admit stays at home.
   */
  partyFor(persona: Persona, event: TicketsEvent, date: string, max = 5): TicketsTicketType[] {
    const types: TicketsTicketType[] = ["adult"];
    for (const m of persona.household) {
      if (m.relation === "partner") types.push("adult");
      else if (m.relation === "parent") types.push(event.ticketTypes.includes("senior") ? "senior" : "adult");
      else types.push(...([ticketsTicketFor(event, ticketsAgeOn(m.birthDate, date))].filter((t) => t !== null) as TicketsTicketType[]));
    }
    return types.slice(0, max);
  }

  /** The order, or null when the rules refuse it (no room for the party together, a rating that turns the children away): the caller tries another showing. */
  book(persona: Persona, showing: TicketsShowing, types: readonly TicketsTicketType[], options: TicketsBookingOptions): TicketsOrder | null {
    const venue = this.venue(showing);
    const counts: Partial<Record<TicketsTicketType, number>> = {};
    for (const t of types) counts[t] = (counts[t] ?? 0) + 1;
    const request: TicketsHoldRequest = { best: { tier: options.tier, tickets: counts }, fare: options.fare, extras: options.extras };
    const quote = ticketsHoldQuote(
      {
        event: this.event(showing),
        venue,
        screen: venue.screens.find((s) => s.id === showing.screenId)!,
        // History is written as of the day it happened: a showing since cancelled was on sale when its tickets were bought.
        showing: { ...showing, status: "scheduled" },
        occupancy: { sold: new Set([...showing.sold, ...(this.taken.get(showing.id) ?? [])]), held: new Set(), areas: this.standingOf(showing) },
        extras: this.extras,
        member: options.member ?? false,
        now: options.placedAt,
      },
      request,
    );
    if (!ticketsIsHoldQuote(quote)) return null;
    const seats = this.taken.get(showing.id) ?? new Set<string>();
    quote.seats.forEach((s) => seats.add(s));
    this.taken.set(showing.id, seats);
    if (quote.area) this.standing.set(`${showing.id}:${quote.area}`, (this.standing.get(`${showing.id}:${quote.area}`) ?? 0) + quote.tickets.length);
    this.reserved.add(showing.id);
    const exchanges = options.exchanges ?? [];
    const order: TicketsOrder = {
      id: `OR-${++this.counter}`,
      personaId: persona.id,
      email: persona.email,
      showingId: showing.id,
      status: "confirmed",
      fare: quote.fare,
      member: quote.member,
      tickets: quote.tickets,
      extras: quote.extras,
      ticketsTotal: quote.ticketsTotal,
      flexTotal: quote.flexTotal,
      bookingFee: quote.bookingFee,
      extrasTotal: quote.extrasTotal,
      total: quote.total,
      paid: usd(quote.total + exchanges.reduce((sum, x) => sum + x.fee + x.difference, 0)),
      paidWith: (persona.cards.find((c) => c.behaviour === "ok") ?? persona.cards[0]!).id,
      placedAt: options.placedAt,
      exchanges,
      refund: null,
    };
    this.orders.push(order);
    return order;
  }

  /** Standing places the earlier orders took at a showing, on top of the public's. */
  private standingOf(showing: TicketsShowing): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [area, sold] of Object.entries(showing.areaSold)) out[area] = sold + (this.standing.get(`${showing.id}:${area}`) ?? 0);
    return out;
  }
}
