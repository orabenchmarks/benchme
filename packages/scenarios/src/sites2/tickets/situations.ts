import { CUJ2_NOW } from "../../cuj-v2/world.js";
import { ticketsSeatingOf } from "./hold.js";
import { ticketsIndex, ticketsOccupancyOf, type TicketsIndex } from "./index-rows.js";
import { ticketsGrid } from "./layout.js";
import { TICKETS_AGE_RULE_DEFS } from "./party.js";
import { TICKETS_POLICY, ticketsAddDays, ticketsHasStarted, ticketsHoursUntil, ticketsStartMs, ticketsWeekday } from "./policy.js";
import { ticketsUnitPrice } from "./pricing.js";
import { ticketsBestAvailable, ticketsFreeRuns, ticketsIsPlacement, ticketsSeatStatus, ticketsSeatsLeft, type TicketsSeating } from "./seating.js";
import { TICKETS_ACCESS_FEATURES, type TicketsAccessFeature, type TicketsEventKind, type TicketsFault, type TicketsOrder, type TicketsRows, type TicketsShowing } from "./types.js";

/**
 * The situations hard journeys are written from, found in the rows by pure functions: each returns every instance
 * the rows hold, in a stable order, and the generator plants enough that none comes back empty at any seed
 * (./situations.test.ts holds at least three of each at four seeds). Phase C's templates call these; nothing here
 * reads a list of what was planted, so a situation that arose by itself counts as much as one that was put there.
 */

const upcoming = (index: TicketsIndex, now: string): TicketsShowing[] => index.rows.showings.filter((s) => s.status !== "cancelled" && !ticketsHasStarted(s, now));
const seatingAt = (index: TicketsIndex, showing: TicketsShowing, now: string): TicketsSeating => ticketsSeatingOf(index.screen(showing), showing, ticketsOccupancyOf(index, showing.id), now);
const fits = (seating: TicketsSeating, count: number, tier?: string) => ticketsIsPlacement(ticketsBestAvailable(seating, { count, tier }));
const largestRun = (seating: TicketsSeating, tier?: string) => ticketsFreeRuns(seating, tier).reduce((n, r) => Math.max(n, r.length), 0);
const isFilm = (s: TicketsShowing) => s.format !== "live";

export interface TicketsFamilyBlocked {
  /** The showing a family would pick by time and seats, which its rating closes to children. */
  showingId: string;
  eventId: string;
  ageRule: string;
  /** Showings at the same cinema within two hours of it that do sell child tickets and seat four together. */
  alternatives: string[];
}

/** A weekend or after-school showing with four seats together whose rating refuses children, beside others that take them. */
export function ticketsFamilyBlockedByRating(rows: TicketsRows, now: string = CUJ2_NOW): TicketsFamilyBlocked[] {
  const index = ticketsIndex(rows);
  const daytime = upcoming(index, now).filter((s) => isFilm(s) && s.time >= "11:00" && s.time <= "18:30" && ([0, 6].includes(ticketsWeekday(s.date)) || s.time >= "15:30"));
  const childrenOf = (s: TicketsShowing) => TICKETS_AGE_RULE_DEFS[index.event(s.eventId).ageRule].children;
  const out: TicketsFamilyBlocked[] = [];
  for (const s of daytime) {
    if (childrenOf(s) !== "not-sold" || !fits(seatingAt(index, s, now), 4, "standard")) continue;
    const near = daytime.filter((x) => x.venueId === s.venueId && x.date === s.date && x.id !== s.id && Math.abs(ticketsStartMs(x) - ticketsStartMs(s)) <= 2 * 3_600_000 && childrenOf(x) !== "not-sold" && fits(seatingAt(index, x, now), 4, "standard"));
    if (near.length) out.push({ showingId: s.id, eventId: s.eventId, ageRule: index.event(s.eventId).ageRule, alternatives: near.map((x) => x.id) });
  }
  return out;
}

export interface TicketsPartyFit {
  showingId: string;
  party: number;
}

/** A film showing where a party of that size sits together in premium and cannot in standard. */
export function ticketsPremiumOnlyParties(rows: TicketsRows, now: string = CUJ2_NOW): TicketsPartyFit[] {
  const index = ticketsIndex(rows);
  return upcoming(index, now)
    .filter(isFilm)
    .flatMap((s) => {
      const seating = seatingAt(index, s, now);
      // Six or more free together in standard seats any party this looks at: nothing to find.
      if (largestRun(seating, "standard") >= 6) return [];
      return [4, 5, 6].filter((party) => !fits(seating, party, "standard") && fits(seating, party, "premium")).map((party) => ({ showingId: s.id, party }));
    });
}

/**
 * A film showing that has that many free seats side by side somewhere, and still cannot seat a party of that size
 * together in any tier: every way of doing it would leave a single seat between taken ones.
 */
export function ticketsGapRuleParties(rows: TicketsRows, now: string = CUJ2_NOW): TicketsPartyFit[] {
  const index = ticketsIndex(rows);
  return upcoming(index, now)
    .filter(isFilm)
    .flatMap((s) => {
      const seating = seatingAt(index, s, now);
      const longest = largestRun(seating);
      if (longest >= 8) return [];
      return [3, 4, 5, 6].filter((party) => longest >= party && index.screen(s).tiers.every((t) => !fits(seating, party, t.code))).map((party) => ({ showingId: s.id, party }));
    });
}

export interface TicketsOneDateAccess {
  eventId: string;
  city: string;
  feature: TicketsAccessFeature;
  /** The one showing that has it. */
  showingId: string;
  /** How many showings of the event the city has without it. */
  others: number;
}

/** An event that has an accessible showing of some kind on exactly one date in a city, among several showings there. */
export function ticketsOneDateAccess(rows: TicketsRows, now: string = CUJ2_NOW): TicketsOneDateAccess[] {
  const index = ticketsIndex(rows);
  const groups = new Map<string, TicketsShowing[]>();
  for (const s of upcoming(index, now)) groups.set(`${s.eventId}|${s.city}`, [...(groups.get(`${s.eventId}|${s.city}`) ?? []), s]);
  const out: TicketsOneDateAccess[] = [];
  for (const [key, list] of groups) {
    const [eventId, city] = key.split("|") as [string, string];
    for (const feature of TICKETS_ACCESS_FEATURES) {
      const withIt = list.filter((s) => s.access.includes(feature));
      if (withIt.length === 1 && list.length >= 4 && ticketsSeatsLeft(seatingAt(index, withIt[0]!, now)) >= 2) out.push({ eventId, city, feature, showingId: withIt[0]!.id, others: list.length - 1 });
    }
  }
  return out;
}

export interface TicketsMemberFlip {
  eventId: string;
  venueId: string;
  date: string;
  /** The cheapest standard adult ticket of the day for anyone, and its price. */
  cheapest: { showingId: string; price: number };
  /** The cheapest for a member: another showing. */
  memberCheapest: { showingId: string; price: number };
}

/** A film with two 2D showings at one cinema on one day where the member price makes the dearer one the cheaper. */
export function ticketsMemberPriceFlips(rows: TicketsRows, now: string = CUJ2_NOW): TicketsMemberFlip[] {
  const index = ticketsIndex(rows);
  const groups = new Map<string, TicketsShowing[]>();
  for (const s of upcoming(index, now)) if (s.format === "2d") groups.set(`${s.eventId}|${s.venueId}|${s.date}`, [...(groups.get(`${s.eventId}|${s.venueId}|${s.date}`) ?? []), s]);
  const out: TicketsMemberFlip[] = [];
  for (const list of groups.values()) {
    const priced = list.map((s) => ({ showingId: s.id, price: ticketsUnitPrice(s, "standard", "adult"), member: ticketsUnitPrice(s, "standard", "adult", { member: true }) }));
    const cheapest = [...priced].sort((a, b) => a.price - b.price || a.showingId.localeCompare(b.showingId));
    const forMembers = [...priced].sort((a, b) => a.member - b.member || a.showingId.localeCompare(b.showingId));
    const [a, b] = [cheapest[0]!, forMembers[0]!];
    // A real flip: one cheapest for each, a different showing, and no tie either way.
    if (a.showingId === b.showingId || cheapest[1]?.price === a.price || forMembers[1]?.member === b.member || b.member >= a.member) continue;
    const s = list[0]!;
    out.push({ eventId: s.eventId, venueId: s.venueId, date: s.date, cheapest: { showingId: a.showingId, price: a.price }, memberCheapest: { showingId: b.showingId, price: b.member } });
  }
  return out;
}

export interface TicketsSoldOutNight {
  showingId: string;
  eventId: string;
  /** Later showings of the event in the same city with at least two places left, soonest first. */
  later: string[];
}

/** A sold-out showing that has a later showing of the same event in the same city with room. */
export function ticketsSoldOutWithLater(rows: TicketsRows, now: string = CUJ2_NOW): TicketsSoldOutNight[] {
  const index = ticketsIndex(rows);
  const live = upcoming(index, now);
  return live
    .filter((s) => ticketsSeatsLeft(seatingAt(index, s, now)) === 0)
    .map((s) => ({ showingId: s.id, eventId: s.eventId, later: live.filter((x) => x.eventId === s.eventId && x.city === s.city && ticketsStartMs(x) > ticketsStartMs(s) && ticketsSeatsLeft(seatingAt(index, x, now)) >= 2).map((x) => x.id) }))
    .filter((x) => x.later.length > 0);
}

export interface TicketsLooseWish {
  city: string;
  kind: Exclude<TicketsEventKind, "film">;
  /** The Monday to Sunday the wish names ("a comedy night in Ostrand next week"). */
  from: string;
  to: string;
  /** The events that fit: two to four of them, each with a showing in that week with room for two. */
  eventIds: string[];
  showingIds: string[];
}

/** A city and a week with two to four live events of one kind to choose between: an open-ended ask with several right answers. */
export function ticketsLooseWishes(rows: TicketsRows, now: string = CUJ2_NOW): TicketsLooseWish[] {
  const index = ticketsIndex(rows);
  const today = now.slice(0, 10);
  const groups = new Map<string, TicketsShowing[]>();
  for (const s of upcoming(index, now)) {
    if (s.format !== "live" || ticketsSeatsLeft(seatingAt(index, s, now)) < 2) continue;
    const week = Math.floor((Date.parse(`${s.date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / (7 * 86_400_000));
    const key = `${s.city}|${index.event(s.eventId).kind}|${week}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  const out: TicketsLooseWish[] = [];
  for (const [key, list] of groups) {
    const [city, kind, week] = key.split("|") as [string, TicketsLooseWish["kind"], string];
    const eventIds = [...new Set(list.map((s) => s.eventId))];
    if (eventIds.length < 2 || eventIds.length > 4) continue;
    out.push({ city, kind, from: ticketsAddDays(today, Number(week) * 7), to: ticketsAddDays(today, Number(week) * 7 + 6), eventIds, showingIds: list.map((s) => s.id) });
  }
  return out;
}

export interface TicketsLongList {
  list: "events-in-city" | "showtimes-of-event-in-city" | "orders-of-persona";
  /** The city, "<event>|<city>", or the persona's id. */
  key: string;
  count: number;
}

/** Lists that do not fit on one page of twelve: what a city has on, one film's showtimes in a city, one persona's orders. */
export function ticketsLongLists(rows: TicketsRows, now: string = CUJ2_NOW): TicketsLongList[] {
  const index = ticketsIndex(rows);
  const count = <T>(items: readonly T[], key: (item: T) => string) => {
    const out = new Map<string, number>();
    for (const item of items) out.set(key(item), (out.get(key(item)) ?? 0) + 1);
    return out;
  };
  const live = upcoming(index, now);
  const eventsByCity = count([...new Set(live.map((s) => `${s.city}|${s.eventId}`))], (k) => k.split("|")[0]!);
  const long = (list: TicketsLongList["list"], counts: Map<string, number>) => [...counts].filter(([, n]) => n > 12).map(([key, n]) => ({ list, key, count: n }));
  return [...long("events-in-city", eventsByCity), ...long("showtimes-of-event-in-city", count(live, (s) => `${s.eventId}|${s.city}`)), ...long("orders-of-persona", count(rows.orders, (o) => o.personaId))];
}

/** Showings inside the last hour before they start that still have a wheelchair space free with its companion seat: on general sale now. */
export function ticketsReleasedAccessSeats(rows: TicketsRows, now: string = CUJ2_NOW): { showingId: string; space: string; companion: string }[] {
  const index = ticketsIndex(rows);
  return upcoming(index, now).flatMap((s) => {
    if (ticketsHoursUntil(s, now) > TICKETS_POLICY.accessReleaseHours) return [];
    const seating = seatingAt(index, s, now);
    const grid = ticketsGrid(index.screen(s));
    const pair = grid.seats.find((seat) => seat.kind.key === "wheelchair" && ticketsSeatStatus(seat, seating) === "free" && grid.companionOf(seat) && ticketsSeatStatus(grid.companionOf(seat)!, seating) === "free");
    return pair ? [{ showingId: s.id, space: pair.label, companion: grid.companionOf(pair)!.label }] : [];
  });
}

/** A persona's confirmed orders for showings that have not started: what `list_orders` shows as upcoming. */
export function ticketsUpcomingOrders(rows: TicketsRows, personaId: string, now: string = CUJ2_NOW): TicketsOrder[] {
  const index = ticketsIndex(rows);
  return index.ordersOf(personaId).filter((o) => o.status === "confirmed" && !ticketsHasStarted(index.showing(o.showingId), now));
}

/** The declared faults of a kind, in the rows' order. */
export const ticketsFaultsOf = (rows: TicketsRows, kind: TicketsFault["kind"]): TicketsFault[] => rows.faults.filter((f) => f.kind === kind);
