import { shuffle, substream, type Rng } from "../../prng.js";
import { TICKETS_LIVE, type TicketsLiveEntry } from "./catalog-live.js";
import { ticketsSlug } from "./generate-venues.js";
import { ticketsAddDays, ticketsShiftTime } from "./policy.js";
import { ticketsBandOf } from "./pricing.js";
import type { TicketsAccessFeature, TicketsShowing, TicketsVenue } from "./types.js";

/** When each kind of live event starts, and how long before that the doors open. */
const TIMES: Readonly<Record<TicketsLiveEntry["kind"], { start: string; doorsBefore: number }>> = {
  concert: { start: "20:00", doorsBefore: 60 },
  theatre: { start: "19:30", doorsBefore: 45 },
  comedy: { start: "20:00", doorsBefore: 45 },
  family: { start: "11:00", doorsBefore: 30 },
};
const FAMILY_SECOND_SHOW = "14:30";
const WEEKEND_DAYS = [5, 6, 12, 13, 19, 20];
/** Plays open on a Tuesday: the three Tuesdays of the window. */
const RUN_STARTS = [1, 8, 15];
const FRIDAYS = [4, 11, 18];
/** A tier's price as a share of the top one, by stage. */
const TIER_SHARES = {
  theatre: { stalls: 1, circle: 0.82, balcony: 0.6, restricted: 0.45 },
  hall: { terrace: 1, standing: 0.8, restricted: 0.5 },
} as const;

type Booked = { venue: TicketsVenue; day: number; time: string; access: TicketsAccessFeature[] };

/** The diary of the live venues: one event an evening, and one show time by day, at each. */
class Diary {
  private readonly taken = new Set<string>();
  private key = (venue: TicketsVenue, day: number, time: string) => `${venue.id}:${day}:${time < "17:00" ? time : "eve"}`;
  free = (venue: TicketsVenue, day: number, time: string) => day >= 0 && day <= 20 && !this.taken.has(this.key(venue, day, time));
  book = (venue: TicketsVenue, day: number, time: string) => this.taken.add(this.key(venue, day, time));
}

const stageOf = (venue: TicketsVenue) => (venue.screens[0]?.kind === "theatre" ? "theatre" : "hall");

/** Several nights in a row at one venue: the first venue and start the diary has free. */
function residency(rng: Rng, diary: Diary, entry: TicketsLiveEntry, venues: readonly TicketsVenue[]): Booked[] {
  const { start } = TIMES[entry.kind];
  const starts = entry.run.nights <= 2 ? FRIDAYS : RUN_STARTS;
  for (const venue of shuffle(rng, venues)) {
    for (const first of shuffle(rng, starts)) {
      const days = Array.from({ length: entry.run.nights }, (_, i) => first + i);
      if (!days.every((d) => diary.free(venue, d, start))) continue;
      days.forEach((d) => diary.book(venue, d, start));
      // A long run has one captioned and one audio-described performance: its third and fourth nights.
      return days.map((day, i) => ({ venue, day, time: start, access: entry.run.nights >= 5 ? (i === 2 ? ["captioned"] : i === 3 ? ["audio-described"] : []) : [] }));
    }
  }
  return [];
}

/** One stop in each of several cities, on different days; a family show plays twice on a weekend day at each stop. */
function tour(rng: Rng, diary: Diary, entry: TicketsLiveEntry, venues: readonly TicketsVenue[]): Booked[] {
  const { start } = TIMES[entry.kind];
  const family = entry.kind === "family";
  const out: Booked[] = [];
  const cities = new Set<string>();
  const used = new Set<number>();
  for (const venue of shuffle(rng, venues)) {
    if (cities.size >= entry.run.cities) break;
    if (cities.has(venue.city)) continue;
    const day = shuffle(rng, family ? WEEKEND_DAYS : Array.from({ length: 19 }, (_, i) => i + 2)).find((d) => !used.has(d) && diary.free(venue, d, start) && (!family || diary.free(venue, d, FAMILY_SECOND_SHOW)));
    if (day === undefined) continue;
    cities.add(venue.city);
    used.add(day);
    diary.book(venue, day, start);
    out.push({ venue, day, time: start, access: family ? ["relaxed"] : [] });
    if (family) {
      diary.book(venue, day, FAMILY_SECOND_SHOW);
      out.push({ venue, day, time: FAMILY_SECOND_SHOW, access: [] });
    }
  }
  return out;
}

/**
 * Every live showing of the window: plays and musicals first, since a run needs nights in a row, then the tours
 * around them. Each event draws from a stream of its own; the diary is what they share.
 */
export function ticketsLiveShowings(seed: number, venues: readonly TicketsVenue[], today: string): TicketsShowing[] {
  const diary = new Diary();
  const live = venues.filter((v) => v.kind === "live");
  const runsFirst = [...TICKETS_LIVE].sort((a, b) => b.run.nights - a.run.nights);
  const booked = new Map<string, Booked[]>();
  for (const entry of runsFirst) {
    const rng = substream(seed, `tickets:live:${ticketsSlug(entry.title)}`);
    const stages = live.filter((v) => stageOf(v) === entry.run.stage);
    booked.set(entry.title, entry.run.cities === 1 ? residency(rng, diary, entry, stages) : tour(rng, diary, entry, stages));
  }
  let counter = 20000;
  // Ids follow the catalogue's order, not the order the diary was filled in.
  return TICKETS_LIVE.flatMap((entry) =>
    (booked.get(entry.title) ?? []).map((b): TicketsShowing => {
      const date = ticketsAddDays(today, b.day);
      const shares = TIER_SHARES[stageOf(b.venue)];
      return {
        id: `sh-${++counter}`,
        eventId: ticketsSlug(entry.title),
        venueId: b.venue.id,
        screenId: b.venue.screens[0]!.id,
        city: b.venue.city,
        date,
        time: b.time,
        doorsTime: ticketsShiftTime(b.time, -TIMES[entry.kind].doorsBefore),
        format: "live",
        access: b.access,
        band: ticketsBandOf("live", date, b.time),
        prices: Object.fromEntries(Object.entries(shares).map(([tier, share]) => [tier, Math.round(entry.top * share)])),
        memberSaving: null,
        status: "scheduled",
        change: null,
        sold: [],
        areaSold: {},
      };
    }),
  );
}
