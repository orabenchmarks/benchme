import { air } from "@benchme/scenarios";
import type { FastifyInstance } from "fastify";
import { homePage, type CityFare } from "./pages/home.js";
import { notFoundPage } from "./pages/misc.js";
import { Places } from "./parts.js";
import { PAGES, one, queryOf, type Ui } from "./site.js";

/** How far ahead the home page looks for each destination's lowest fare. */
const FARE_DAYS = 28;

/** The pages anyone can read that are not the search itself: home, and what is not found. */
export function registerBrowsePages(app: FastifyInstance, ui: Ui): void {
  const { catalog } = ui.d;

  app.get("/", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const ws = req.workspaceId;
    const places = new Places(await catalog.listAirports(ws));
    const origin = places.find(one(queryOf(req).origin)) ?? places.airports.find((a) => a.hub) ?? (places.airports[0] as air.Airport);
    const others = places.airports.filter((a) => a.code !== origin.code);
    const dates = Array.from({ length: FARE_DAYS }, (_, i) => air.addDays(ctx.today, i + 1));
    const lowest = await catalog.lowestFares(ws, { routes: others.map((a) => ({ origin: origin.code, destination: a.code })), dates, adults: 1 });
    const fares = others.map((airport): CityFare => {
      const best = lowest.filter((l) => l.destination === airport.code && l.from !== null).sort((a, b) => (a.from as number) - (b.from as number) || a.date.localeCompare(b.date))[0];
      return { airport, from: best?.from ?? null, date: best?.date ?? null };
    });
    // No membership is read here: a home page is not a read of anyone's account. Its Tailwind band is the same for all.
    return ui.send(req, reply, { ctx, title: "Flights between six cities", kind: PAGES.home, main: homePage(ctx, { places, origin, fares, membership: null, subscribed: one(queryOf(req).subscribed) === "1" }) });
  });

  // Anything else that is not the API's: the site's own 404, in its own skin.
  app.setNotFoundHandler(async (req, reply) => {
    if (req.url.split("?")[0]?.startsWith("/api/") || !req.workspaceId) return reply.code(404).send({ error: "NOT_FOUND" });
    const ctx = await ui.ctx(req);
    return ui.send(req, reply, { ctx, title: "Not found", kind: PAGES.help, main: notFoundPage(ctx), status: 404 });
  });
}
