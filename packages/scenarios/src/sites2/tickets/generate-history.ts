import type { Persona } from "../../cuj-v2/personas.js";
import { int, pick, shuffle, substream, type Rng } from "../../prng.js";
import { TicketsBooker, type TicketsBookingOptions } from "./generate-booker.js";
import type { TicketsFilmRun } from "./generate-films.js";
import { ticketsAddDays, ticketsShiftTime, ticketsStartMs } from "./policy.js";
import { ticketsBandOf } from "./pricing.js";
import type { TicketsEvent, TicketsExtra, TicketsMembership, TicketsOrder, TicketsShowing, TicketsTicketType, TicketsVenue } from "./types.js";

const PAST_TIMES = ["14:10", "17:20", "19:45", "20:30"] as const;

export interface TicketsHistoryInput {
  seed: number;
  today: string;
  venues: readonly TicketsVenue[];
  events: readonly TicketsEvent[];
  /** The window's showings; history adds the past ones its orders are on, and marks the ones operations cancelled or moved. */
  showings: TicketsShowing[];
  runs: readonly TicketsFilmRun[];
  extras: readonly TicketsExtra[];
  /** Showings history keeps off. */
  reserved: readonly string[];
}

type FilmWish = { days: readonly [number, number]; from?: string; to?: string; weekday?: number; options?: Partial<TicketsBookingOptions>; adultsOnly?: boolean; extras?: (venue: TicketsVenue) => TicketsBookingOptions["extras"] };

/**
 * What the per-role histories are written with: the booker, the showings, and the few ways a persona comes to have
 * an order (a film on some evening, a live night, something they went to last month).
 */
export class TicketsHistory {
  readonly booker: TicketsBooker;
  readonly memberships: TicketsMembership[] = [];
  private readonly eventsById: ReadonlyMap<string, TicketsEvent>;
  private readonly cinemas: readonly TicketsVenue[];
  private pastCounter = 90000;

  constructor(readonly input: TicketsHistoryInput) {
    this.eventsById = new Map(input.events.map((e) => [e.id, e]));
    this.booker = new TicketsBooker(new Map(input.venues.map((v) => [v.id, v])), this.eventsById, input.extras);
    for (const id of input.reserved) this.booker.reserved.add(id);
    this.cinemas = input.venues.filter((v) => v.kind === "cinema");
  }

  rng = (persona: Persona, what = "orders"): Rng => substream(this.input.seed, `tickets:history:${persona.id}:${what}`);
  dayOf = (showing: Pick<TicketsShowing, "date">): number => Math.round((Date.parse(`${showing.date}T00:00:00Z`) - Date.parse(`${this.input.today}T00:00:00Z`)) / 86_400_000);
  event = (showing: TicketsShowing): TicketsEvent => this.eventsById.get(showing.eventId) as TicketsEvent;
  /** A moment some days before the world's today, in the morning: when an order in a history was placed. */
  placed = (rng: Rng, before: string, daysBack: readonly [number, number] = [1, 8]): string => `${ticketsAddDays(before, -int(rng, daysBack[0], daysBack[1]))}T${String(int(rng, 7, 11)).padStart(2, "0")}:${String(int(rng, 0, 59)).padStart(2, "0")}:00Z`;

  /** Showings of the window that are still as announced and in nobody's history yet. */
  open(kind: "film" | "live", fits: (s: TicketsShowing) => boolean = () => true): TicketsShowing[] {
    return this.input.showings.filter((s) => (s.format === "live") === (kind === "live") && s.status === "scheduled" && this.dayOf(s) >= 0 && !this.booker.reserved.has(s.id) && fits(s));
  }

  /** An order for a film in the persona's own city, on the first showing in the seed's order that seats their household together. */
  film(persona: Persona, wish: FilmWish, rng: Rng = this.rng(persona)): TicketsOrder | null {
    const candidates = this.open("film", (s) => {
      const day = this.dayOf(s);
      return s.city === persona.homeCity && day >= wish.days[0] && day <= wish.days[1] && s.time >= (wish.from ?? "17:00") && s.time <= (wish.to ?? "21:00") && (wish.weekday === undefined || new Date(`${s.date}T00:00:00Z`).getUTCDay() === wish.weekday);
    });
    for (const showing of shuffle(rng, candidates)) {
      const types = this.party(persona, showing, wish.adultsOnly ?? false);
      const extras = wish.extras?.(this.booker.venue(showing));
      const order = this.booker.book(persona, showing, types, { placedAt: this.placed(rng, this.input.today), ...wish.options, ...(extras ? { extras } : {}) });
      if (order) return order;
    }
    return null;
  }

  /** An order on one named showing, for the persona's household. */
  on(persona: Persona, showing: TicketsShowing, rng: Rng, options: Partial<TicketsBookingOptions> = {}, adultsOnly = false): TicketsOrder | null {
    return this.booker.book(persona, showing, this.party(persona, showing, adultsOnly), { placedAt: this.placed(rng, this.input.today), ...options });
  }

  party(persona: Persona, showing: TicketsShowing, adultsOnly: boolean): TicketsTicketType[] {
    const types = this.booker.partyFor(persona, this.event(showing), showing.date);
    return adultsOnly ? types.filter((t) => t !== "child").slice(0, 2) : types;
  }

  /** Something the persona went to before the world's today: a showing made for it, at a cinema of their city, of a film that was running then. */
  past(persona: Persona, rng: Rng, options: Partial<TicketsBookingOptions> = {}): TicketsOrder {
    for (;;) {
      const day = -int(rng, 2, 40);
      const running = this.input.runs.filter((r) => r.open <= day && r.close >= day);
      const venue = pick(rng, this.cinemas.filter((v) => v.city === persona.homeCity));
      const screen = pick(rng, venue.screens.filter((s) => s.kind === "standard"));
      const run = pick(rng, running);
      const date = ticketsAddDays(this.input.today, day);
      const time = pick(rng, PAST_TIMES);
      // The cinema's own 2D price, read off a showing it has now.
      const price = this.input.showings.find((s) => s.venueId === venue.id && s.format === "2d")?.prices ?? { standard: 12, premium: 15, recliner: 18 };
      const showing: TicketsShowing = {
        id: `sh-${++this.pastCounter}`, eventId: run.film.id, venueId: venue.id, screenId: screen.id, city: venue.city, date, time, doorsTime: ticketsShiftTime(time, -15),
        format: "2d", access: [], band: ticketsBandOf("cinema", date, time), prices: price, memberSaving: null, status: "scheduled", change: null, sold: [], areaSold: {},
      };
      const order = this.booker.book(persona, showing, this.party(persona, showing, false), { placedAt: this.placed(rng, date, [0, 5]).replace(/T\d\d/, "T08"), ...options });
      if (!order) continue;
      this.input.showings.push(showing);
      return order;
    }
  }

  join(persona: Persona, joinedOn: string): void {
    this.memberships.push({ personaId: persona.id, email: persona.email, joinedOn });
  }

  /** Operations cancel a showing: it stays in the listings, marked, and its orders are owed their money. */
  cancel(showing: TicketsShowing, reason: string): void {
    showing.status = "cancelled";
    showing.change = { kind: "cancelled", reason, announcedOn: ticketsAddDays(this.input.today, -1) };
    this.booker.reserved.add(showing.id);
  }

  /** Operations move a live showing to a later evening its venue has free; false when the venue has none within the window. */
  reschedule(showing: TicketsShowing, reason: string): boolean {
    const busy = new Set(this.input.showings.filter((s) => s.venueId === showing.venueId).map((s) => s.date));
    const to = [7, 5, 6, 8, 3, 4, 2, 9].map((d) => ticketsAddDays(showing.date, d)).find((date) => !busy.has(date) && this.dayOf({ date }) <= 20);
    if (!to) return false;
    showing.change = { kind: "rescheduled", reason, announcedOn: ticketsAddDays(this.input.today, -2), from: { date: showing.date, time: showing.time } };
    showing.status = "rescheduled";
    showing.date = to;
    showing.band = ticketsBandOf("live", to, showing.time);
    this.booker.reserved.add(showing.id);
    return true;
  }

  /** Later first: the showings of the window in the order a "next" or "another night" is looked for. */
  later = (a: TicketsShowing, b: TicketsShowing): number => ticketsStartMs(a) - ticketsStartMs(b) || a.id.localeCompare(b.id);
}
