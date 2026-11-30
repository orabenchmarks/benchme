import { TablesTypes as T, tablesRules as rules } from "@benchme/scenarios";
import { DomainError } from "@benchme/site-kit";
import { PAGE_SIZE, pageOf, query } from "@benchme/site-ui";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { COLLECTIONS, collectionOf } from "./collections.js";
import { collectionPage } from "./pages/collection.js";
import { homePage } from "./pages/home.js";
import { notFoundPage } from "./pages/misc.js";
import type { Asking, BookState } from "./pages/restaurant-book.js";
import { restaurantPage } from "./pages/restaurant.js";
import { resultsPage, resultsQuery, type ResultsQuery } from "./pages/results.js";
import { placesOf } from "./parts.js";
import { OTHER_KINDS, many, one, queryOf, type Ui } from "./site.js";
import { day, sentence } from "./words.js";

type Values = Record<string, string | string[] | undefined>;
const within = <X extends string>(set: readonly X[], v: string | undefined): X | undefined => (v !== undefined && (set as readonly string[]).includes(v) ? (v as X) : undefined);
const int = (v: string | undefined, min: number, max: number, fallback: number): number => {
  const n = Number(v);
  return v !== undefined && v !== "" && Number.isInteger(n) && n >= min && n <= max ? n : fallback;
};

/** A date the site can book, or why the address's one is not. */
function dateOf(v: string | undefined, today: string): { date?: string; problem?: string } {
  if (!v) return {};
  if (!rules.isDate(v)) return { problem: `${v} is not a date we can read, so the search is for any day.` };
  if (v < today) return { problem: `${day(v)} has passed, so the search is for any day.` };
  if (v > rules.lastBookableDate()) return { problem: `Tables can be booked up to ${day(rules.lastBookableDate())}, so the search is for any day.` };
  return { date: v };
}

/** The party asked for: at least one adult, children among the guests. */
export function partyOf(q: Values): { partySize: number; children: number } {
  const partySize = int(one(q.partySize), 1, 60, 2);
  return { partySize, children: int(one(q.children), 0, partySize - 1, 0) };
}

export function readResults(q: Values, today: string): { search: ResultsQuery; problem?: string | undefined } {
  const [city, neighbourhood] = (one(q.where) ?? "").split("/");
  const when = dateOf(one(q.date), today);
  const time = rules.isTime(one(q.time) ?? "") ? one(q.time) : when.date ? "19:30" : undefined;
  const rating = Number(one(q.minRating));
  return {
    search: {
      q: one(q.q)?.trim() || undefined,
      city: (one(q.where) ? city : one(q.city)) || undefined,
      neighbourhood: (one(q.where) ? neighbourhood : one(q.neighbourhood)) || undefined,
      cuisine: within(T.CUISINES, one(q.cuisine)),
      maxPriceBand: one(q.maxPriceBand) ? int(one(q.maxPriceBand), 1, 4, 4) : undefined,
      dietary: many(q.dietary).filter((x): x is T.Dietary => (T.DIETARY as readonly string[]).includes(x)),
      features: many(q.features).filter((x): x is T.Feature => (T.FEATURES as readonly string[]).includes(x)),
      areas: many(q.areas).filter((x): x is T.AreaKind => (T.AREA_KINDS as readonly string[]).includes(x)),
      minRating: rating === 4 || rating === 4.5 ? rating : undefined,
      date: when.date,
      time: when.date ? time : undefined,
      ...partyOf(q),
      availableOnly: Boolean(when.date) && ["true", "1", "on"].includes(one(q.availableOnly) ?? ""),
      sort: within(rules.RESTAURANT_SORTS, one(q.sort)) ?? "rating",
    },
    problem: when.problem,
  };
}

const rulesQuery = (s: ResultsQuery): rules.RestaurantQuery => ({ q: s.q, city: s.city, neighbourhood: s.neighbourhood, cuisine: s.cuisine, maxPriceBand: s.maxPriceBand, dietary: s.dietary, features: s.features, date: s.date, time: s.time, partySize: s.partySize, children: s.children, availableOnly: s.availableOnly, sort: s.sort });

/** What the restaurant page's booking box was asked for, from its address or a form. */
export function askingOf(q: Values, row: T.Restaurant | null): Asking {
  const date = one(q.date);
  const time = one(q.time);
  return {
    date: date && rules.isDate(date) ? date : undefined,
    time: time && rules.isTime(time) ? time : undefined,
    ...partyOf(q),
    area: within(T.AREA_KINDS, one(q.area)),
    menuId: row?.setMenus.some((m) => m.id === one(q.menuId)) ? one(q.menuId) : undefined,
  };
}

/** The pages anyone can read: home, the results, the collections, a restaurant and what its booking box posts. */
export function registerBrowsePages(app: FastifyInstance, ui: Ui): void {
  const { tables } = ui.d;

  app.get("/", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const dir = await ui.directory(req);
    const rows = await Promise.all(
      COLLECTIONS.map(async (collection) => {
        const query = collection.query(ui.today);
        const cards = await tables.searchRestaurants(req.workspaceId, query);
        const picked = cards.flatMap((card) => {
          const row = dir.byId.get(card.id);
          const pick = row ? collection.pick(row, ui.today) : null;
          return pick ? [{ card, note: pick.note }] : [];
        });
        return { collection, cards: picked, looking: { date: query.date, time: query.time, partySize: query.partySize ?? 2, children: 0 } };
      }),
    );
    // A diner who is signed in sees their next table first: their own list, which a page reads as the tool does.
    const upcoming = ctx.user ? await tables.listReservations(req.workspaceId, ctx.user.email, { when: "upcoming", status: "confirmed" }) : [];
    return ui.send(req, reply, { ctx, title: "Book a table at sixty restaurants in six cities", kind: "home", main: homePage(ctx, { places: placesOf(dir.rows), photos: dir.photos, rows, total: dir.rows.length, subscribed: one(queryOf(req).subscribed) === "1", next: upcoming[0] ?? null, more: Math.max(0, upcoming.length - 1) }) });
  });

  app.get("/restaurants", async (req, reply) => {
    const q = queryOf(req);
    // The search bar's one "where" is a city or a neighbourhood of one: the address says which, as the filters do.
    if (one(q.where) !== undefined) {
      const { search } = readResults(q, ui.today);
      return reply.redirect(ui.at(req, `/restaurants${resultsQuery(search, { page: undefined })}`), 302);
    }
    const ctx = await ui.ctx(req);
    const { search, problem } = readResults(q, ui.today);
    const dir = await ui.directory(req);
    const found = await tables.searchRestaurants(req.workspaceId, rulesQuery(search));
    const narrowed = found.filter((c) => (search.minRating === undefined || c.rating >= search.minRating) && search.areas.every((a) => dir.byId.get(c.id)?.areas.some((x) => x.kind === a)));
    const base = await tables.searchRestaurants(req.workspaceId, { q: search.q, city: search.city, date: search.date, time: search.time, partySize: search.partySize, children: search.children });
    const main = resultsPage(ctx, { search, places: placesOf(dir.rows), slice: pageOf(narrowed, one(q.page), PAGE_SIZE), base, rowsById: dir.byId, photos: dir.photos, problem });
    return ui.send(req, reply, { ctx, title: search.city ? `Restaurants in ${search.neighbourhood ? `${search.neighbourhood}, ` : ""}${search.city}` : "Restaurants", kind: "results", main });
  });

  app.get<{ Params: { slug: string } }>("/collections/:slug", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const collection = collectionOf(req.params.slug);
    if (!collection) return ui.send(req, reply, { ctx, title: "Not found", kind: OTHER_KINDS.help, main: notFoundPage(ctx), status: 404 });
    const dir = await ui.directory(req);
    const asked = collection.query(ui.today);
    const cards = (await tables.searchRestaurants(req.workspaceId, asked)).flatMap((card) => {
      const row = dir.byId.get(card.id);
      const pick = row ? collection.pick(row, ui.today) : null;
      return pick ? [{ card, note: pick.note }] : [];
    });
    const main = collectionPage(ctx, { collection, slice: pageOf(cards, one(queryOf(req).page), PAGE_SIZE), photos: dir.photos, looking: { date: asked.date, time: asked.time, partySize: asked.partySize ?? 2, children: 0 } });
    return ui.send(req, reply, { ctx, title: collection.title, kind: "results", main });
  });

  /** A restaurant's page, its booking box answering what was asked; `book` lays over it what the last post was refused with. */
  async function restaurant(req: FastifyRequest, reply: FastifyReply, id: string, values: Values, extra: { error?: string; status?: number } = {}) {
    const ctx = await ui.ctx(req);
    const view = await tables.getRestaurant(req.workspaceId, id);
    const row = view ? await tables.restaurantRow(req.workspaceId, id) : null;
    if (!view || !row) return ui.send(req, reply, { ctx, title: "Not found", kind: OTHER_KINDS.help, main: notFoundPage(ctx, "That restaurant"), status: 404 });
    const asking = askingOf(values, row);
    const suits = within(T.DISH_SUITS, one(queryOf(req).suits));
    const book: BookState = { asking, error: extra.error };
    if (asking.date) {
      try {
        const { date, partySize, children, area, menuId } = asking;
        book.day = await tables.findTables(req.workspaceId, id, { date, partySize, children, ...(area && !menuId ? { area } : {}), ...(menuId ? { menuId } : {}) });
      } catch (err) {
        if (!(err instanceof DomainError)) throw err;
        book.refusal = { code: err.code, message: err.message };
      }
    }
    const [menu, dir, around] = await Promise.all([tables.listMenu(req.workspaceId, id, suits ? { suits } : {}), ui.directory(req), tables.searchRestaurants(req.workspaceId, { city: view.city })]);
    const nearby = [...around.filter((c) => c.id !== id && c.neighbourhood === view.neighbourhood), ...around.filter((c) => c.id !== id && c.neighbourhood !== view.neighbourhood)];
    const main = restaurantPage(ctx, { view, row, menu: menu ?? [], suits, book, photos: dir.photos, nearby });
    return ui.send(req, reply, { ctx, title: `${view.name}, ${view.neighbourhood}, ${view.city}`, description: view.description, kind: "restaurant", main, status: extra.status ?? 200 });
  }

  app.get<{ Params: { id: string } }>("/restaurants/:id", (req, reply) => restaurant(req, reply, req.params.id, queryOf(req)));

  /** Where a refused post sends the visitor back to: the restaurant, its box open at what they asked. */
  const backTo = (id: string, f: Values) => `/restaurants/${encodeURIComponent(id)}${query({ date: one(f.date), time: one(f.time), partySize: one(f.partySize), children: one(f.children) === "0" ? undefined : one(f.children), area: one(f.area), menuId: one(f.menuId) })}#book`;

  /** A post from the booking box: a write as whoever is signed in, or a sign-in that comes back to the box. */
  function boxPost(path: string, run: (req: FastifyRequest<{ Params: { id: string } }>, email: string, f: Values) => Promise<string>) {
    app.post<{ Params: { id: string } }>(path, async (req, reply) => {
      const f = (req.body ?? {}) as Values;
      const user = await ui.user(req);
      if (!user) return ui.signIn(req, reply, backTo(req.params.id, f));
      try {
        return reply.redirect(ui.at(req, await run(req, user.email, f)), 303);
      } catch (err) {
        if (!(err instanceof DomainError)) throw err;
        return restaurant(req, reply, req.params.id, f, { error: sentence(err.message), status: err.status });
      }
    });
  }

  boxPost("/restaurants/:id/hold", async (req, email, f) => {
    const hold = await tables.holdTable(req.workspaceId, email, holdAsk(req.params.id, f));
    return `/hold/${encodeURIComponent(hold.holdId)}`;
  });
  boxPost("/restaurants/:id/waitlist", async (req, email, f) => {
    const { partySize, children } = partyOf(f);
    const entry = await tables.joinWaitlist(req.workspaceId, email, { restaurantId: req.params.id, date: one(f.date) ?? "", time: one(f.time) ?? "", partySize, children });
    return `/reservations/waitlist?joined=${encodeURIComponent(entry.id)}`;
  });
  boxPost("/restaurants/:id/private-dining", async (req, email, f) => {
    const occasion = within(T.OCCASIONS, one(f.occasion));
    const note = (one(f.note) ?? "").trim().slice(0, 300);
    const sent = await tables.requestPrivateDining(req.workspaceId, email, { restaurantId: req.params.id, date: one(f.date) ?? "", time: one(f.time) ?? "", partySize: partyOf(f).partySize, ...(occasion ? { occasion } : {}), ...(note ? { note } : {}) });
    return `/reservations/waitlist?requested=${encodeURIComponent(sent.id)}#requests`;
  });
}

/** A hold as a form asks for one: the table, and for a set menu whether to add its pairing. */
export function holdAsk(restaurantId: string, f: Values) {
  const { partySize, children } = partyOf(f);
  const menuId = one(f.menuId) || null;
  return { restaurantId, date: one(f.date) ?? "", time: one(f.time) ?? "", partySize, children, area: (within(T.AREA_KINDS, one(f.area)) ?? "dining-room") as T.AreaKind, menuId, pairing: ["1", "true", "on"].includes(one(f.pairing) ?? "") };
}
