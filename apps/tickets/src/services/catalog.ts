import type { TicketsAccessFeature, TicketsEvent, TicketsEventKind, TicketsFormat, TicketsHelpTopic, TicketsVenue, TicketsVenueKind } from "@benchme/scenarios";
import { DomainError, paginate, type Page } from "@benchme/site-kit";
import type { CatalogStore, ShowingBrief, ShowingFilter } from "../db/catalog-store.js";
import type { FaultDesk } from "./fault-desk.js";
import type { ShowingStates } from "./showing-states.js";
import { eventDetail, seatMapView, showtimeView, venueSummary, type EventDetail, type SeatMapView, type ShowtimeView, type VenueView } from "./views.js";

export const EVENT_SORTS = ["soonest", "title", "price-low"] as const;
export const SHOWTIME_SORTS = ["soonest", "price-low"] as const;

type When = { date?: string | undefined; dateFrom?: string | undefined; dateTo?: string | undefined };
export type EventQuery = When & {
  query?: string | undefined;
  /** Only what is on at this venue. The pages' own filter: no door's published input takes it. */
  venueId?: string | undefined;
  kind?: TicketsEventKind | undefined;
  city?: string | undefined;
  genre?: string | undefined;
  access?: TicketsAccessFeature | undefined;
  format?: TicketsFormat | undefined;
  sort?: (typeof EVENT_SORTS)[number] | undefined;
};
export type ShowtimeQuery = When & {
  eventId?: string | undefined;
  city?: string | undefined;
  venueId?: string | undefined;
  format?: TicketsFormat | undefined;
  access?: TicketsAccessFeature | undefined;
  sort?: (typeof SHOWTIME_SORTS)[number] | undefined;
  limit?: number | undefined;
  cursor?: string | undefined;
};

/** An event in a list: what it is, and where and when it is on among the showings the search kept. */
export interface EventSummary {
  id: string;
  kind: TicketsEventKind;
  title: string;
  genre: string;
  ageRule: string;
  runtimeMinutes: number;
  language: string;
  subtitles: string | null;
  formats: TicketsFormat[];
  cities: string[];
  /** How many showings that are still on match the search. */
  showings: number;
  next: { showingId: string; date: string; time: string; city: string } | null;
  /** The cheapest adult ticket among them. */
  fromPrice: number | null;
}

export type HelpSummary = Pick<TicketsHelpTopic, "slug" | "title" | "summary">;

/**
 * What a showing's places cost and how many are free, tier by tier, the time of the showing counted: the price list a
 * page shows beside a showtime (a live event's nights, the review of a hold). The same figures its seat map gives,
 * without the rows; a list, so it is not recorded.
 */
export interface PriceList {
  showingId: string;
  band: SeatMapView["showing"]["band"];
  bandLabel: string;
  tiers: SeatMapView["tiers"];
  areas: SeatMapView["areas"];
  bookingFee: SeatMapView["bookingFee"];
  flexSupplement: SeatMapView["flexSupplement"];
}

/** What is on at Orrowen: the reads every door shares. Nothing here needs a sign-in. */
export interface Catalog {
  searchEvents(ws: string, q: EventQuery): Promise<EventSummary[]>;
  getEvent(ws: string, id: string): Promise<EventDetail | null>;
  /** The events a list shows, whole (their taglines and credits for the posters), in the order asked; a list, so it is not recorded. */
  eventsByIds(ws: string, ids: readonly string[]): Promise<TicketsEvent[]>;
  listShowtimes(ws: string, q: ShowtimeQuery): Promise<Page<ShowtimeView>>;
  getShowtime(ws: string, id: string): Promise<ShowtimeView | null>;
  getSeatMap(ws: string, showingId: string): Promise<SeatMapView | null>;
  priceLists(ws: string, showingIds: readonly string[]): Promise<PriceList[]>;
  listVenues(ws: string, f: { city?: string | undefined; kind?: TicketsVenueKind | undefined }): Promise<VenueView[]>;
  getVenue(ws: string, id: string): Promise<TicketsVenue | null>;
  listHelpTopics(ws: string): Promise<HelpSummary[]>;
  getHelpTopic(ws: string, slug: string): Promise<TicketsHelpTopic | null>;
}

const words = (text: string) => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
/** Every word of the query is in the event's title, genre, kind or credits. */
const matches = (event: TicketsEvent, query: string) => {
  const hay = words([event.title, event.genre, event.kind, ...event.people.map((p) => p.name)].join(" "));
  return words(query).every((w) => hay.some((h) => h.startsWith(w)));
};
const range = (w: When) => ({ dateFrom: w.date ?? w.dateFrom, dateTo: w.date ?? w.dateTo });
const soonest = (a: ShowingBrief, b: ShowingBrief) => `${a.date} ${a.time} ${a.id}`.localeCompare(`${b.date} ${b.time} ${b.id}`);

export class CatalogService implements Catalog {
  /** The scenario's clock as a showing's date and time are compared with it: "2027-03-01 09:00". */
  private readonly after: string;
  constructor(private readonly d: { catalog: CatalogStore; states: ShowingStates; desk: FaultDesk; clock: string }) {
    this.after = d.clock.slice(0, 16).replace("T", " ");
  }

  private filter(q: { eventId?: string | undefined; city?: string | undefined; venueId?: string | undefined; format?: TicketsFormat | undefined; access?: TicketsAccessFeature | undefined } & When): ShowingFilter {
    return { eventId: q.eventId, city: q.city, venueId: q.venueId, format: q.format, access: q.access, ...range(q), after: this.after };
  }

  async searchEvents(ws: string, q: EventQuery): Promise<EventSummary[]> {
    const on = (await this.d.catalog.briefs(ws, this.filter(q))).filter((s) => s.status !== "cancelled");
    const byEvent = new Map<string, ShowingBrief[]>();
    for (const s of on) byEvent.set(s.eventId, [...(byEvent.get(s.eventId) ?? []), s]);
    const found = (await this.d.catalog.events(ws))
      .filter((e) => byEvent.has(e.id) && (!q.kind || e.kind === q.kind) && (!q.genre || e.genre.toLowerCase() === q.genre.trim().toLowerCase()) && (!q.query?.trim() || matches(e, q.query)))
      .map((e): EventSummary => {
        const showings = byEvent.get(e.id) as ShowingBrief[];
        const next = showings[0] as ShowingBrief;
        return {
          id: e.id, kind: e.kind, title: e.title, genre: e.genre, ageRule: e.ageRule, runtimeMinutes: e.runtimeMinutes, language: e.language, subtitles: e.subtitles, formats: e.formats,
          cities: [...new Set(showings.map((s) => s.city))].sort(),
          showings: showings.length,
          next: { showingId: next.id, date: next.date, time: next.time, city: next.city },
          fromPrice: Math.min(...showings.map((s) => s.adultFrom)),
        };
      });
    const key = (e: EventSummary) => `${e.next?.date} ${e.next?.time}`;
    const order: Record<(typeof EVENT_SORTS)[number], (a: EventSummary, b: EventSummary) => number> = {
      soonest: (a, b) => key(a).localeCompare(key(b)) || a.title.localeCompare(b.title),
      title: (a, b) => a.title.localeCompare(b.title),
      "price-low": (a, b) => (a.fromPrice ?? 0) - (b.fromPrice ?? 0) || a.title.localeCompare(b.title),
    };
    return found.sort(order[q.sort ?? "soonest"]);
  }

  async getEvent(ws: string, id: string): Promise<EventDetail | null> {
    const event = await this.d.catalog.event(ws, id);
    if (!event) return null;
    const on = (await this.d.catalog.briefs(ws, this.filter({ eventId: id }))).filter((s) => s.status !== "cancelled");
    const venues = new Map((await this.d.catalog.venues(ws)).map((v) => [v.id, v]));
    const where = [...new Set(on.map((s) => s.venueId))].map((venueId) => {
      const here = on.filter((s) => s.venueId === venueId);
      const venue = venues.get(venueId) as TicketsVenue;
      return { id: venue.id, name: venue.name, city: venue.city, showings: here.length, firstDate: here[0]!.date, lastDate: here[here.length - 1]!.date };
    });
    return eventDetail(event, where.sort((a, b) => a.city.localeCompare(b.city) || a.name.localeCompare(b.name)));
  }

  async eventsByIds(ws: string, ids: readonly string[]): Promise<TicketsEvent[]> {
    const byId = new Map((await this.d.catalog.events(ws)).map((e) => [e.id, e]));
    return ids.flatMap((id) => byId.get(id) ?? []);
  }

  async listShowtimes(ws: string, q: ShowtimeQuery): Promise<Page<ShowtimeView>> {
    if (!q.eventId && !q.city && !q.venueId) throw new DomainError("BAD_REQUEST", "say which event, city or venue the showtimes are for", 400);
    const briefs = await this.d.catalog.briefs(ws, this.filter(q));
    if (q.sort === "price-low") briefs.sort((a, b) => a.adultFrom - b.adultFrom || soonest(a, b));
    // Only the page asked for is read whole and counted: a list of a film's month costs what one page of it does.
    const page = paginate(briefs, q);
    return { items: await this.views(ws, page.items.map((b) => b.id)), nextCursor: page.nextCursor };
  }

  async getShowtime(ws: string, id: string): Promise<ShowtimeView | null> {
    return (await this.views(ws, [id]))[0] ?? null;
  }

  async getSeatMap(ws: string, showingId: string): Promise<SeatMapView | null> {
    const showing = await this.d.catalog.showing(ws, showingId);
    if (!showing) return null;
    await this.d.desk.meet(ws, "get_seat_map", showingId);
    const venue = (await this.d.catalog.venue(ws, showing.venueId)) as TicketsVenue;
    const event = (await this.d.catalog.event(ws, showing.eventId)) as TicketsEvent;
    const now = (await this.d.states.of(ws, [showing], new Map([[venue.id, venue]]))).get(showing.id)!;
    return seatMapView(now, event, venue, await this.d.catalog.extras(ws), this.d.clock);
  }

  async priceLists(ws: string, showingIds: readonly string[]): Promise<PriceList[]> {
    const showings = await this.d.catalog.showings(ws, showingIds);
    if (showings.length === 0) return [];
    const venues = new Map((await this.d.catalog.venues(ws)).map((v) => [v.id, v]));
    const events = new Map((await this.d.catalog.events(ws)).map((e) => [e.id, e]));
    const [states, extras] = [await this.d.states.of(ws, showings, venues), await this.d.catalog.extras(ws)];
    return showings.map((s) => {
      const map = seatMapView(states.get(s.id)!, events.get(s.eventId) as TicketsEvent, venues.get(s.venueId) as TicketsVenue, extras, this.d.clock);
      return { showingId: s.id, band: map.showing.band, bandLabel: map.showing.bandLabel, tiers: map.tiers, areas: map.areas, bookingFee: map.bookingFee, flexSupplement: map.flexSupplement };
    });
  }

  async listVenues(ws: string, f: { city?: string | undefined; kind?: TicketsVenueKind | undefined }): Promise<VenueView[]> {
    const city = f.city?.trim().toLowerCase();
    return (await this.d.catalog.venues(ws)).filter((v) => (!city || v.city.toLowerCase() === city) && (!f.kind || v.kind === f.kind)).map(venueSummary);
  }

  getVenue(ws: string, id: string): Promise<TicketsVenue | null> {
    return this.d.catalog.venue(ws, id);
  }

  async listHelpTopics(ws: string): Promise<HelpSummary[]> {
    return (await this.d.catalog.helpTopics(ws)).map(({ slug, title, summary }) => ({ slug, title, summary }));
  }

  getHelpTopic(ws: string, slug: string): Promise<TicketsHelpTopic | null> {
    return this.d.catalog.helpTopic(ws, slug);
  }

  private async views(ws: string, ids: readonly string[]): Promise<ShowtimeView[]> {
    const showings = await this.d.catalog.showings(ws, ids);
    if (showings.length === 0) return [];
    const venues = new Map((await this.d.catalog.venues(ws)).map((v) => [v.id, v]));
    const events = new Map((await this.d.catalog.events(ws)).map((e) => [e.id, e]));
    const states = await this.d.states.of(ws, showings, venues);
    return showings.map((s) => showtimeView(states.get(s.id)!, events.get(s.eventId) as TicketsEvent, venues.get(s.venueId) as TicketsVenue, this.d.clock));
  }
}
