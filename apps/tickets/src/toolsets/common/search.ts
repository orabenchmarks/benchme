import type { TicketsAccessFeature } from "@benchme/scenarios";
import { paginate, type Page } from "@benchme/site-kit";
import type { ToolContext } from "../../mcp/tools.js";
import type { EventSummary, ShowtimeQuery } from "../../services/catalog.js";
import type { ShowtimeView } from "../../services/views.js";
import { bestOffersOf, kindOf, summaryOf } from "./map.js";
import { placeOf } from "./place.js";
import type { EVENT_CATEGORIES, EVENT_SORTS, VIDEO_FORMATS } from "./shapes.js";

export type EventSearch = {
  query?: string | undefined;
  location?: string | undefined;
  startDate?: string | undefined;
  endDate?: string | undefined;
  category?: (typeof EVENT_CATEGORIES)[number] | undefined;
  accessibilityFeature?: TicketsAccessFeature | undefined;
  videoFormat?: (typeof VIDEO_FORMATS)[number] | undefined;
  quantity?: number | undefined;
  sort: (typeof EVENT_SORTS)[number];
  limit: number;
  cursor?: string | undefined;
};

type Listed = ShowtimeView & { showtimeCount?: number };
type Found = ReturnType<typeof summaryOf> & { showtimeCount?: number; offers?: ReturnType<typeof bestOffersOf> };

/** The showing a title is listed at when several titles match: the one the site's search calls its next, or with prices first its cheapest that is still on. */
async function shownFor(c: ToolContext, within: ShowtimeQuery, title: EventSummary): Promise<ShowtimeView | undefined> {
  const soonest = within.sort === "soonest";
  const day = soonest && title.next ? { dateFrom: title.next.date, dateTo: title.next.date } : {};
  const { items } = await c.catalog.listShowtimes(c.workspaceId, { ...within, ...day, eventId: title.id, limit: 50 });
  return (soonest ? items.find((s) => s.id === title.next?.showingId) : undefined) ?? items.find((s) => s.status !== "cancelled") ?? items[0];
}

/**
 * `search_events` over the site's two reads: its search of what is on, which matches a title, a performer or a
 * genre and says how many showings each has, and its list of showtimes, which pages through the showings of one
 * event, one city or one venue. The catalog's event is one showing, so a result is one.
 *
 * - With no query and no category, somewhere: every showing there, as the site's list gives them.
 * - A query or a category that one title matches: every showing of it.
 * - Several titles (or nowhere to list): each title once, at its next showing, with how many of its showings match.
 *   Every showing of forty films is no answer to a question; the title narrows it.
 *
 * What matches, what is on and in what order are the site's own search and list to say: neither is done again here.
 */
export async function searchShowings(c: ToolContext, a: EventSearch): Promise<Page<Found>> {
  const place = placeOf(a.location, a.location === undefined ? [] : await c.catalog.listVenues(c.workspaceId, {}));
  if (place.nowhere) return { items: [], nextCursor: null };
  const within: ShowtimeQuery = { city: place.city, venueId: place.venueId, dateFrom: a.startDate, dateTo: a.endDate, access: a.accessibilityFeature, format: a.videoFormat, sort: a.sort === "price_asc" ? "price-low" : "soonest" };
  const titled = a.query !== undefined || a.category !== undefined;
  const somewhere = place.city !== undefined || place.venueId !== undefined;

  let page: Page<Listed>;
  if (!titled && somewhere) page = await c.catalog.listShowtimes(c.workspaceId, { ...within, limit: a.limit, cursor: a.cursor });
  else {
    const titles = await c.catalog.searchEvents(c.workspaceId, { ...within, query: a.query, kind: a.category ? kindOf(a.category) : undefined });
    const [only] = titles;
    if (only && titles.length === 1) page = await c.catalog.listShowtimes(c.workspaceId, { ...within, eventId: only.id, limit: a.limit, cursor: a.cursor });
    else {
      const some = paginate(titles, a);
      const items: Listed[] = [];
      for (const title of some.items) {
        const shown = await shownFor(c, within, title);
        if (shown) items.push({ ...shown, showtimeCount: title.showings });
      }
      page = { items, nextCursor: some.nextCursor };
    }
  }

  // With a quantity, each showing carries its offers: the price list the site shows beside a showtime, read for the page's showings at once.
  const lists = a.quantity === undefined ? [] : await c.catalog.priceLists(c.workspaceId, page.items.map((s) => s.id));
  const tiersOf = new Map(lists.map((list) => [list.showingId, list.tiers]));
  return {
    items: page.items.map((s) => ({ ...summaryOf(s), ...(s.showtimeCount !== undefined ? { showtimeCount: s.showtimeCount } : {}), ...(a.quantity !== undefined ? { offers: bestOffersOf(s, tiersOf.get(s.id) ?? [], a.quantity) } : {}) })),
    nextCursor: page.nextCursor,
  };
}
