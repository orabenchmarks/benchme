import { air } from "@benchme/scenarios";
import { PAGE_SIZE, pageOf } from "@benchme/site-ui";
import type { FastifyInstance } from "fastify";
import { resultsPage, searchFirstPage } from "./pages/results.js";
import { lastBookable } from "./pages/widget.js";
import { Places } from "./parts.js";
import { filterFields, readResultsQuery } from "./search-query.js";
import { PAGES, attempt, queryOf, sentence, type Ui } from "./site.js";

/** How many days either side of the one asked for the date strip prices. */
const STRIP = 3;

/**
 * The results page: one direction of a search, as the address asks for it (search-query.ts). A round trip is two of
 * these: the flights out, then, once one is chosen, the flights back. Everything here is a search, which the ledger
 * does not keep: the itinerary chosen is read (and recorded) on the fare page that follows.
 */
export function registerSearchPages(app: FastifyInstance, ui: Ui): void {
  const { catalog } = ui.d;

  app.get("/flights", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const ws = req.workspaceId;
    const places = new Places(await catalog.listAirports(ws));
    const { q, missing } = readResultsQuery(queryOf(req), places);
    const title = q.to ? `Flights to ${places.city(q.to)}` : "Find a flight";
    if (missing.length) return ui.send(req, reply, { ctx, title, kind: PAGES.results, main: searchFirstPage(ctx, places, q, missing) });

    const aircraft = new Map((await catalog.listAircraft(ws)).map((a) => [a.type, a.name]));
    const party = { adults: q.adults, children: q.children, infants: q.infants, cabin: q.cabin };
    const outLeg = { origin: q.from, destination: q.to, date: q.depart };
    // On a round trip, the flight out once chosen is looked up in its own day's search: a list, so nothing is recorded.
    let outbound: air.FlightOffer | null = null;
    if (q.trip === "return" && q.ret && q.out) {
      const out = await attempt(() => catalog.search(ws, { ...outLeg, ...party, limit: 50 }));
      outbound = out.ok ? (out.value.items.find((o) => o.itineraryId === q.out) ?? null) : null;
    }
    const leg = outbound && q.ret ? { direction: "return" as const, origin: q.to, destination: q.from, date: q.ret } : { direction: "outbound" as const, ...outLeg };
    const ask = { origin: leg.origin, destination: leg.destination, date: leg.date, ...party, sort: q.sort, limit: 50 };
    const [all, narrowed] = await Promise.all([attempt(() => catalog.search(ws, ask)), attempt(() => catalog.search(ws, { ...ask, ...filterFields(q) }))]);
    if (!all.ok || !narrowed.ok) {
      const error = !all.ok ? all.error : !narrowed.ok ? narrowed.error : null;
      const status = error?.status && error.status < 500 ? (error.status === 404 ? 404 : 422) : 200;
      return ui.send(req, reply, { ctx, title, kind: PAGES.results, status, main: resultsPage(ctx, { q, places, aircraft, leg, slice: pageOf([], undefined, PAGE_SIZE), total: 0, shown: 0, unfiltered: [], strip: [], outbound, problem: sentence(error?.message ?? "the search could not be run") }) });
    }
    // A flight back that leaves before the flight out has landed is not a way back.
    const fits = (o: air.FlightOffer) => !outbound || o.date > outbound.date || o.departs > outbound.arrives;
    const unfiltered = all.value.items.filter(fits);
    const shown = narrowed.value.items.filter(fits).filter((o) => q.max === undefined || Math.min(...o.fares.map((f) => f.total)) <= q.max);
    const first = leg.direction === "return" ? q.depart : ctx.today;
    const last = lastBookable(ctx.today);
    const dates = Array.from({ length: STRIP * 2 + 1 }, (_, i) => air.addDays(leg.date, i - STRIP)).filter((d) => d >= first && d <= last);
    const strip = await catalog.lowestFares(ws, { routes: [{ origin: leg.origin, destination: leg.destination }], dates, ...party });
    const main = resultsPage(ctx, { q, places, aircraft, leg, slice: pageOf(shown, q.page, PAGE_SIZE), total: unfiltered.length, shown: shown.length, unfiltered, strip, outbound });
    return ui.send(req, reply, { ctx, title: leg.direction === "return" ? `Flights back to ${places.city(leg.destination)}` : title, kind: PAGES.results, main });
  });
}
