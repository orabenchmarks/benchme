import { CUJ2_NOW, air } from "@benchme/scenarios";
import type { FastifyInstance } from "fastify";
import { destinationsPage } from "./pages/destinations.js";
import { articlePage, faresPage, helpIndexPage, ownPage, tailwindPage } from "./pages/help.js";
import type { CityFare } from "./pages/home.js";
import { notFoundPage } from "./pages/misc.js";
import { statusDays, statusPage, type StatusPageData } from "./pages/status.js";
import { Places } from "./parts.js";
import { PAGES, attempt, one, queryOf, sentence, type Ui } from "./site.js";

/** How far ahead the destinations page looks for each city's lowest fare. */
const FARE_DAYS = 28;
/** A delay this long or longer is a disruption, as the disruptions page says: what a status card offers help for. */
const BAD_DELAY_MINUTES = 180;

/** The pages that inform: flight status, the help centre and its policy pages, the fares, Tailwind, the destinations. */
export function registerInfoPages(app: FastifyInstance, ui: Ui): void {
  const { catalog } = ui.d;
  const places = async (ws: string) => new Places(await catalog.listAirports(ws));

  app.get("/status", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const ws = req.workspaceId;
    const p = await places(ws);
    const q = queryOf(req);
    const days = statusDays(ctx.today, air.addDays);
    const asked = one(q.date) ?? "";
    const date = /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : ctx.today;
    const d: StatusPageData = { places: p, today: ctx.today, days, badDelay: BAD_DELAY_MINUTES };
    let status = 200;
    const number = (one(q.flight) ?? "").replace(/\s+/g, "").toUpperCase();
    const [from, to] = [p.find(one(q.from)), p.find(one(q.to))];
    if (number) {
      if (!/^[A-Z]{2}\d{1,4}$/.test(number)) {
        d.problem = `"${one(q.flight) ?? ""}" is not a flight number: ours are two letters and three digits, such as TM204.`;
        status = 422;
      } else {
        const got = await attempt(() => catalog.getFlightStatus(ws, number, date));
        if (!got.ok) d.problem = sentence(got.error.message);
        d.flight = { number, date, status: got.ok ? got.value : null };
        if (got.ok && !got.value) status = 404;
      }
    } else if (from && to) {
      d.route = { origin: from.code, destination: to.code, date, rows: await catalog.flightBoard(ws, { origin: from.code, destination: to.code, date }) };
    } else {
      const hub = p.airports.find((a) => a.hub) ?? (p.airports[0] as air.Airport);
      const rows = (await Promise.all(p.airports.filter((a) => a.code !== hub.code).map((a) => catalog.flightBoard(ws, { origin: hub.code, destination: a.code, date: ctx.today })))).flat();
      // The board from now on: what has already left is at the top only while it is still in the air.
      const now = CUJ2_NOW.slice(11, 16);
      d.departures = { origin: hub.code, rows: rows.filter((r) => r.status !== "arrived" && (r.estimatedDeparture ?? r.scheduledDeparture) >= air.timeOf(Math.max(0, air.minutesOf(now) - 60))).sort((a, b) => a.scheduledDeparture.localeCompare(b.scheduledDeparture)).slice(0, 14) };
    }
    const title = d.flight ? `${d.flight.number} flight status` : "Flight status";
    return ui.send(req, reply, { ctx, title, kind: PAGES.status, status, main: statusPage(ctx, d) });
  });

  app.get("/help", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const ws = req.workspaceId;
    const list = await catalog.listPolicies(ws);
    // The number the "what we arrange by phone" article gives: one source for the article and this page.
    return ui.send(req, reply, { ctx, title: "Help centre", kind: PAGES.help, main: helpIndexPage(ctx, list, air.AIR_PHONE) });
  });

  app.get<{ Params: { id: string } }>("/help/:id", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const ws = req.workspaceId;
    const list = await catalog.listPolicies(ws);
    const id = req.params.id.toLowerCase();
    if (id === "terms" || id === "privacy") return ui.send(req, reply, { ctx, title: id === "terms" ? "Conditions of carriage" : "Privacy and cookies", kind: PAGES.help, main: ownPage(ctx, id, list) });
    const article = await catalog.getPolicy(ws, id);
    if (!article) return ui.send(req, reply, { ctx, title: "Not found", kind: PAGES.help, status: 404, main: notFoundPage(ctx, "That help page") });
    return ui.send(req, reply, { ctx, title: article.title, description: article.summary, kind: PAGES.help, main: articlePage(ctx, article, list) });
  });

  app.get("/fares", async (req, reply) => {
    const ctx = await ui.ctx(req);
    return ui.send(req, reply, { ctx, title: "Fares compared", kind: PAGES.help, main: faresPage(ctx, await catalog.getPolicy(req.workspaceId, "fare-rules"), air.FARE_FAMILY_INFO) });
  });

  app.get("/tailwind", async (req, reply) => {
    const ctx = await ui.ctx(req);
    return ui.send(req, reply, { ctx, title: "Tallowmere Tailwind", kind: PAGES.help, main: tailwindPage(ctx, await catalog.getPolicy(req.workspaceId, "tailwind"), ctx.user !== null) });
  });

  app.get("/destinations", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const ws = req.workspaceId;
    const p = await places(ws);
    const origin = p.find(one(queryOf(req).origin)) ?? p.airports.find((a) => a.hub) ?? (p.airports[0] as air.Airport);
    const others = p.airports.filter((a) => a.code !== origin.code);
    const dates = Array.from({ length: FARE_DAYS }, (_, i) => air.addDays(ctx.today, i + 1));
    const lowest = await catalog.lowestFares(ws, { routes: others.map((a) => ({ origin: origin.code, destination: a.code })), dates, adults: 1 });
    const fares = others.map((airport): CityFare => {
      const best = lowest.filter((l) => l.destination === airport.code && l.from !== null).sort((a, b) => (a.from as number) - (b.from as number) || a.date.localeCompare(b.date))[0];
      return { airport, from: best?.from ?? null, date: best?.date ?? null };
    });
    return ui.send(req, reply, { ctx, title: "Destinations", kind: PAGES.home, main: destinationsPage(ctx, { places: p, origin, fares, routes: await catalog.listRoutes(ws) }) });
  });
}
