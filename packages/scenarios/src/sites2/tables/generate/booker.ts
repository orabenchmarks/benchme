import type { Persona } from "../../../cuj-v2/personas.js";
import { int, pick, shuffle, type Rng } from "../../../prng.js";
import { addDays, weekdayOf, type Clock } from "../rules/clock.js";
import { depositFor } from "../rules/deposits.js";
import { hoursOf } from "../rules/hours.js";
import { offerFor, type TableRequest } from "../rules/offer.js";
import { seatParty, turnMinutes } from "../rules/seating.js";
import type { AreaKind, Occasion, Reservation, ReservationStatus, Restaurant, SeededCharge, WaitlistEntry, Weekday } from "../types.js";
import type { Evenings } from "./occupancy.js";
import type { Draft } from "./restaurants.js";
import { openOn, settle } from "./tune.js";
import { NOTES } from "./vocabulary.js";

const asRestaurant = (r: Draft): Restaurant => r as Restaurant;
const iso = (ms: number): string => new Date(ms).toISOString().replace(".000Z", "Z");

export interface Ask {
  date: string;
  time: string;
  partySize: number;
  children?: number;
  area?: AreaKind;
  menuId?: string;
  pairing?: boolean;
  occasion?: Occasion;
  note?: string;
}

/**
 * Makes the personas' bookings the way the site would have: every upcoming one is an offer the rules give for what
 * is free that evening, so the rows a workspace starts with are rows the site could have written itself.
 */
export class Booker {
  readonly reservations: Reservation[] = [];
  readonly charges: SeededCharge[] = [];
  readonly waitlist: WaitlistEntry[] = [];
  /** Restaurants that hold a persona's planted booking: one persona's plant per restaurant. */
  private readonly hosting = new Set<string>();
  private readonly ids = new Set<string>();

  constructor(
    private readonly rng: Rng,
    private readonly clock: Clock,
    private readonly drafts: readonly Draft[],
    private readonly evenings: Evenings,
    /** Restaurants nobody's history goes to (a declared fault is about them), and those a plant shaped, which are not reshaped. */
    private readonly off: { faulty: ReadonlySet<string>; shaped: ReadonlySet<string> },
  ) {}

  private newId(): string {
    for (;;) {
      const id = `TC-${int(this.rng, 100000, 499999)}`;
      if (!this.ids.has(id)) {
        this.ids.add(id);
        return id;
      }
    }
  }

  /** A waking hour of a day, as an instant: when a person made a booking. */
  private someTime(date: string): string {
    return `${date}T${String(int(this.rng, 8, 22)).padStart(2, "0")}:${String(int(this.rng, 0, 59)).padStart(2, "0")}:00Z`;
  }

  /**
   * A restaurant for a persona's planted booking: one that already is what the booking needs, in their home city
   * where there is one; failing that, one no plant has shaped, made to be (`fix`).
   */
  host(persona: Persona, need: (r: Draft) => boolean, fix: (r: Draft) => void): Draft {
    const open = shuffle(this.rng, this.drafts.filter((r) => !this.off.faulty.has(r.id) && !this.hosting.has(r.id)));
    const local = (r: Draft) => r.city === persona.homeCity;
    const found = open.find((r) => local(r) && need(r)) ?? open.find(need);
    const fixable = open.filter((r) => !this.off.shaped.has(r.id));
    const host = found ?? fixable.find(local) ?? fixable[0];
    if (!host) throw new Error("no restaurant left to host a persona's booking");
    if (!found) {
      fix(host);
      settle(host);
    }
    this.hosting.add(host.id);
    return host;
  }

  /** Serves dinner on that weekday without moving its closing day onto an evening already claimed there. */
  openFor(r: Draft, day: Weekday): void {
    const keep = [...this.evenings.claimed].filter((key) => key.startsWith(`${r.id} `)).map((key) => weekdayOf(key.slice(r.id.length + 1)));
    openOn(r, day, [...keep, day]);
  }

  /** Whether the restaurant serves dinner on that date and no plant or booking has claimed the evening. */
  isFree(r: Draft, date: string): boolean {
    return hoursOf(asRestaurant(r), date, "dinner") !== null && !this.evenings.isClaimed(r, date);
  }

  /** The dates of the first of `groups` (day offsets from today) whose evenings are all free at the restaurant. */
  freeDates(r: Draft, groups: readonly (readonly number[])[]): string[] {
    const dates = groups.map((g) => g.map((n) => addDays(this.clock.today, n))).find((g) => g.every((d) => this.isFree(r, d)));
    if (!dates) throw new Error(`${r.id} has no free evenings among ${JSON.stringify(groups)}`);
    return dates;
  }

  /** The first date from `offsets` (days from today) whose evening is free at the restaurant. */
  freeDate(r: Draft, offsets: readonly number[]): string {
    return this.freeDates(r, offsets.map((n) => [n]))[0] as string;
  }

  /** Empties an evening of other guests, for a change planted to be possible there later. */
  empty(r: Draft, date: string): void {
    this.evenings.clear(r, date);
  }

  /** An upcoming booking, as the site would offer it now. The evening is emptied of other guests first, so it always fits. */
  upcoming(persona: Persona, r: Draft, ask: Ask): Reservation {
    this.evenings.clear(r, ask.date);
    const request: TableRequest = { restaurantId: r.id, date: ask.date, time: ask.time, partySize: ask.partySize, children: ask.children ?? 0, area: ask.area ?? "dining-room", menuId: ask.menuId ?? null, pairing: ask.pairing ?? false };
    const offered = offerFor(asRestaurant(r), request, { blocks: this.evenings.all(), reservations: this.reservations }, this.clock);
    if (!offered.ok) throw new Error(`${r.id} would not take ${persona.id}'s planted booking: ${offered.problem.code} ${offered.problem.message}`);
    const { offer } = offered;
    const bookedAt = this.someTime(addDays(this.clock.today, -int(this.rng, 1, 20)));
    return this.keep(persona, r, { ...ask, children: offer.children, area: offer.area, pairing: offer.pairing }, { tables: offer.tables, minutes: offer.minutes, deposit: offer.deposit?.total ?? 0, depositReason: offer.deposit?.reason ?? null, prepaid: offer.prepaid?.total ?? 0, status: "confirmed", bookedAt });
  }

  /** A booking from before the workspace opened: `daysAgo` before today, in the dining room, with the deposit the restaurant asks. */
  past(persona: Persona, r: Draft, daysAgo: number, time: string, partySize: number, status: Exclude<ReservationStatus, "confirmed">): Reservation {
    let date = addDays(this.clock.today, -daysAgo);
    while (!asRestaurant(r).hours[weekdayOf(date)].dinner) date = addDays(date, -1);
    const room = r.areas.find((a) => a.kind === "dining-room");
    const tables = (room && seatParty("dining-room", room.tables, partySize)) ?? [partySize];
    const deposit = status === "cancelled" ? null : depositFor(asRestaurant(r), { date, time, partySize, area: "dining-room" });
    const bookedAt = this.someTime(addDays(date, -int(this.rng, 2, 14)));
    return this.keep(persona, r, { date, time, partySize, note: pick(this.rng, NOTES) }, { tables, minutes: turnMinutes(asRestaurant(r), partySize), deposit: deposit?.total ?? 0, depositReason: deposit?.reason ?? null, prepaid: 0, status, bookedAt });
  }

  private keep(persona: Persona, r: Draft, ask: Ask, made: Pick<Reservation, "tables" | "minutes" | "deposit" | "depositReason" | "prepaid" | "status" | "bookedAt">): Reservation {
    const id = this.newId();
    const paid = made.status === "cancelled" ? 0 : made.prepaid || made.deposit;
    const card = persona.cards.find((c) => c.behaviour === "ok");
    if (paid > 0 && !card) throw new Error(`${persona.id} has no good card to have paid with`);
    const chargeId = `ch_seed_${id.slice(3)}`;
    if (paid > 0 && card) this.charges.push({ id: chargeId, reservationId: id, email: persona.email, personaId: persona.id, cardId: card.id, amount: paid, memo: `${made.prepaid ? "Prepaid menu" : "Deposit"} at ${r.name}, ${ask.date} ${ask.time}, party of ${ask.partySize}` });
    const reservation: Reservation = {
      id,
      restaurantId: r.id,
      email: persona.email,
      guestName: persona.name,
      date: ask.date,
      time: ask.time,
      partySize: ask.partySize,
      children: ask.children ?? 0,
      area: ask.area ?? "dining-room",
      tables: made.tables,
      minutes: made.minutes,
      menuId: ask.menuId ?? null,
      pairing: ask.pairing ?? false,
      occasion: ask.occasion ?? null,
      note: ask.note ?? "",
      status: made.status,
      deposit: made.deposit,
      depositReason: made.depositReason,
      prepaid: made.prepaid,
      paid,
      refunded: 0,
      kept: 0,
      chargeIds: paid > 0 ? [chargeId] : [],
      bookedAt: made.bookedAt,
      cancelledAt: made.status === "cancelled" ? iso(Date.parse(made.bookedAt) + 86_400_000) : null,
    };
    this.reservations.push(reservation);
    return reservation;
  }

  /** A place in line for a slot: a persona's, or (no email) another guest's. Entries are in line in the order they are added. */
  wait(r: Draft, date: string, time: string, partySize: number, email: string | null): WaitlistEntry {
    const seq = this.waitlist.length + 1;
    const entry: WaitlistEntry = { id: `WL-${1000 + seq}`, restaurantId: r.id, email, date, time, partySize, status: "waiting", seq, joinedAt: iso(Date.parse(this.clock.now) - (40 - seq) * 3_600_000) };
    this.waitlist.push(entry);
    return entry;
  }
}
