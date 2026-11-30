import { int, shuffle, substream, type Rng } from "../../prng.js";
import type { TicketsFilmRun } from "./generate-films.js";
import { ticketsGrid, type TicketsSeat } from "./layout.js";
import { ticketsStartMs, ticketsWeekday } from "./policy.js";
import type { TicketsScreen, TicketsShowing, TicketsVenue } from "./types.js";

/** The showings whose seats were arranged on purpose, by what for. The history and the faults keep off them. */
export interface TicketsPlanted {
  premiumOnly: string[];
  gapOnly: string[];
  soldOut: string[];
}

const GROUP_SIZES = [1, 2, 2, 2, 3, 3, 4] as const;
const general = (seat: TicketsSeat) => seat.kind.sellable && !seat.kind.access;

/** How full a showing is when a workspace opens, as a share of its seats: fuller in the evening, at the weekend and for the films a cinema shows most. */
function fullness(rng: Rng, showing: TicketsShowing, weight: number, day: number): number {
  if (showing.format === "live") return Math.min(0.94, (0.45 + rng() * 0.45) * (1 - day / 60));
  const t = showing.time;
  const [low, high] = t < "12:00" ? [0.03, 0.15] : t < "17:00" ? [0.1, 0.35] : t < "21:30" ? [0.3, 0.7] : [0.15, 0.45];
  const weekday = ticketsWeekday(showing.date);
  const weekend = weekday === 0 || weekday === 6 || (weekday === 5 && t >= "17:00");
  return Math.min(0.94, (low + rng() * (high - low)) * (weekend ? 1.25 : 1) * (0.6 + weight * 0.1) * (1 - day / 45));
}

/** Seats sold to the public in small groups side by side, until the share is reached: recliners go in whole pairs, and wheelchair spaces stay free. */
function sellGroups(rng: Rng, screen: TicketsScreen, share: number): string[] {
  const grid = ticketsGrid(screen);
  const target = Math.round(grid.seats.filter(general).length * share);
  const sold = new Set<string>();
  for (let tries = target * 6 + 20; sold.size < target && tries > 0; tries--) {
    const row = grid.rows[int(rng, 0, grid.rows.length - 1)]!;
    const size = GROUP_SIZES[int(rng, 0, GROUP_SIZES.length - 1)]!;
    const block = row.slice(int(rng, 0, row.length - 1)).slice(0, size);
    if (block.length < size || !block.every((s, i) => general(s) && !sold.has(s.label) && (i === 0 || block[i - 1]!.pos + 1 === s.pos))) continue;
    if (block.some((s) => s.kind.paired) && !block.every((s) => block.includes(grid.partner(s) as TicketsSeat))) continue;
    block.forEach((s) => sold.add(s.label));
  }
  return grid.seats.filter((s) => sold.has(s.label)).map((s) => s.label);
}

/** Each unbroken stretch of ordinary seats of one tier in a row: what a pattern of sales is laid over. */
function blocks(screen: TicketsScreen): TicketsSeat[][] {
  const out: TicketsSeat[][] = [];
  for (const row of ticketsGrid(screen).rows) {
    let block: TicketsSeat[] = [];
    for (const seat of row) {
      const last = block[block.length - 1];
      if (general(seat) && (!last || (last.pos + 1 === seat.pos && last.tier === seat.tier))) block.push(seat);
      else {
        if (block.length) out.push(block);
        block = general(seat) ? [seat] : [];
      }
    }
    if (block.length) out.push(block);
  }
  return out;
}

const soldWhere = (screen: TicketsScreen, sells: (block: TicketsSeat[], i: number, nth: number) => boolean): string[] => {
  const seen = new Map<string, number>();
  return blocks(screen).flatMap((block) => {
    const nth = seen.get(block[0]!.tier) ?? 0;
    seen.set(block[0]!.tier, nth + 1);
    return block.filter((_, i) => sells(block, i, nth)).map((s) => s.label);
  });
};

/**
 * A party of four or six fits together only in premium: every standard stretch has at most three free seats side by
 * side, the recliners are gone, and one premium row has six free in the middle with sold seats either side.
 */
const premiumOnlyPattern = (screen: TicketsScreen): string[] =>
  soldWhere(screen, (block, i, nth) => {
    const tier = block[0]!.tier;
    if (tier === "recliner") return true;
    if (tier !== "premium") return i % 4 === 3;
    const first = Math.floor((block.length - 6) / 2);
    return nth > 0 || block.length < 8 || i < first || i >= first + 6;
  });

/**
 * A party of four fits together nowhere without leaving a single seat between taken ones: the only free stretches
 * of four or more are of exactly five, with a sold seat at each end. Three fit, and so do five.
 */
const gapOnlyPattern = (screen: TicketsScreen): string[] =>
  soldWhere(screen, (block, i) => {
    if (block[0]!.tier === "recliner") return true;
    if (block.length < 7) return i % 4 === 0;
    return i === 0 || i === 6 || (i > 6 && (i - 7) % 4 === 3);
  });

/** Every seat on general sale, and every standing place. */
const soldOutPattern = (screen: TicketsScreen): string[] => ticketsGrid(screen).seats.filter(general).map((s) => s.label);

type Venues = ReadonlyMap<string, TicketsVenue>;
const screenOf = (venues: Venues, showing: TicketsShowing) => venues.get(showing.venueId)!.screens.find((s) => s.id === showing.screenId)!;

/** One showing a city from the candidates, in the seed's order: a situation is planted in every city. */
function onePerCity(rng: Rng, candidates: readonly TicketsShowing[], taken: Set<string>): TicketsShowing[] {
  const cities = new Set<string>();
  return shuffle(rng, candidates).filter((s) => {
    if (cities.has(s.city) || taken.has(s.id)) return false;
    cities.add(s.city);
    taken.add(s.id);
    return true;
  });
}

/**
 * Sells every showing's seats as a workspace finds them, in place, and plants the seating situations the hard
 * journeys need, in every city at every seed: parties that fit only in premium, parties that fit only by breaking
 * the single-seat rule, and sold-out nights that have a later showing with room.
 */
export function ticketsSellSeats(seed: number, venues: readonly TicketsVenue[], showings: TicketsShowing[], runs: readonly TicketsFilmRun[], today: string): TicketsPlanted {
  const byId: Venues = new Map(venues.map((v) => [v.id, v]));
  const weightOf = new Map(runs.map((r) => [r.film.id, r.weight]));
  const dayOf = (s: TicketsShowing) => Math.round((ticketsStartMs({ date: s.date, time: "00:00" }) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  for (const showing of showings) {
    const rng = substream(seed, `tickets:sold:${showing.id}`);
    const screen = screenOf(byId, showing);
    const share = fullness(rng, showing, weightOf.get(showing.eventId) ?? 3, dayOf(showing));
    showing.sold = sellGroups(rng, screen, share);
    showing.areaSold = Object.fromEntries(screen.areas.map((a) => [a.code, Math.round(a.capacity * share)]));
  }

  const rng = substream(seed, "tickets:planted");
  const taken = new Set<string>();
  const films = showings.filter((s) => s.format !== "live");
  const evening = films.filter((s) => dayOf(s) >= 2 && dayOf(s) <= 16 && s.time >= "17:00" && s.time <= "20:45");
  const plant = (list: TicketsShowing[], pattern: (screen: TicketsScreen) => string[]) =>
    list.map((s) => {
      s.sold = pattern(screenOf(byId, s));
      return s.id;
    });

  const premiumOnly = plant(onePerCity(rng, evening, taken), premiumOnlyPattern);
  const gapOnly = plant(onePerCity(rng, evening, taken), gapOnlyPattern);

  // A sold-out film showing has the same film at the same cinema later that day or the next, with room.
  const hasLater = (s: TicketsShowing) => films.some((x) => x.eventId === s.eventId && x.venueId === s.venueId && !taken.has(x.id) && ticketsStartMs(x) > ticketsStartMs(s) && dayOf(x) - dayOf(s) <= 1);
  const soldOutFilms = onePerCity(rng, evening.filter((s) => [5, 6].includes(ticketsWeekday(s.date)) && hasLater(s)), taken);
  // A sold-out live night has a later night of the same event somewhere.
  const live = showings.filter((s) => s.format === "live");
  const laterNight = (s: TicketsShowing) => live.some((x) => x.eventId === s.eventId && ticketsStartMs(x) > ticketsStartMs(s));
  const soldOutLive = onePerCity(rng, live.filter((s) => dayOf(s) >= 2 && laterNight(s)), taken);
  const soldOut = plant([...soldOutFilms, ...soldOutLive], soldOutPattern);
  for (const s of soldOutLive) s.areaSold = Object.fromEntries(screenOf(byId, s).areas.map((a) => [a.code, a.capacity]));
  return { premiumOnly, gapOnly, soldOut };
}
