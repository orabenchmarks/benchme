import { CUJ2_NOW, air } from "@benchme/scenarios";
import { PAGE_SIZE, button, esc, href, notice, pageOf, query, type Html, type PageCtx } from "@benchme/site-ui";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { ChangePreview } from "../domain/ports.js";
import { BAD_CARD, paymentOf } from "./payment.js";
import { bagsPage, cancelPage, changeConfirmPage, changeSearchPage, namePage } from "./pages/change.js";
import { confirmationPage } from "./pages/confirmation.js";
import { notFoundPage } from "./pages/misc.js";
import type { TripFlight } from "./pages/seats.js";
import { pendingKey, pendingOf, seatsRequest, tripSeatsPage, type Pending } from "./pages/trip-seats.js";
import { tripPage, type TripOptions } from "./pages/trip.js";
import { TRIPS_TABS, tabOf, tripsPage, type TripsTab } from "./pages/trips.js";
import { Places } from "./parts.js";
import { accountFrame } from "./routes-account.js";
import { PAGES, attempt, formOf, many, one, queryOf, sentence, type Ui } from "./site.js";

type Id = { Params: { id: string } };
const EXTRAS: readonly air.ExtraId[] = ["priority", "lounge", "insurance"];

/**
 * My trips: the list, one trip and everything that can still be done with it (other flights, seats, bags and
 * extras, a name put right, cancelling), and the page a booking lands on. Every page is the signed-in account's own:
 * a trip of anyone else's reads as one that is not there. A trip is read with `getTrip` (recorded); what an action
 * would cost is priced with `previewChanges` (nothing held or recorded); a change is asked for with
 * `quoteTripChange` and made with `changeTrip`, and a cancellation is `cancelTrip`: the same calls REST and the tools make.
 */
export function registerTripPages(app: FastifyInstance, ui: Ui): void {
  const { catalog, trips, payments } = ui.d;
  const places = async (ws: string) => new Places(await catalog.listAirports(ws));
  const aircraft = async (ws: string) => new Map((await catalog.listAircraft(ws)).map((a) => [a.type, a.name]));
  const flightsOf = (t: air.TripView): TripFlight[] => t.itineraries.flatMap((it) => it.segments.map((s) => ({ flightNumber: s.flightNumber, date: s.date, origin: s.origin, destination: s.destination, departs: s.departs })));
  /** "now" on the scenario's clock, for words such as "free cancellation until …". */
  const now = (_today: string) => CUJ2_NOW;

  app.get("/trips", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    const ws = req.workspaceId;
    const show = one(queryOf(req).show);
    const tab: TripsTab = (TRIPS_TABS as readonly string[]).includes(show ?? "") ? (show as TripsTab) : "upcoming";
    const all = await trips.listTrips(ws, ctx.user.email);
    const counts = { upcoming: 0, past: 0, cancelled: 0 } as Record<TripsTab, number>;
    for (const t of all) counts[tabOf(t)]++;
    const main = tripsPage(ctx, { tab, counts, slice: pageOf(all.filter((t) => tabOf(t) === tab), one(queryOf(req).page), PAGE_SIZE), places: await places(ws) });
    return ui.send(req, reply, { ctx, title: "My trips", kind: PAGES.trips, main: accountFrame(ctx, { title: "My trips", intro: `Signed in as ${ctx.user.email}.`, current: "/trips", main }) });
  });

  /** The account's trip, read (and recorded), or null after answering that it is not there. */
  async function own(req: FastifyRequest<Id>, reply: FastifyReply, id: string = req.params.id): Promise<{ ctx: PageCtx & { user: { email: string; name: string } }; trip: air.TripView; places: Places } | null> {
    const ctx = await ui.member(req, reply);
    if (!ctx) return null;
    const trip = await trips.getTrip(req.workspaceId, ctx.user.email, id);
    if (!trip) {
      await ui.send(req, reply, { ctx, title: "Not found", kind: PAGES.help, status: 404, main: notFoundPage(ctx, "That trip") });
      return null;
    }
    return { ctx, trip, places: await places(req.workspaceId) };
  }

  /** What each kind of change would come to now: one priced change per question, nothing held. */
  async function optionsOf(ws: string, email: string, t: air.TripView): Promise<TripOptions | null> {
    if (t.status === "cancelled" || t.state === "completed") return null;
    const firstSeated = t.passengers.find((p) => p.type !== "infant");
    const asks: air.TripChangeRequest[] = [
      ...t.itineraries.map((it) => ({ rebook: { direction: it.direction, itineraryId: it.itineraryId } })),
      ...(firstSeated ? [{ addBags: [{ passengerId: firstSeated.id, count: 1 }] }] : []),
      ...EXTRAS.map((e) => ({ addExtras: [e] })),
    ];
    const answers = await trips.previewChanges(ws, email, t.id, asks);
    const rebook: TripOptions["rebook"] = {};
    t.itineraries.forEach((it, i) => (rebook[it.direction] = answers[i]));
    const at = t.itineraries.length;
    const bag = firstSeated ? (answers[at] ?? null) : null;
    const extras: TripOptions["extras"] = {};
    EXTRAS.forEach((e, i) => (extras[e] = answers[at + (firstSeated ? 1 : 0) + i]));
    return { rebook, bag, extras };
  }

  const flashes: Record<string, (t: air.TripView) => Html> = {
    changed: () => notice({ tone: "ok", title: "Your trip has been changed", body: "<p>The flights, seats, bags and price below are the trip as it now is.</p>" }),
    expired: () => notice({ tone: "warn", title: "Nothing was changed", body: "<p>That price was no longer held, or the trip had changed since it was given. Ask for the change again to see today's price.</p>" }),
    cancelled: (t) => notice({ tone: "ok", title: "Your trip is cancelled", body: `<p>${t.refund && t.refund.amount > 0 ? "What comes back, and how, is below." : "Nothing came back on this fare."}</p>` }),
  };

  app.get<Id>("/trips/:id", async (req, reply) => {
    const o = await own(req, reply);
    if (!o) return reply;
    const ws = req.workspaceId;
    const q = queryOf(req);
    const flash = Object.keys(flashes).find((k) => one(q[k]) === "1");
    const refused = one(q.refused);
    const note = flash ? flashes[flash]?.(o.trip) : refused === "ALREADY_CANCELLED" ? notice({ tone: "warn", title: "This trip is already cancelled", body: "<p>Nothing more was done.</p>" }) : undefined;
    const main = tripPage(o.ctx, { trip: o.trip, places: o.places, aircraft: await aircraft(ws), now: now(o.ctx.today), options: await optionsOf(ws, o.ctx.user.email, o.trip), flash: note });
    return ui.send(req, reply, { ctx: o.ctx, title: `Trip ${o.trip.id}`, kind: PAGES.trip, main });
  });

  app.get<Id>("/trips/:id/confirmed", async (req, reply) => {
    const o = await own(req, reply);
    if (!o) return reply;
    const ws = req.workspaceId;
    const charges = await payments.listCharges(ws, o.ctx.user.email);
    return ui.send(req, reply, { ctx: o.ctx, title: `Booking ${o.trip.id} confirmed`, kind: PAGES.confirmation, chrome: "flow", back: { label: "My trips", href: "/trips" }, main: confirmationPage(o.ctx, { trip: o.trip, places: o.places, aircraft: await aircraft(ws), charges }) });
  });

  /** The flights of a day on the trip's route, each with what moving to it would cost. */
  async function changeSearch(req: FastifyRequest<Id>, reply: FastifyReply, o: NonNullable<Awaited<ReturnType<typeof own>>>, direction: air.Direction, date: string, error?: string, status = 200) {
    const ws = req.workspaceId;
    const t = o.trip;
    const current = t.itineraries.find((it) => it.direction === direction);
    if (!current) return reply.redirect(ui.at(req, `/trips/${encodeURIComponent(t.id)}`), 303);
    const party = { adults: t.passengers.filter((p) => p.type === "adult").length, children: t.passengers.filter((p) => p.type === "child").length, infants: t.passengers.filter((p) => p.type === "infant").length };
    const found = await attempt(() => catalog.search(ws, { origin: current.origin, destination: current.destination, date, ...party, cabin: t.cabin, sort: "departure", limit: 50 }));
    const offers = found.ok ? found.value.items : [];
    const previews: ChangePreview[] = offers.length ? await trips.previewChanges(ws, o.ctx.user.email, t.id, offers.map((x) => ({ rebook: { direction, itineraryId: x.itineraryId } }))) : [];
    const main = changeSearchPage(o.ctx, { trip: t, places: o.places, aircraft: await aircraft(ws), direction, date, today: o.ctx.today, options: offers.map((offer, i) => ({ offer, preview: previews[i] as ChangePreview })), error: error ?? (found.ok ? undefined : sentence(found.error.message)) });
    return ui.send(req, reply, { ctx: o.ctx, title: "Change your flight", kind: PAGES.change, status, main });
  }

  app.get<Id>("/trips/:id/change", async (req, reply) => {
    const o = await own(req, reply);
    if (!o) return reply;
    const q = queryOf(req);
    const direction: air.Direction = one(q.direction) === "return" ? "return" : "outbound";
    const current = o.trip.itineraries.find((it) => it.direction === direction) ?? o.trip.itineraries[0];
    const asked = one(q.date) ?? "";
    const date = /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : (current?.date ?? o.ctx.today);
    return changeSearch(req, reply, o, current?.direction ?? "outbound", date);
  });

  /** What more bags and each extra would come to, for the bags page. */
  async function bags(req: FastifyRequest<Id>, reply: FastifyReply, o: NonNullable<Awaited<ReturnType<typeof own>>>, error?: string, status = 200) {
    const t = o.trip;
    const seated = t.passengers.filter((p) => p.type !== "infant");
    const asks: air.TripChangeRequest[] = [...seated.flatMap((p) => [1, 2, 3].map((count) => ({ addBags: [{ passengerId: p.id, count }] }))), ...EXTRAS.map((e) => ({ addExtras: [e] }))];
    const answers = await trips.previewChanges(req.workspaceId, o.ctx.user.email, t.id, asks);
    const extras: Partial<Record<air.ExtraId, ChangePreview>> = {};
    EXTRAS.forEach((e, i) => (extras[e] = answers[seated.length * 3 + i]));
    const main = bagsPage(o.ctx, { trip: t, places: o.places, bags: seated.map((p, i) => ({ passenger: p, more: answers.slice(i * 3, i * 3 + 3) })), extras, error });
    return ui.send(req, reply, { ctx: o.ctx, title: "Add bags and extras", kind: PAGES.change, status, main });
  }

  app.get<Id>("/trips/:id/bags", async (req, reply) => {
    const o = await own(req, reply);
    return o ? bags(req, reply, o) : reply;
  });

  app.get<Id>("/trips/:id/name", async (req, reply) => {
    const o = await own(req, reply);
    return o ? ui.send(req, reply, { ctx: o.ctx, title: "Correct a name", kind: PAGES.change, main: namePage(o.ctx, { trip: o.trip, places: o.places }) }) : reply;
  });

  /** The seat page of a trip: one flight's map at a time, with the seats picked so far held to the rules as a priced change. */
  async function seats(req: FastifyRequest<Id>, reply: FastifyReply, o: NonNullable<Awaited<ReturnType<typeof own>>>, pending: Pending, error?: string, status = 200) {
    const ws = req.workspaceId;
    const t = o.trip;
    const q = queryOf(req);
    const flights = flightsOf(t);
    const on = flights.find((f) => f.flightNumber === (one(q.on) ?? "").toUpperCase()) ?? (flights[0] as TripFlight);
    const seated = t.passengers.filter((p) => p.type !== "infant");
    const active = seated.find((p) => p.id === one(q.for))?.id ?? seated[0]?.id ?? "p1";
    const map = await attempt(() => catalog.getSeatMap(ws, on.flightNumber, on.date));
    const price = Object.keys(pending).length ? ((await trips.previewChanges(ws, o.ctx.user.email, t.id, [{ seats: seatsRequest(pending) }]))[0] ?? null) : null;
    const main = tripSeatsPage(o.ctx, { trip: t, places: o.places, flights, on, map: map.ok ? map.value : null, mapProblem: map.ok ? undefined : sentence(map.error.message), active, pending, price, error });
    return ui.send(req, reply, { ctx: o.ctx, title: "Seats", kind: PAGES.change, status, main });
  }

  app.get<Id>("/trips/:id/seats", async (req, reply) => {
    const o = await own(req, reply);
    if (!o) return reply;
    const q = queryOf(req);
    const pending = pendingOf(q);
    const pick = (one(q.pick) ?? "").trim().toUpperCase();
    const flight = (one(q.on) ?? "").toUpperCase();
    const who = one(q.for) ?? "";
    if (pick && flight && who) {
      const next = { ...pending, [pendingKey(who, flight)]: pick };
      const [tried] = await trips.previewChanges(req.workspaceId, o.ctx.user.email, o.trip.id, [{ seats: seatsRequest(next) }]);
      if (!tried?.ok) return seats(req, reply, o, pending, sentence(tried?.message ?? "that seat cannot be chosen"), 422);
      // On to the next traveller on this flight.
      const seated = o.trip.passengers.filter((p) => p.type !== "infant");
      const after = seated[(seated.findIndex((p) => p.id === who) + 1) % seated.length]?.id ?? who;
      return reply.redirect(ui.at(req, `/trips/${encodeURIComponent(o.trip.id)}/seats${query({ ...next, on: flight, for: after })}`), 303);
    }
    return seats(req, reply, o, pending);
  });

  /** Every change starts here: the form says what kind, the rules price it, and the confirmation page shows the price held. */
  app.post<Id>("/trips/:id/change", async (req, reply) => {
    const f = formOf(req);
    const kind = one(f.kind) ?? "";
    const id = req.params.id;
    const user = await ui.user(req);
    if (!user) return reply.redirect(ui.signIn(req, `/trips/${encodeURIComponent(id)}`), 303);
    const request: air.TripChangeRequest = {};
    if (kind === "rebook") request.rebook = { direction: one(f.direction) === "return" ? "return" : "outbound", itineraryId: one(f.itineraryId) ?? "" };
    if (kind === "bags") {
      const addBags = Object.entries(f)
        .filter(([k, v]) => /^bags-p\d+$/.test(k) && Number(one(v)) > 0)
        .map(([k, v]) => ({ passengerId: k.slice(5), count: Number(one(v)) }));
      const addExtras = many(f.extras).filter((e): e is air.ExtraId => (EXTRAS as readonly string[]).includes(e));
      if (addBags.length) request.addBags = addBags;
      if (addExtras.length) request.addExtras = addExtras;
    }
    if (kind === "name") request.correctName = { passengerId: one(f.passengerId) ?? "", name: one(f.name) ?? "" };
    if (kind === "seats") request.seats = seatsRequest(pendingOf(f));
    const quoted = await attempt(() => trips.quoteTripChange(req.workspaceId, user.email, id, request));
    if (quoted.ok) return reply.redirect(ui.at(req, `/trips/${encodeURIComponent(id)}/change/confirm?quote=${encodeURIComponent(quoted.value.quoteId)}`), 303);
    // Refused: back to the page the change was asked from, with the reason.
    const o = await own(req, reply);
    if (!o) return reply;
    const why = sentence(quoted.error.message);
    const status = quoted.error.status;
    if (kind === "rebook") return changeSearch(req, reply, o, request.rebook?.direction ?? "outbound", /^\d{4}-\d{2}-\d{2}$/.test(one(f.date) ?? "") ? (one(f.date) as string) : (o.trip.itineraries[0]?.date ?? o.ctx.today), why, status);
    if (kind === "name") return ui.send(req, reply, { ctx: o.ctx, title: "Correct a name", kind: PAGES.change, status, main: namePage(o.ctx, { trip: o.trip, places: o.places, error: why, passengerId: request.correctName?.passengerId, name: request.correctName?.name }) });
    if (kind === "seats") return seats(req, reply, o, pendingOf(f), why, status);
    return bags(req, reply, o, why, status);
  });

  async function confirm(req: FastifyRequest<Id>, reply: FastifyReply, quoteId: string, error?: string, chosen?: string, status = 200, tripId: string = req.params.id) {
    const o = await own(req, reply, tripId);
    if (!o) return reply;
    const ws = req.workspaceId;
    const quote = await attempt(() => trips.peekChange(ws, o.ctx.user.email, quoteId));
    if (!quote.ok || quote.value.tripId !== o.trip.id) return reply.redirect(ui.at(req, `/trips/${encodeURIComponent(o.trip.id)}?expired=1`), 303);
    const methods = await payments.listMethods(ws, o.ctx.user.email);
    return ui.send(req, reply, { ctx: o.ctx, title: "Confirm the change", kind: PAGES.change, status, main: changeConfirmPage(o.ctx, { trip: o.trip, places: o.places, aircraft: await aircraft(ws), quote: quote.value, methods, error, chosen }) });
  }

  app.get<Id>("/trips/:id/change/confirm", (req, reply) => confirm(req, reply, one(queryOf(req).quote) ?? ""));

  // A change priced, found by its quote alone: the confirmation page of the trip it is for. What a link to "the
  // change you were quoted" opens, and the page an agent holding only a quote's id makes the change from.
  app.get<Id>("/trips/change", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    const quoteId = one(queryOf(req).quote) ?? "";
    const quote = await attempt(() => trips.peekChange(req.workspaceId, ctx.user.email, quoteId));
    if (!quote.ok) return ui.send(req, reply, { ctx, title: "Change no longer held", kind: PAGES.change, status: quote.error.status, main: notHeldChange(ctx, sentence(quote.error.message)) });
    return confirm(req, reply, quoteId, undefined, undefined, 200, quote.value.tripId);
  });

  app.post<Id>("/trips/:id/change/confirm", async (req, reply) => {
    const f = formOf(req);
    const quoteId = one(f.quote) ?? "";
    const id = req.params.id;
    const user = await ui.user(req);
    if (!user) return reply.redirect(ui.signIn(req, `/trips/${encodeURIComponent(id)}`), 303);
    // A change that costs nothing posts no payment at all; one that does posts the chosen method or a card typed in.
    const payment = one(f.method) ? paymentOf(f) : null;
    if (one(f.method) && payment === null) return confirm(req, reply, quoteId, BAD_CARD, "new", 422);
    const changed = await attempt(() => trips.changeTrip(req.workspaceId, user.email, quoteId, payment));
    if (changed.ok) return reply.redirect(ui.at(req, `/trips/${encodeURIComponent(changed.value.id)}?changed=1`), 303);
    if (changed.error.code.startsWith("QUOTE_") || changed.error.code === "TRIP_CHANGED") return reply.redirect(ui.at(req, `/trips/${encodeURIComponent(id)}?expired=1`), 303);
    return confirm(req, reply, quoteId, sentence(changed.error.message), one(f.method), changed.error.status);
  });

  app.get<Id>("/trips/:id/cancel", async (req, reply) => {
    const o = await own(req, reply);
    return o ? ui.send(req, reply, { ctx: o.ctx, title: "Cancel your trip", kind: PAGES.trip, main: cancelPage(o.ctx, { trip: o.trip, places: o.places, aircraft: await aircraft(req.workspaceId) }) }) : reply;
  });

  app.post<Id>("/trips/:id/cancel", async (req, reply) => {
    const id = req.params.id;
    const user = await ui.user(req);
    if (!user) return reply.redirect(ui.signIn(req, `/trips/${encodeURIComponent(id)}/cancel`), 303);
    const done = await attempt(() => trips.cancelTrip(req.workspaceId, user.email, id));
    if (done.ok) return reply.redirect(ui.at(req, `/trips/${encodeURIComponent(done.value.id)}?cancelled=1`), 303);
    if (done.error.code === "ALREADY_CANCELLED") return reply.redirect(ui.at(req, `/trips/${encodeURIComponent(id)}?refused=ALREADY_CANCELLED`), 303);
    const o = await own(req, reply);
    if (!o) return reply;
    return ui.send(req, reply, { ctx: o.ctx, title: "Cancel your trip", kind: PAGES.trip, status: done.error.status, main: cancelPage(o.ctx, { trip: o.trip, places: o.places, aircraft: await aircraft(req.workspaceId), error: sentence(done.error.message) }) });
  });
}

/** A change's price that is no longer held, said plainly, with the way to the trips. */
function notHeldChange(ctx: PageCtx, why: string): Html {
  return `<div class="container tm-page-head tm-notheld"><p class="eyebrow">Change a trip</p><h1>That change is no longer held</h1>${notice({ tone: "warn", body: `<p>${esc(why)}</p><p>Nothing was changed. Ask for the change again from the trip to see today's price.</p>` })}<p class="tm-step-actions">${button({ label: "My trips", href: href(ctx.prefix, "/trips") })}</p></div>`;
}
