import type { StaysOffer } from "@benchme/scenarios";
import { DomainError } from "@benchme/site-kit";
import { PAGE_SIZE, pageOf } from "@benchme/site-ui";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { askShape, searchShape, toSearch, type SearchInput } from "../api/inputs.js";
import { askOf } from "../api/ops.js";
import { PAGES } from "../mcp/tools.js";
import { destinationsPage, homePage } from "./pages/home.js";
import { HELP_TOPICS, helpIndexPage, helpTopic, helpTopicPage } from "./pages/help.js";
import { notFoundPage, offersPage } from "./pages/misc.js";
import { resultsPage } from "./pages/results.js";
import { stayPage } from "./pages/stay.js";
import { placesOf } from "./parts.js";
import { one, queryOf, type Ui } from "./site.js";

const searchQuery = z.object(searchShape());
const askQuery = z.object(askShape());
/** How many reviews a property's page shows at a time. */
const REVIEWS_PER_PAGE = 5;

/** The pages anyone can read: home, destinations, search results, a place, the offers, the help centre. */
export function registerBrowsePages(app: FastifyInstance, ui: Ui): void {
  const { stays } = ui.d;

  app.get("/", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const [cities, directory, offers] = await Promise.all([stays.cities(req.workspaceId), stays.directory(req.workspaceId), stays.offers(req.workspaceId)]);
    // The best-reviewed place of each city (ten reviews or more), the four best of those: one a city, so the picks travel.
    const best = new Map<string, (typeof directory)[number]>();
    for (const p of [...directory].sort((a, b) => b.reviewScore - a.reviewScore || b.reviewCount - a.reviewCount || a.name.localeCompare(b.name))) if (p.reviewCount >= 10 && !best.has(p.city)) best.set(p.city, p);
    return ui.send(req, reply, { ctx, title: "Small hotels, well chosen", kind: PAGES.home, main: homePage(ctx, { cities, picks: [...best.values()].slice(0, 4), places: placesOf(directory), events: offers.events, subscribed: one(queryOf(req).subscribed) === "1" }) });
  });

  app.get("/destinations", async (req, reply) => {
    const ctx = await ui.ctx(req);
    return ui.send(req, reply, { ctx, title: "Destinations", kind: PAGES.home, main: destinationsPage(ctx, await stays.cities(req.workspaceId)) });
  });

  app.get("/search", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const parsed = searchQuery.safeParse(req.query);
    // A search the address spells wrongly is still a page: the defaults, and a line saying what was wrong.
    const search: SearchInput = parsed.success ? parsed.data : searchQuery.parse({ city: one(queryOf(req).city) });
    let problem = parsed.success ? undefined : "Check the search: some of it could not be read.";
    const member = ctx.user !== null;
    const run = async (s: SearchInput): Promise<StaysOffer[]> => {
      try {
        return await stays.search(req.workspaceId, toSearch(s), member);
      } catch (err) {
        if (!(err instanceof DomainError)) throw err;
        problem = `${err.message[0]?.toUpperCase()}${err.message.slice(1)}.`;
        return [];
      }
    };
    const offers = await run(search);
    const filtered = [search.kinds, search.amenities, search.neighbourhoods, search.minScore, search.minStars, search.priceMin, search.priceMax, search.freeCancellation, search.stepFree, search.breakfast].some((v) => v !== undefined && v !== false);
    // What the rail counts: the same search before its own filters narrow it.
    const base = filtered && !problem ? await run({ ...searchQuery.parse({}), city: search.city, checkIn: search.checkIn, checkOut: search.checkOut, adults: search.adults, children: search.children, pets: search.pets }) : offers;
    const [cities, directory, offered] = await Promise.all([stays.cities(req.workspaceId), stays.directory(req.workspaceId), stays.offers(req.workspaceId)]);
    const event = search.city && search.checkIn && search.checkOut ? (offered.events.find((e) => e.city.toLowerCase() === search.city?.toLowerCase() && e.from < (search.checkOut as string) && (search.checkIn as string) <= e.to) ?? null) : null;
    const main = resultsPage(ctx, { search, cities, slice: pageOf(offers, one(queryOf(req).page), PAGE_SIZE), base, places: placesOf(directory), event, member, problem });
    return ui.send(req, reply, { ctx, title: search.city ? `Stays in ${search.city}` : "All stays", kind: PAGES.results, main, status: problem && !parsed.success ? 400 : 200 });
  });

  app.get<{ Params: { id: string } }>("/stays/:id", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const parsed = askQuery.safeParse(req.query);
    const looking = parsed.success ? parsed.data : askQuery.parse({});
    let problem: string | undefined;
    let ask = null;
    try {
      ask = askOf(looking);
    } catch (err) {
      if (!(err instanceof DomainError)) throw err;
      problem = `${err.message[0]?.toUpperCase()}${err.message.slice(1)}.`;
    }
    const stay = await stays.getStay(req.workspaceId, req.params.id, ask, ctx.user !== null);
    if (!stay) return ui.send(req, reply, { ctx, title: "Not found", kind: PAGES.help, main: notFoundPage(ctx, "That place"), status: 404 });
    const [reviews, directory] = await Promise.all([stays.listReviews(req.workspaceId, stay.id), stays.directory(req.workspaceId)]);
    const main = stayPage(ctx, { stay, place: placesOf(directory).get(stay.id) ?? { cityIndex: 0, placeInCity: 0 }, looking, reviews: pageOf(reviews ?? [], one(queryOf(req).reviews), REVIEWS_PER_PAGE), allReviews: reviews ?? [], member: ctx.user !== null, problem });
    return ui.send(req, reply, { ctx, title: `${stay.name}, ${stay.city}`, description: stay.summary, kind: PAGES.stay, main });
  });

  app.get("/offers", async (req, reply) => {
    const ctx = await ui.ctx(req);
    return ui.send(req, reply, { ctx, title: "Offers", kind: PAGES.help, main: offersPage(ctx, (await stays.offers(req.workspaceId)).promos) });
  });

  app.get("/help", async (req, reply) => {
    const ctx = await ui.ctx(req);
    return ui.send(req, reply, { ctx, title: "Help centre", kind: PAGES.help, main: helpIndexPage(ctx) });
  });
  app.get<{ Params: { topic: string } }>("/help/:topic", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const topic = helpTopic(req.params.topic);
    if (!topic) return ui.send(req, reply, { ctx, title: "Not found", kind: PAGES.help, main: notFoundPage(ctx), status: 404 });
    const cities = await stays.cities(req.workspaceId);
    return ui.send(req, reply, { ctx, title: topic.title, description: topic.intro, kind: PAGES.help, main: helpTopicPage(ctx, topic, { cityTaxes: cities.map((c) => ({ city: c.city, perAdultPerNight: c.taxPerAdultPerNight })) }) });
  });

  // Anything else that is not the API's: the site's own 404, in its own skin.
  app.setNotFoundHandler(async (req, reply) => {
    if (req.url.split("?")[0]?.startsWith("/api/") || !req.workspaceId) return reply.code(404).send({ error: "NOT_FOUND" });
    const ctx = await ui.ctx(req);
    return ui.send(req, reply, { ctx, title: "Not found", kind: PAGES.help, main: notFoundPage(ctx), status: 404 });
  });
}

export const HELP_SLUGS = HELP_TOPICS.map((t) => t.slug);
