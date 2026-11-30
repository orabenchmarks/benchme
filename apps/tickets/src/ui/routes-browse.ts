import { TICKETS_ACCESS_FEATURES, TICKETS_FORMATS, type TicketsEvent } from "@benchme/scenarios";
import { PAGE_SIZE, pageOf } from "@benchme/site-ui";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { EventQuery, EventSummary } from "../services/catalog.js";
import type { ShowtimeView } from "../services/views.js";
import { posterArtSvg } from "./art/poster.js";
import { STATIC_PAGES, helpIndexPage, helpTopicPage } from "./pages/help.js";
import { homePage } from "./pages/home.js";
import { KINDS, SORTS, WHEN, listingPage, listingParams, listingTitle, type ListingQuery } from "./pages/listing.js";
import { eventPage } from "./pages/event.js";
import { notFoundPage } from "./pages/misc.js";
import { clubPage } from "./pages/club.js";
import { venuePage, venuesPage } from "./pages/venue.js";
import { addDays, monthEnd, weekendOf } from "./parts.js";
import { one, queryOf, type Ui } from "./site.js";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const pick = <T extends string>(v: string | undefined, allowed: readonly T[]): T | undefined => (v && (allowed as readonly string[]).includes(v) ? (v as T) : undefined);

/** Every showtime a query keeps, page after page of the one list every door reads. */
export async function allShowtimes(ui: Ui, ws: string, q: Parameters<Ui["d"]["catalog"]["listShowtimes"]>[1], most = 300): Promise<ShowtimeView[]> {
  const out: ShowtimeView[] = [];
  let cursor: string | undefined;
  do {
    const page = await ui.d.catalog.listShowtimes(ws, { ...q, limit: 50, ...(cursor ? { cursor } : {}) });
    out.push(...page.items);
    cursor = page.nextCursor ?? undefined;
  } while (cursor && out.length < most);
  return out;
}

/** A listing's query read off the address: anything that is not one of the values a filter offers is left out. */
function listingQuery(req: FastifyRequest, cities: readonly string[]): ListingQuery {
  const q = queryOf(req);
  const city = one(q.city);
  return {
    query: one(q.query)?.trim() || undefined,
    city: cities.find((c) => c.toLowerCase() === city?.trim().toLowerCase()),
    when: pick(one(q.when), WHEN.map((w) => w.value)),
    date: DATE.test(one(q.date) ?? "") ? one(q.date) : undefined,
    kind: pick(one(q.kind), KINDS),
    genre: one(q.genre)?.trim().toLowerCase() || undefined,
    format: pick(one(q.format), TICKETS_FORMATS),
    access: pick(one(q.access), TICKETS_ACCESS_FEATURES),
    venue: one(q.venue) || undefined,
    sort: pick(one(q.sort), SORTS.map((s) => s.value)) ?? "soonest",
    page: one(q.page),
  };
}

/** The catalogue's own search for a listing's query. "live" is everything but films, which the search does not have a word for. */
function searchOf(q: ListingQuery, today: string): EventQuery {
  const when = q.when === "today" ? { date: today } : q.when === "tomorrow" ? { date: addDays(today, 1) } : q.when === "weekend" ? { dateFrom: weekendOf(today).from, dateTo: weekendOf(today).to } : q.when === "week" ? { dateFrom: today, dateTo: addDays(today, 6) } : q.date ? { date: q.date } : {};
  return {
    ...when,
    ...(q.query ? { query: q.query } : {}),
    ...(q.city ? { city: q.city } : {}),
    ...(q.kind && q.kind !== "live" ? { kind: q.kind as EventQuery["kind"] } : {}),
    ...(q.genre ? { genre: q.genre } : {}),
    ...(q.format ? { format: q.format as EventQuery["format"] } : {}),
    ...(q.access ? { access: q.access as EventQuery["access"] } : {}),
    ...(q.venue ? { venueId: q.venue } : {}),
    sort: q.sort,
  };
}

/** The pages anyone can read: home, what's on, an event, the venues, the help centre, the drawn art. */
export function registerBrowsePages(app: FastifyInstance, ui: Ui): void {
  const { catalog } = ui.d;
  const today = ui.d.today;
  const search = async (ws: string, q: ListingQuery): Promise<EventSummary[]> => {
    const found = await catalog.searchEvents(ws, searchOf(q, today));
    return q.kind === "live" ? found.filter((e) => e.kind !== "film") : found;
  };
  const eventsOf = async (ws: string, ids: readonly string[]): Promise<Map<string, TicketsEvent>> => new Map((await catalog.eventsByIds(ws, ids)).map((e) => [e.id, e]));

  app.get("/", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const ws = req.workspaceId;
    const [all, venues, month] = await Promise.all([catalog.searchEvents(ws, {}), catalog.listVenues(ws, {}), catalog.searchEvents(ws, { dateFrom: today, dateTo: monthEnd(today) })]);
    const films = all.filter((e) => e.kind === "film").sort((a, b) => b.showings - a.showings || a.title.localeCompare(b.title)).slice(0, 12);
    const live = month.filter((e) => e.kind !== "film").slice(0, 8);
    // The hero: the two films most on, then a concert, a play and a comedy night, so the carousel shows the range.
    const featured = [...films.slice(0, 2), ...["concert", "theatre", "comedy"].flatMap((k) => month.find((e) => e.kind === k) ?? [])];
    const events = await eventsOf(ws, [...new Set([...films, ...live, ...featured].map((e) => e.id))]);
    const weekend = weekendOf(today);
    const count = async (q: EventQuery) => (await catalog.searchEvents(ws, q)).length;
    const [tonight, tomorrow, sat, captioned, relaxed, vista] = await Promise.all([count({ date: today }), count({ date: addDays(today, 1) }), count({ dateFrom: weekend.from, dateTo: weekend.to }), count({ access: "captioned" }), count({ access: "relaxed" }), count({ format: "large" })]);
    const cities = [...new Set(venues.map((v) => v.city))].map((city) => ({ city, cinemas: venues.filter((v) => v.city === city && v.kind === "cinema").length, live: venues.filter((v) => v.city === city && v.kind === "live").length }));
    const flagships = cities.map((c, i) => venues.find((v) => v.city === c.city && (i % 2 === 0 ? v.kind === "cinema" && v.screens.some((s) => s.kind === "large") : v.kind === "live")) ?? venues.find((v) => v.city === c.city)).filter((v): v is (typeof venues)[number] => v !== undefined);
    const picks = [
      { label: "Today", text: "What's still to come today", count: tonight, href: ui.at(req, "/whats-on?when=today"), icon: "clock" },
      { label: "Tomorrow", text: "Plan tomorrow night", count: tomorrow, href: ui.at(req, "/whats-on?when=tomorrow"), icon: "calendar" },
      { label: "This weekend", text: "Saturday and Sunday", count: sat, href: ui.at(req, "/whats-on?when=weekend"), icon: "sparkle" },
      { label: "On the Vista", text: "Our large-format screens", count: vista, href: ui.at(req, "/whats-on?format=large"), icon: "globe" },
      { label: "Captioned", text: "Dialogue and sound as text", count: captioned, href: ui.at(req, "/whats-on?access=captioned"), icon: "info" },
      { label: "Relaxed", text: "Lights low, sound softer", count: relaxed, href: ui.at(req, "/whats-on?access=relaxed"), icon: "heart" },
    ];
    const monthName = new Date(`${today}T00:00:00Z`).toLocaleString("en-US", { month: "long", timeZone: "UTC" });
    const main = homePage(ctx, { slides: featured.map((s) => ({ summary: s, event: events.get(s.id) as TicketsEvent })), cities, films, live, events, picks, venues: flagships, monthName, subscribed: one(queryOf(req).subscribed) === "1" });
    return ui.send(req, reply, { ctx, title: "Films, concerts, theatre and comedy", kind: "home", main });
  });

  app.get("/whats-on", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const ws = req.workspaceId;
    const venues = await catalog.listVenues(ws, {});
    const cities = [...new Set(venues.map((v) => v.city))];
    const q = listingQuery(req, cities);
    const found = await search(ws, q);
    const slice = pageOf(found, q.page, PAGE_SIZE);
    // The genres a visitor can narrow to: those of what is on with every other filter kept.
    const genres = [...new Set((q.genre ? await search(ws, { ...q, genre: undefined }) : found).map((e) => e.genre))].sort();
    const s = searchOf(q, today);
    const times = new Map<string, ShowtimeView[]>();
    await Promise.all(
      slice.items.map(async (e) => {
        const page = await catalog.listShowtimes(ws, { eventId: e.id, city: s.city, venueId: s.venueId, date: s.date, dateFrom: s.dateFrom, dateTo: s.dateTo, format: s.format, access: s.access, limit: 16 });
        times.set(e.id, page.items.filter((t) => t.status !== "cancelled"));
      }),
    );
    const events = await eventsOf(ws, slice.items.map((e) => e.id));
    // An empty list says why: what each filter, taken off on its own, would find.
    const hints: { label: string; count: number; href: string }[] = [];
    if (found.length === 0) {
      const filters: [keyof ListingQuery, string | undefined][] = [["city", q.city], ["when", WHEN.find((w) => w.value === q.when)?.label.toLowerCase()], ["date", q.date], ["kind", q.kind], ["genre", q.genre], ["format", q.format === "large" ? "Vista" : q.format?.toUpperCase()], ["access", q.access], ["venue", venues.find((v) => v.id === q.venue)?.name], ["query", q.query ? `“${q.query}”` : undefined]];
      for (const [key, label] of filters) {
        if (!label || !q[key]) continue;
        const without = { ...q, [key]: undefined, ...(key === "city" ? { venue: undefined } : {}) } as ListingQuery;
        const n = (await search(ws, without)).length;
        if (n > 0) hints.push({ label, count: n, href: ui.at(req, `/whats-on?${new URLSearchParams(listingParams(without)).toString()}`) });
      }
    }
    const main = listingPage(ctx, { q, slice, events, times, cities, genres, venues, hints });
    return ui.send(req, reply, { ctx, title: listingTitle(q, venues), kind: "listing", main });
  });

  app.get<{ Params: { id: string } }>("/events/:id", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const ws = req.workspaceId;
    const event = await catalog.getEvent(ws, req.params.id);
    if (!event) return ui.send(req, reply, { ctx, title: "Not found", kind: "help", main: notFoundPage(ctx, "That event"), status: 404 });
    const q = queryOf(req);
    const times = await allShowtimes(ui, ws, { eventId: event.id });
    const cities = [...new Set(times.map((t) => t.venue.city))];
    const city = cities.find((c) => c.toLowerCase() === one(q.city)?.toLowerCase());
    const day = DATE.test(one(q.date) ?? "") ? one(q.date) : undefined;
    const lists = event.kind === "film" ? [] : await catalog.priceLists(ws, times.filter((t) => t.status === "on-sale").map((t) => t.id));
    const others = (await catalog.searchEvents(ws, event.kind === "film" ? { kind: "film" } : {})).filter((e) => e.id !== event.id && (event.kind === "film" || e.kind !== "film"));
    const related = [...others.filter((e) => e.genre === event.genre), ...others.filter((e) => e.genre !== event.genre)].slice(0, 6);
    const events = await eventsOf(ws, related.map((e) => e.id));
    const exchange = one(q.exchange) || undefined;
    const main = eventPage(ctx, { event, times, city, day, prices: new Map(lists.map((l) => [l.showingId, l])), related: related.map((summary) => ({ summary, event: events.get(summary.id) })), exchange });
    return ui.send(req, reply, { ctx, title: event.title, description: event.tagline, kind: "event", main });
  });

  app.get("/venues", async (req, reply) => {
    const ctx = await ui.ctx(req);
    return ui.send(req, reply, { ctx, title: "Cinemas and venues", kind: "venue", main: venuesPage(ctx, await catalog.listVenues(req.workspaceId, {})) });
  });

  app.get<{ Params: { id: string } }>("/venues/:id", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const ws = req.workspaceId;
    const venue = await catalog.getVenue(ws, req.params.id);
    if (!venue) return ui.send(req, reply, { ctx, title: "Not found", kind: "help", main: notFoundPage(ctx, "That venue"), status: 404 });
    const summary = (await catalog.listVenues(ws, { city: venue.city })).find((v) => v.id === venue.id);
    const all = await allShowtimes(ui, ws, { venueId: venue.id, dateFrom: today, dateTo: addDays(today, 13) }, 400);
    const days = [...new Set(all.map((t) => t.date))].sort();
    const asked = one(queryOf(req).date);
    const day = asked && days.includes(asked) ? asked : days[0];
    const times = all.filter((t) => t.date === day);
    const events = await eventsOf(ws, [...new Set(times.map((t) => t.eventId))]);
    return ui.send(req, reply, { ctx, title: `${venue.name}, ${venue.city}`, description: venue.about, kind: "venue", main: venuePage(ctx, { venue, summary, times, day, days, events }) });
  });

  /** The drawn art of an event: deterministic from what the address says, so it is served without reading anything. */
  app.get<{ Params: { shape: string; file: string } }>("/art/:shape/:file", async (req, reply) => {
    const shape = req.params.shape === "backdrop" ? "backdrop" : req.params.shape === "poster" ? "poster" : null;
    const id = /^([a-z0-9-]{1,120})\.svg$/.exec(req.params.file)?.[1];
    if (!shape || !id) return reply.code(404).type("text/plain; charset=utf-8").send("Not found");
    const q = queryOf(req);
    const svg = posterArtSvg({ id, kind: (one(q.kind) ?? "film").slice(0, 40), genre: (one(q.genre) ?? "").slice(0, 60), title: (one(q.title) ?? id).slice(0, 200) }, shape);
    return reply.header("cache-control", "public, max-age=86400").type("image/svg+xml; charset=utf-8").send(svg);
  });

  app.get("/reel-club", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const topic = await catalog.getHelpTopic(req.workspaceId, "reel-club");
    return ui.send(req, reply, { ctx, title: "Reel Club", kind: "help", main: clubPage(ctx, topic) });
  });

  app.get("/help", async (req, reply) => {
    const ctx = await ui.ctx(req);
    return ui.send(req, reply, { ctx, title: "Help centre", kind: "help", main: helpIndexPage(ctx, await catalog.listHelpTopics(req.workspaceId)) });
  });

  app.get<{ Params: { slug: string } }>("/help/:slug", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const ws = req.workspaceId;
    const topic = STATIC_PAGES.find((p) => p.slug === req.params.slug) ?? (await catalog.getHelpTopic(ws, req.params.slug));
    if (!topic) return ui.send(req, reply, { ctx, title: "Not found", kind: "help", main: notFoundPage(ctx), status: 404 });
    return ui.send(req, reply, { ctx, title: topic.title, description: topic.summary, kind: "help", main: helpTopicPage(ctx, topic, await catalog.listHelpTopics(ws)) });
  });

  // Anything else that is not the API's: the site's own 404, in its own skin.
  app.setNotFoundHandler(async (req, reply) => {
    if (req.url.split("?")[0]?.startsWith("/api/") || !req.workspaceId) return reply.code(404).send({ error: "NOT_FOUND" });
    const ctx = await ui.ctx(req);
    return ui.send(req, reply, { ctx, title: "Not found", kind: "help", main: notFoundPage(ctx), status: 404 });
  });
}
