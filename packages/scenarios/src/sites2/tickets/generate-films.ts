import { int, shuffle, substream, type Rng } from "../../prng.js";
import { ticketsAddDays, ticketsShiftTime, ticketsWeekday } from "./policy.js";
import { ticketsBandOf } from "./pricing.js";
import type { TicketsEvent, TicketsFormat, TicketsScreen, TicketsShowing, TicketsVenue } from "./types.js";

/** How many days of showtimes there are, counted from the world's today. */
export const TICKETS_WINDOW_DAYS = 21;

/** A film's run: the days (0 is the world's today) it opens and closes on, and how often a cinema that has it shows it. */
export interface TicketsFilmRun {
  film: TicketsEvent;
  open: number;
  close: number;
  weight: number;
}

/**
 * Programmes change on Fridays: the window is the tail of one week, two whole weeks and the head of a fourth.
 * `[first day, last day]` of each.
 */
const WEEKS: readonly (readonly [number, number])[] = [[0, 3], [4, 10], [11, 17], [18, 20]];
/** When each screen of a cinema starts its day, so no two start together and the first is under an hour from the world's 09:00. */
const FIRST_SHOW = ["09:40", "10:05", "10:25", "10:50"] as const;
/** Trailers before a film and the turnaround after it, in minutes. */
const BETWEEN_SHOWS = 45;
const LAST_START = 21 * 60 + 50;
const FORMAT_SURCHARGE: Readonly<Record<Exclude<TicketsFormat, "live">, number>> = { "2d": 0, "3d": 3, large: 5.5 };
const TIER_SURCHARGE = { standard: 0, premium: 3, recliner: 6 } as const;
const MEMBER_NIGHT = { weekday: 3, from: "18:00", saving: 4 } as const;

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Which films are running when: fifteen all through the window, eleven leaving after the first or second week, fourteen opening on one of the three Fridays. */
export function ticketsFilmRuns(seed: number, films: readonly TicketsEvent[]): TicketsFilmRun[] {
  const rng = substream(seed, "tickets:programme:runs");
  return shuffle(rng, films).map((film, i) => {
    const [open, close] = i < 15 ? [int(rng, -45, -4), 99] : i < 21 ? [int(rng, -50, -20), 3] : i < 26 ? [int(rng, -50, -15), 10] : i < 32 ? [4, 99] : i < 37 ? [11, 99] : [18, 99];
    return { film, open, close, weight: int(rng, 1, 5) };
  });
}

/** A draw without replacement in which a run of weight 5 tends to come before one of weight 1. */
const byWeight = (rng: Rng, runs: readonly TicketsFilmRun[]): TicketsFilmRun[] =>
  runs
    .map((run) => ({ run, key: rng() ** (1 / run.weight) }))
    .sort((a, b) => b.key - a.key)
    .map((x) => x.run);

/**
 * One cinema's programme for one week: most of last week's films that are still running, and enough new ones that
 * there is always something for children, something for adults only and, at a flagship, something for the Vista screen.
 */
function programme(rng: Rng, runs: readonly TicketsFilmRun[], week: readonly [number, number], previous: readonly TicketsFilmRun[], booked: readonly TicketsFilmRun[], size: number, vista: boolean): TicketsFilmRun[] {
  const running = runs.filter((r) => r.open <= week[0] && r.close >= week[1]);
  const out = [...booked];
  for (const r of previous) if (running.includes(r) && !out.includes(r) && rng() < 0.75) out.push(r);
  const pool = byWeight(rng, running.filter((r) => !out.includes(r)));
  const atLeast = (n: number, fits: (r: TicketsFilmRun) => boolean) => {
    for (const r of pool) {
      if (out.filter(fits).length >= n) return;
      if (fits(r) && !out.includes(r)) out.push(r);
    }
  };
  atLeast(2, (r) => r.film.ageRule === "U" || r.film.ageRule === "PG");
  atLeast(2, (r) => r.film.ageRule === "15" || r.film.ageRule === "18");
  atLeast(1, (r) => r.film.ageRule === "12A");
  if (vista) atLeast(3, (r) => r.film.formats.includes("large"));
  for (const r of pool) if (out.length < size && !out.includes(r)) out.push(r);
  return out;
}

/**
 * Which cinemas must show which films each week, before any cinema chooses the rest of its programme: every film
 * that is running is booked into two cinemas, so no film of the forty is left without a showing while it runs.
 * By week, then by cinema.
 */
function bookings(seed: number, runs: readonly TicketsFilmRun[], cinemas: number): TicketsFilmRun[][][] {
  const rng = substream(seed, "tickets:programme:bookings");
  return WEEKS.map((week) => {
    const byCinema: TicketsFilmRun[][] = Array.from({ length: cinemas }, () => []);
    shuffle(rng, runs.filter((r) => r.open <= week[0] && r.close >= week[1])).forEach((run, k) => {
      // Two cinemas half the list apart: the list goes city by city, so they are in different cities.
      byCinema[k % cinemas]!.push(run);
      byCinema[(k + Math.floor(cinemas / 2) + 1) % cinemas]!.push(run);
    });
    return byCinema;
  });
}

type Slot = { run: TicketsFilmRun; time: string; format: Exclude<TicketsFormat, "live"> };
type Placed = Slot & { day: number; screen: TicketsScreen; last: boolean };

/**
 * A film in a cinema's programme that the week's schedule happened to leave out takes the last showing of an
 * evening on a standard screen, from the film shown most: the last, so nothing after it has to move.
 */
function showEveryFilm(week: Placed[], films: readonly TicketsFilmRun[]): void {
  const count = (run: TicketsFilmRun) => week.filter((p) => p.run.film === run.film).length;
  for (const missing of films.filter((r) => count(r) === 0)) {
    const spare = week.filter((p) => p.last && p.screen.kind !== "large" && count(p.run) > 1).sort((a, b) => count(b.run) - count(a.run) || a.day - b.day)[0];
    if (spare) [spare.run, spare.format] = [missing, "2d"];
  }
}

/** One screen's day: films back to back from its first start, children's films by day and adults-only ones at night. */
function screenDay(rng: Rng, screen: TicketsScreen, screenIndex: number, films: readonly TicketsFilmRun[]): Slot[] {
  const forScreen = screen.kind === "large" && films.some((r) => r.film.formats.includes("large")) ? films.filter((r) => r.film.formats.includes("large")) : films;
  const slots: Slot[] = [];
  let at = minutes(FIRST_SHOW[screenIndex] ?? "10:50");
  let last: TicketsFilmRun | undefined;
  while (at <= LAST_START) {
    const day = at < 17 * 60;
    const weighted = forScreen
      .filter((r) => r !== last && !(r.film.ageRule === "18" && at < 18 * 60))
      .map((r) => ({ ...r, weight: r.weight * (day && (r.film.ageRule === "U" || r.film.ageRule === "PG") ? 3 : 1) * (at >= 20 * 60 && r.film.ageRule === "U" ? 0.15 : 1) }));
    const run = byWeight(rng, weighted)[0];
    if (!run) break;
    last = forScreen.find((r) => r.film === run.film);
    const format = screen.kind === "large" ? (run.film.formats.includes("large") ? "large" : "2d") : run.film.formats.includes("3d") && rng() < 0.3 ? "3d" : "2d";
    slots.push({ run: last ?? run, time: clock(at), format });
    at = Math.ceil((at + run.film.runtimeMinutes + BETWEEN_SHOWS) / 5) * 5;
  }
  return slots;
}

/** The accessible screenings of one cinema's week: three captioned ones of different films, and a relaxed one each weekend morning it has a film for children. */
function markAccess(rng: Rng, showings: TicketsShowing[], runs: ReadonlyMap<string, TicketsFilmRun>): void {
  const captioned = new Set<string>();
  for (const s of shuffle(rng, showings.filter((x) => x.time >= "12:00" && x.time <= "20:30"))) {
    if (captioned.size >= 3) break;
    if (captioned.has(s.eventId)) continue;
    captioned.add(s.eventId);
    s.access.push("captioned");
  }
  const mornings = showings.filter((s) => s.time < "12:30" && [0, 6].includes(ticketsWeekday(s.date)) && ["U", "PG"].includes(runs.get(s.eventId)?.film.ageRule ?? ""));
  const relaxed = mornings.length ? mornings[int(rng, 0, mornings.length - 1)] : undefined;
  if (relaxed) relaxed.access.push("relaxed");
}

/**
 * Every film showing of the window, cinema by cinema: an id counted in the order they are made (so one cinema's
 * schedule moves no other's ids), the band its date and time put it in, its prices by tier, and no seat sold yet.
 */
export function ticketsFilmShowings(seed: number, cinemas: readonly TicketsVenue[], runs: readonly TicketsFilmRun[], today: string): TicketsShowing[] {
  const byEvent = new Map(runs.map((r) => [r.film.id, r]));
  const booked = bookings(seed, runs, cinemas.length);
  const out: TicketsShowing[] = [];
  cinemas.forEach((venue, venueIndex) => {
    const rng = substream(seed, `tickets:schedule:${venue.id}`);
    const base = 11.5 + 0.5 * int(rng, 0, 3);
    let films: TicketsFilmRun[] = [];
    let counter = (venueIndex + 1) * 1000;
    for (const [w, week] of WEEKS.entries()) {
      films = programme(rng, runs, week, films, booked[w]![venueIndex]!, venue.screens.length === 4 ? 9 : 7, venue.screens.some((s) => s.kind === "large"));
      const placed: Placed[] = [];
      for (let day = week[0]; day <= week[1]; day++) {
        venue.screens.forEach((screen, screenIndex) => {
          const slots = screenDay(rng, screen, screenIndex, films);
          placed.push(...slots.map((slot, i) => ({ ...slot, day, screen, last: i === slots.length - 1 })));
        });
      }
      showEveryFilm(placed, films);
      const ofWeek = placed.map((slot): TicketsShowing => {
        const date = ticketsAddDays(today, slot.day);
        const adult = base + FORMAT_SURCHARGE[slot.format];
        return {
          id: `sh-${String(++counter).padStart(5, "0")}`,
          eventId: slot.run.film.id,
          venueId: venue.id,
          screenId: slot.screen.id,
          city: venue.city,
          date,
          time: slot.time,
          doorsTime: ticketsShiftTime(slot.time, -15),
          format: slot.format,
          access: rng() < 0.55 ? ["audio-described"] : [],
          band: ticketsBandOf("cinema", date, slot.time),
          prices: { standard: adult + TIER_SURCHARGE.standard, premium: adult + TIER_SURCHARGE.premium, recliner: adult + TIER_SURCHARGE.recliner },
          memberSaving: ticketsWeekday(date) === MEMBER_NIGHT.weekday && slot.time >= MEMBER_NIGHT.from ? MEMBER_NIGHT.saving : null,
          status: "scheduled",
          change: null,
          sold: [],
          areaSold: {},
        };
      });
      markAccess(rng, ofWeek, byEvent);
      out.push(...ofWeek);
    }
  });
  return out;
}
