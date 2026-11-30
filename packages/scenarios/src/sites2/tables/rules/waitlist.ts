import type { Restaurant, WaitlistEntry } from "../types.js";
import { TABLES_CLOCK, hoursUntil, isDate, isTime, lastBookableDate, problem, sayDate, type Clock, type Problem } from "./clock.js";
import { closedOn, serviceAt } from "./hours.js";
import { offerFor, partyLimitProblem, type DayState } from "./offer.js";
import { areasOf } from "./seating.js";

/** What a person waits for, or asks a private room for: a party at a restaurant at a time. */
export interface PartyAsk {
  date: string;
  time: string;
  partySize: number;
  children: number;
}

/** Why nobody could have a table then at all, whatever is free: the date, the hours. Shared by the waitlist and private dining. */
function whenProblem(restaurant: Restaurant, ask: PartyAsk, clock: Clock): Problem | null {
  if (!isDate(ask.date) || !isTime(ask.time)) return problem("BAD_REQUEST", "a date is YYYY-MM-DD and a time HH:MM", 400);
  if (!Number.isInteger(ask.partySize) || ask.partySize < 1 || ask.children < 0 || ask.children >= ask.partySize) return problem("BAD_PARTY", "a party is one or more guests, at least one of them an adult");
  if (ask.date < clock.today || hoursUntil(ask.date, ask.time, clock) <= 0) return problem("IN_THE_PAST", `${sayDate(ask.date)} at ${ask.time} has already passed`);
  if (ask.date > lastBookableDate(clock)) return problem("OUTSIDE_BOOKING_WINDOW", `tables can be booked up to ${sayDate(lastBookableDate(clock))}`);
  const closed = closedOn(restaurant, ask.date);
  if (closed) return problem("RESTAURANT_CLOSED", `${restaurant.name} is ${closed.reason}`);
  return serviceAt(restaurant, ask.date, ask.time) ? null : problem("NOT_A_SEATING_TIME", `${restaurant.name} does not seat at ${ask.time} on ${sayDate(ask.date)}`);
}

/** The entries still in line for one slot, in the order they joined. */
export const lineFor = (entries: readonly WaitlistEntry[], slot: Pick<WaitlistEntry, "restaurantId" | "date" | "time">): WaitlistEntry[] =>
  entries.filter((e) => e.status === "waiting" && e.restaurantId === slot.restaurantId && e.date === slot.date && e.time === slot.time).sort((a, b) => a.seq - b.seq);

/** An entry's place in line: 1 is next. Null once it has left the line. */
export function positionOf(entries: readonly WaitlistEntry[], entry: WaitlistEntry): number | null {
  if (entry.status !== "waiting") return null;
  return lineFor(entries, entry).filter((e) => e.seq < entry.seq).length + 1;
}

/**
 * Why a party cannot join the line for a slot, or null when it can. A waitlist is for a slot that is full: where any
 * area the party may sit in has a table, the answer is to book it.
 */
export function waitlistProblem(restaurant: Restaurant, ask: PartyAsk, email: string, day: DayState, entries: readonly WaitlistEntry[], clock: Clock = TABLES_CLOCK): Problem | null {
  const when = whenProblem(restaurant, ask, clock) ?? partyLimitProblem(restaurant, ask.partySize);
  if (when) return when;
  const offers = areasOf(restaurant).map((a) => offerFor(restaurant, { ...ask, restaurantId: restaurant.id, area: a.kind, menuId: null, pairing: false }, day, clock));
  if (offers.some((o) => o.ok)) return problem("TABLE_AVAILABLE", `${restaurant.name} has a table for ${ask.partySize} at ${ask.time} on ${sayDate(ask.date)}: there is no line to join`, 409);
  // Waiting helps only where a table could come free: a party no area would seat even empty is told why instead.
  const refusals = offers.flatMap((o) => (o.ok ? [] : [o.problem]));
  if (!refusals.some((p) => p.code === "NO_TABLE") && refusals[0]) return refusals[0];
  const already = lineFor(entries, { restaurantId: restaurant.id, date: ask.date, time: ask.time }).some((e) => e.email === email);
  return already ? problem("ALREADY_WAITING", "you are already in line for that table", 409) : null;
}

/** Why a party cannot ask a restaurant for private dining, or null when it can: it is for parties too large to book online. */
export function privateDiningProblem(restaurant: Restaurant, ask: PartyAsk, clock: Clock = TABLES_CLOCK): Problem | null {
  const when = whenProblem(restaurant, ask, clock);
  if (when) return when;
  const { privateDining, maxOnlineParty } = restaurant.policy;
  if (!privateDining) return problem("NO_PRIVATE_DINING", `${restaurant.name} does not take private dining requests`);
  if (ask.partySize <= maxOnlineParty) return problem("BOOK_ONLINE", `a party of ${ask.partySize} books a table online at ${restaurant.name}: private dining is for more than ${maxOnlineParty}`);
  return ask.partySize > privateDining.maxParty ? problem("PARTY_TOO_LARGE", `${restaurant.name} takes private parties of up to ${privateDining.maxParty}`) : null;
}
