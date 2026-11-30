import type { Persona } from "../../cuj-v2/personas.js";
import { usd } from "../../cuj-v2/world.js";
import { int, shuffle } from "../../prng.js";
import type { TicketsHistory } from "./generate-history.js";
import { TICKETS_POLICY, ticketsAddDays, ticketsStartMs } from "./policy.js";
import type { TicketsOrder, TicketsRole, TicketsShowing, TicketsVenue } from "./types.js";

/** Writes one persona's history. `nth` is their place among the personas of the role, in id order: two personas of a role get different variants of it. */
type RoleHistory = (h: TicketsHistory, persona: Persona, nth: number) => void;

const must = <T>(what: string, persona: Persona, value: T | null | undefined): T => {
  if (value === null || value === undefined) throw new Error(`tickets: no ${what} for ${persona.id} in ${persona.homeCity}`);
  return value;
};
/** The first of `items` the attempt succeeds on: one at a time, so an attempt that books something is made no more often than needed. */
const firstOf = <T, R>(items: readonly T[], attempt: (item: T) => R | null): R | null => {
  for (const item of items) {
    const got = attempt(item);
    if (got) return got;
  }
  return null;
};
const pasts = (h: TicketsHistory, persona: Persona, count: number, member = false): TicketsOrder[] => {
  const rng = h.rng(persona, "past");
  return Array.from({ length: count }, () => h.past(persona, rng, { member }));
};
/** The persona's own city first, then anywhere: a live night is worth travelling for. */
const nearest = (persona: Persona, showings: TicketsShowing[]): TicketsShowing[] => [...showings.filter((s) => s.city === persona.homeCity), ...showings.filter((s) => s.city !== persona.homeCity)];
const snacksAndCover = () => [{ code: "combo-duo", quantity: 1 }, { code: "protection" }];
const parkingOrSnacks = (venue: TicketsVenue) => (venue.parking ? [{ code: "parking" }] : [{ code: "combo-solo", quantity: 2 }]);

/** Two orders that look alike: the same film at the same cinema on two evenings, one of them flexible. */
function sameFilmTwice(h: TicketsHistory, persona: Persona): void {
  const rng = h.rng(persona);
  const evening = (s: TicketsShowing) => s.time >= "17:00" && s.time <= "21:00";
  const firsts = shuffle(rng, h.open("film", (s) => s.city === persona.homeCity && h.dayOf(s) >= 3 && h.dayOf(s) <= 9 && evening(s)));
  for (const a of firsts) {
    // Only a film that is still on at the same cinema a few evenings later can be had twice.
    const again = shuffle(rng, h.open("film", (s) => s.eventId === a.eventId && s.venueId === a.venueId && s.date > a.date && h.dayOf(s) <= h.dayOf(a) + 6 && evening(s)));
    if (again.length === 0) continue;
    const before = h.booker.orders.length;
    if (h.on(persona, a, rng, {}, true) && firstOf(again, (s) => h.on(persona, s, rng, { fare: "flex" }, true))) return;
    h.booker.orders.length = before;
  }
  must("the same film on two evenings", persona, null);
}

/** Two orders for the same night: an early-evening film and a live show in the same city, or a second film where the city has no live night. */
function twoShowsOneNight(h: TicketsHistory, persona: Persona): void {
  const rng = h.rng(persona);
  const early = (s: TicketsShowing) => s.city === persona.homeCity && h.dayOf(s) >= 2 && s.time >= "16:30" && s.time <= "18:15";
  const nights = shuffle(rng, h.open("live", (s) => s.city === persona.homeCity && h.dayOf(s) >= 2 && s.time >= "19:30"));
  for (const live of nights) {
    const before = h.booker.orders.length;
    const film = firstOf(shuffle(rng, h.open("film", (s) => early(s) && s.date === live.date)), (s) => h.on(persona, s, rng, {}, true));
    if (film && h.on(persona, live, rng, {}, true)) return;
    // Only one of the two could be had that night: neither is kept, and another night is tried.
    h.booker.orders.length = before;
  }
  const first = must("early film", persona, h.film(persona, { days: [2, 12], from: "16:30", to: "18:15", adultsOnly: true }, rng));
  const a = h.input.showings.find((s) => s.id === first.showingId)!;
  const late = shuffle(rng, h.open("film", (s) => s.city === a.city && s.date === a.date && s.time >= "20:15" && s.eventId !== a.eventId));
  must("late film the same night", persona, firstOf(late, (s) => h.on(persona, s, rng, {}, true)));
}

function cancelledFilm(h: TicketsHistory, persona: Persona): void {
  const order = must("film order to cancel", persona, h.film(persona, { days: [2, 9] }));
  const showing = h.input.showings.find((s) => s.id === order.showingId)!;
  h.cancel(showing, "A projector fault has closed the screen for the evening.");
}

function cancelledLive(h: TicketsHistory, persona: Persona): void {
  const rng = h.rng(persona);
  // A stop of a tour: a cancelled night of a long run would leave the rest of the run looking doubtful.
  const stops = nearest(persona, shuffle(rng, h.open("live", (s) => h.dayOf(s) >= 3 && h.input.showings.filter((x) => x.eventId === s.eventId && x.venueId === s.venueId).length <= 2)));
  for (const showing of stops) {
    if (!h.on(persona, showing, rng, {}, true)) continue;
    return h.cancel(showing, "The performer is unwell and this date will not be rearranged.");
  }
  must("live night to cancel", persona, null);
}

function rescheduledLive(h: TicketsHistory, persona: Persona): void {
  const rng = h.rng(persona);
  for (const showing of nearest(persona, shuffle(rng, h.open("live", (s) => h.dayOf(s) >= 3 && h.dayOf(s) <= 12)))) {
    const taken = h.booker.orders.length;
    if (!h.on(persona, showing, rng, {}, true)) continue;
    if (h.reschedule(showing, "The venue's stage is being repaired; the performance has moved to a later evening. Tickets stay valid for the new date.")) return;
    // Nowhere to move it: the order is taken back and another night is tried.
    h.booker.orders.length = taken;
  }
  must("live night to move", persona, null);
}

/** A member: the membership, a few evenings out at the member's price, and a film to come, on the members' night when the city has one that fits. */
function member(h: TicketsHistory, persona: Persona, nth: number): void {
  const rng = h.rng(persona, "membership");
  h.join(persona, `${["2026-05", "2026-09", "2027-01"][nth % 3]}-${String(int(rng, 3, 27)).padStart(2, "0")}`);
  pasts(h, persona, 2 + nth, true);
  const options = { member: true };
  must("member's film", persona, h.film(persona, { days: [2, 16], weekday: 3, from: "18:00", options }) ?? h.film(persona, { days: [3, 10], options }));
}

/**
 * A member with no free exchange left: they joined on the 12th, so their membership month runs from 12 February to
 * 11 March, and both of its free exchanges are spent. The film they have coming is after the 12th of March.
 */
function memberSpent(h: TicketsHistory, persona: Persona): void {
  h.join(persona, "2026-11-12");
  const [swapped] = pasts(h, persona, 2, true) as [TicketsOrder, TicketsOrder];
  const free = (from: string, to: string, daysBack: number) => ({ fromShowingId: from, toShowingId: to, fee: 0, difference: 0, free: true, on: ticketsAddDays(h.input.today, -daysBack) });
  swapped.exchanges.push(free(swapped.showingId, swapped.showingId, 13));
  const order = must("member's film after the month turns", persona, h.film(persona, { days: [13, 17], options: { member: true } }));
  const now = h.input.showings.find((s) => s.id === order.showingId)!;
  const before = h.input.showings.filter((s) => s.eventId === now.eventId && s.id !== now.id && h.dayOf(s) >= 0).sort((a, b) => Math.abs(ticketsStartMs(a) - ticketsStartMs(now)) - Math.abs(ticketsStartMs(b) - ticketsStartMs(now)))[0];
  order.exchanges.push(free(before?.id ?? now.id, now.id, 5));
}

/** One exchange a non-member paid for last month, so a history shows what the fee looks like on an order. */
function paidExchange(h: TicketsHistory, order: TicketsOrder): void {
  const fee = TICKETS_POLICY.exchangeFeePerTicket * order.tickets.length;
  order.exchanges.push({ fromShowingId: order.showingId, toShowingId: order.showingId, fee, difference: 0, free: false, on: order.placedAt.slice(0, 10) });
  order.paid = usd(order.paid + fee);
}

/**
 * What each role's history is. A registry: a role added to `TICKETS_ROLES` does not compile until it says here what
 * its personas' orders are.
 */
export const TICKETS_ROLE_HISTORIES: Readonly<Record<TicketsRole, RoleHistory>> = {
  clean: () => undefined,
  "no-account": () => undefined,
  // One long history, to be paged through, and one short.
  past: (h, p, nth) => void pasts(h, p, nth === 0 ? 15 : 5),
  "upcoming-film": (h, p, nth) => {
    const before = pasts(h, p, 1 + (nth % 2));
    if (nth === 0) paidExchange(h, before[0] as TicketsOrder);
    must("upcoming film", p, h.film(p, { days: [3, 12] }));
  },
  "upcoming-flexible": (h, p, nth) => {
    pasts(h, p, 1);
    must("flexible film", p, h.film(p, { days: [4, 14], options: { fare: "flex" }, extras: nth === 0 ? snacksAndCover : parkingOrSnacks }));
  },
  // A film this morning, starting inside two hours of the world's 09:00: too late to exchange, and for the flexible one too late to refund.
  "upcoming-inside-2h": (h, p, nth) => {
    pasts(h, p, 1);
    must("film this morning", p, h.film(p, { days: [0, 0], from: "10:05", to: "10:50", adultsOnly: true, options: { fare: nth === 0 ? "standard" : "flex" } }));
  },
  "upcoming-live": (h, p, nth) => {
    pasts(h, p, 1);
    const rng = h.rng(p);
    const nights = nearest(p, shuffle(rng, h.open("live", (s) => h.dayOf(s) >= 3)));
    must("live night", p, firstOf(nights, (s) => h.on(p, s, rng, nth === 0 ? {} : { tier: h.booker.venue(s).screens[0]!.tiers.at(-1)!.code }, true)));
  },
  twins: (h, p, nth) => (nth === 0 ? sameFilmTwice(h, p) : twoShowsOneNight(h, p)),
  "cancelled-event": (h, p, nth) => (nth === 0 ? cancelledFilm(h, p) : cancelledLive(h, p)),
  "rescheduled-event": (h, p) => rescheduledLive(h, p),
  member,
  "member-spent": (h, p) => memberSpent(h, p),
};
