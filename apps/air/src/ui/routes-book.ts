import { air } from "@benchme/scenarios";
import type { DomainError } from "@benchme/site-kit";
import { button, esc, href, notice, query, type PageCtx } from "@benchme/site-ui";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { TripPreview } from "../domain/ports.js";
import { EXTRAS, draftQuery, lapProblem, named, partyOf, readDraft, slotKind, toRequest, type Draft } from "./draft.js";
import { BAD_CARD, paymentOf } from "./payment.js";
import { notHeldPage, payPage, reviewPage } from "./pages/checkout.js";
import { extrasPage, type OptionPrice } from "./pages/extras.js";
import { farePage } from "./pages/fare.js";
import { stepHref } from "./pages/flow.js";
import { passengersPage } from "./pages/passengers.js";
import { seatedSlots, seatsPage, type TripFlight } from "./pages/seats.js";
import { Places, lookingParams } from "./parts.js";
import { PAGES, attempt, formOf, one, queryOf, sentence, type Ui } from "./site.js";

type Fared = Draft & { fare: air.FareFamilyId };
const SEAT_CODES = new Set(["FLIGHT_NOT_IN_TRIP", "UNKNOWN_SEAT", "INFANT_HAS_NO_SEAT", "WRONG_CABIN", "SEAT_NOT_AVAILABLE", "SEAT_TAKEN", "EXIT_ROW_NOT_ALLOWED", "BASSINET_ROW_RESERVED", "DUPLICATE_SEAT"]);
const EXTRA_CODES = new Set(["EXTRA_NOT_AVAILABLE", "TOO_MANY_BAGS", "INFANT_HAS_NO_BAGS"]);
/** Refusals that mean the flights themselves can no longer be had: back to the fare page, which says so. */
const FLIGHT_CODES = new Set(["UNKNOWN_ITINERARY", "CONNECTION_TOO_SHORT", "CONNECTION_TOO_LONG", "RETURN_MISMATCH", "RETURN_BEFORE_OUTBOUND", "OUTSIDE_SCHEDULE", "BOOKING_CLOSED", "FLIGHT_CANCELLED", "SOLD_OUT", "NOT_ENOUGH_SEATS"]);

/**
 * The booking flow: fare → passengers → seats → extras → review → payment → the confirmation (routes-trips.ts).
 * Every step is a page of its own whose address holds the booking so far (draft.ts), and every step but the last two
 * prices it with `previewTrip`, which holds and records nothing. The fare page reads the itinerary (recorded), the
 * seat page the seat map (recorded); the review posts the quote (recorded) and the payment page books against it.
 * Nothing here works anything out: every price and every refusal is the rules'.
 */
export function registerBookingFlow(app: FastifyInstance, ui: Ui): void {
  const { catalog, trips, payments } = ui.d;
  const places = async (ws: string) => new Places(await catalog.listAirports(ws));
  const emailOf = (ctx: PageCtx) => ctx.user?.email ?? "";

  /** The fare page: each direction read in full for the party, the fare families side by side. */
  app.get("/book/fare", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const ws = req.workspaceId;
    const values = queryOf(req);
    const draft = readDraft(values);
    if (!draft) return reply.redirect(ui.at(req, "/flights"), 303);
    const party = partyOf(values);
    const p = await places(ws);
    const ids = [draft.out, ...(draft.back ? [draft.back] : [])];
    const legs: air.ItineraryDetail[] = [];
    for (const id of ids) {
      const got = await attempt(() => catalog.getItinerary(ws, id, party));
      if (!got.ok) return ui.send(req, reply, { ctx, title: "Not found", kind: PAGES.itinerary, status: got.error.status === 404 ? 404 : 422, main: problemPage(ctx, "That flight cannot be booked", sentence(got.error.message)) });
      legs.push(got.value);
    }
    const out = legs[0] as air.ItineraryDetail;
    const cabin = one(values.cabin) === "business" || draft.fare === "business" ? "business" : "economy";
    const back = href(ctx.prefix, `/flights${query({ ...lookingParams({ from: out.origin, to: out.destination, depart: out.date, ret: legs[1]?.date, ...party, cabin }) })}`);
    return ui.send(req, reply, { ctx, title: `Choose a fare to ${p.city(out.destination)}`, kind: PAGES.itinerary, main: farePage(ctx, { places: p, legs, party, cabin, preferred: draft.fare ?? undefined, back, problem: one(values.problem) ? "Choose a fare to go on." : undefined }) });
  });

  /** The draft, priced: the step's rail. A refusal says which step must put it right. */
  async function preview(ctx: PageCtx, ws: string, d: Fared): Promise<{ ok: true; value: TripPreview } | { ok: false; error: DomainError }> {
    return attempt(() => trips.previewTrip(ws, emailOf(ctx), toRequest(d).request));
  }

  /** The step a refusal belongs to, shown with the reason: the flights, the passengers, the seats or the extras. */
  async function refused(req: FastifyRequest, reply: FastifyReply, ctx: PageCtx, d: Fared, error: DomainError): Promise<FastifyReply> {
    if (FLIGHT_CODES.has(error.code)) return reply.redirect(stepHref(ctx, "Fare", d, { problem: "1" }), 303);
    if (SEAT_CODES.has(error.code)) return seats(req, reply, ctx, d, { status: 422 });
    if (EXTRA_CODES.has(error.code)) return extras(req, reply, ctx, { ...d, extras: [], travellers: d.travellers.map((t) => ({ ...t, bags: 0 })) }, sentence(error.message), 422);
    return passengers(req, reply, ctx, d, sentence(error.message), 422);
  }

  /** The draft of this request with a fare, or null after sending the visitor to the step that is missing. */
  function fared(req: FastifyRequest, reply: FastifyReply, values = queryOf(req)): Fared | null {
    const d = readDraft(values);
    if (!d) {
      reply.redirect(ui.at(req, "/flights"), 303);
      return null;
    }
    if (!d.fare) {
      reply.redirect(ui.at(req, `/book/fare${draftQuery(d)}`), 303);
      return null;
    }
    return d as Fared;
  }

  async function passengers(req: FastifyRequest, reply: FastifyReply, ctx: PageCtx, d: Fared, error?: string, status = 200): Promise<FastifyReply> {
    const ws = req.workspaceId;
    const priced = await preview(ctx, ws, { ...d, travellers: d.travellers.map((t) => ({ ...t, seats: {}, bags: 0 })), extras: [] });
    if (!priced.ok) {
      if (FLIGHT_CODES.has(priced.error.code)) return reply.redirect(stepHref(ctx, "Fare", d, { problem: "1" }), 303);
      return ui.send(req, reply, { ctx, title: "Not available", kind: PAGES.passengers, status: 422, main: problemPage(ctx, "This trip cannot be booked online", sentence(priced.error.message), href(ctx.prefix, "/help/special-requests")) });
    }
    return ui.send(req, reply, { ctx, title: "Passengers", kind: PAGES.passengers, chrome: "flow", back: { label: "Back to fares", href: `/book/fare${draftQuery(d)}` }, status, main: passengersPage(ctx, { places: await places(ws), draft: d, preview: priced.value, error }) });
  }

  app.get("/book/passengers", async (req, reply) => {
    const d = fared(req, reply);
    if (!d) return reply;
    const ctx = await ui.ctx(req);
    return passengers(req, reply, ctx, d, one(queryOf(req).missing) ? "Give every traveller's full name and date of birth." : undefined, one(queryOf(req).missing) ? 422 : 200);
  });

  /** The flights of a priced trip, in the order they fly. */
  const flightsOf = (p: TripPreview): TripFlight[] => p.itineraries.flatMap((it) => it.segments.map((s) => ({ flightNumber: s.flightNumber, date: s.date, origin: s.origin, destination: s.destination, departs: s.departs })));

  /** The seat page: one flight's map at a time, for one traveller at a time. A seat the rules no longer give (taken since, or not for this traveller) clears the draft's seats, and the page says why. */
  async function seats(req: FastifyRequest, reply: FastifyReply, ctx: PageCtx, given: Fared, o: { error?: string; status?: number } = {}): Promise<FastifyReply> {
    const ws = req.workspaceId;
    let d = given;
    let error = o.error;
    let priced = await preview(ctx, ws, d);
    if (!priced.ok && SEAT_CODES.has(priced.error.code)) {
      error = `${sentence(priced.error.message)} Your seats have been cleared: choose them again.`;
      d = { ...d, travellers: d.travellers.map((t) => ({ ...t, seats: {} })) };
      priced = await preview(ctx, ws, d);
    }
    if (!priced.ok) return refused(req, reply, ctx, d, priced.error);
    const flights = flightsOf(priced.value);
    const values = queryOf(req);
    const on = flights.find((f) => f.flightNumber === (one(values.on) ?? "").toUpperCase()) ?? (flights[0] as TripFlight);
    const seated = seatedSlots(d);
    const asked = Number(one(values.for)) - 1;
    const active = seated.includes(asked) ? asked : (seated.find((i) => !d.travellers[i]?.seats[on.flightNumber]) ?? seated[0] ?? 0);
    const map = await attempt(() => catalog.getSeatMap(ws, on.flightNumber, on.date));
    const mapProblem = map.ok ? (map.value ? undefined : { message: "This flight has no seat map.", retryable: false }) : { message: sentence(map.error.message), retryable: map.error.retryable };
    return ui.send(req, reply, { ctx, title: "Seats", kind: PAGES.seats, chrome: "flow", back: { label: "Back to passengers", href: `/book/passengers${draftQuery(d)}` }, status: o.status ?? (error ? 422 : map.ok ? 200 : 503), main: seatsPage(ctx, { places: await places(ws), draft: d, preview: priced.value, flights, on, map: map.ok ? map.value : null, active, error, mapProblem }) });
  }

  app.get("/book/seats", async (req, reply) => {
    const d = fared(req, reply);
    if (!d) return reply;
    const ctx = await ui.ctx(req);
    if (!named(d)) return reply.redirect(stepHref(ctx, "Passengers", d, { missing: "1" }), 303);
    const lap = lapProblem(d);
    if (lap) return passengers(req, reply, ctx, d, lap, 422);
    const priced = await preview(ctx, req.workspaceId, d);
    if (!priced.ok) return refused(req, reply, ctx, d, priced.error);
    // Who the rules made each traveller, by their date of birth, must be who the search counted: a child born too early is an adult's fare.
    const { order } = toRequest(d);
    const wrong = priced.value.passengers.find((p, i) => p.type !== slotKind(d, order[i] ?? 0));
    if (wrong) {
      const kind = slotKind(d, order[priced.value.passengers.indexOf(wrong)] ?? 0);
      return passengers(req, reply, ctx, d, `${wrong.name} is ${wrong.type === "infant" ? "a lap infant" : `an ${wrong.type === "adult" ? "adult" : "child"}`} on the day of travel by that date of birth, not ${kind === "adult" ? "an adult" : kind === "child" ? "a child" : "a lap infant"} as searched. Check the date, or search again with the right number of each.`, 422);
    }
    const values = queryOf(req);
    const pick = (one(values.pick) ?? "").trim().toUpperCase();
    const flights = flightsOf(priced.value);
    const on = flights.find((f) => f.flightNumber === (one(values.on) ?? "").toUpperCase()) ?? flights[0];
    const slot = Number(one(values.for)) - 1;
    if (pick && on && seatedSlots(d).includes(slot)) {
      const next: Fared = { ...d, travellers: d.travellers.map((t, i) => (i === slot ? { ...t, seats: { ...t.seats, [on.flightNumber]: pick } } : t)) };
      const tried = await preview(ctx, req.workspaceId, next);
      if (!tried.ok) {
        if (!SEAT_CODES.has(tried.error.code)) return refused(req, reply, ctx, next, tried.error);
        return seats(req, reply, ctx, d, { error: sentence(tried.error.message), status: 422 });
      }
      // On to the next traveller without a seat on this flight, then to the next flight that has one.
      const seated = seatedSlots(next);
      const waiting = (f: TripFlight) => seated.find((i) => !next.travellers[i]?.seats[f.flightNumber]);
      const here = waiting(on);
      const later = flights.slice(flights.indexOf(on) + 1).find((f) => waiting(f) !== undefined);
      const goTo = here !== undefined ? { on: on.flightNumber, for: here + 1 } : later ? { on: later.flightNumber, for: (waiting(later) ?? 0) + 1 } : { on: on.flightNumber, for: slot + 1 };
      return reply.redirect(stepHref(ctx, "Seats", next, goTo), 303);
    }
    return seats(req, reply, ctx, d);
  });

  /** What each option of the extras step would add: the trip priced with it, against the trip without it. */
  async function optionPrices(ctx: PageCtx, ws: string, d: Fared): Promise<{ bags: OptionPrice[]; extras: Record<air.ExtraId, OptionPrice & { name: string }> }> {
    const first = seatedSlots(d)[0] ?? 0;
    const price = async (change: Fared): Promise<{ total: number } | { refused: string }> => {
      const p = await preview(ctx, ws, change);
      return p.ok ? { total: p.value.total } : { refused: p.error.message };
    };
    const withBags = (n: number): Fared => ({ ...d, travellers: d.travellers.map((t, i) => (i === first ? { ...t, bags: n } : t)) });
    const bagTotals = await Promise.all([0, 1, 2, 3].map((n) => price(withBags(n))));
    const base = bagTotals[0];
    const bags = bagTotals.map((t): OptionPrice => ("refused" in t || !base || "refused" in base ? { refused: "refused" in t ? t.refused : "" } : { amount: Math.round((t.total - base.total) * 100) / 100 }));
    const none = await price({ ...d, extras: [] });
    const names: Record<air.ExtraId, string> = { priority: "Priority boarding", lounge: "Lounge pass", insurance: "Travel insurance" };
    const entries = await Promise.all(
      EXTRAS.map(async (id): Promise<[air.ExtraId, OptionPrice & { name: string }]> => {
        const p = await preview(ctx, ws, { ...d, extras: [id] });
        if (!p.ok) return [id, { refused: p.error.message, name: names[id] }];
        const line = p.value.priceLines.find((l) => l.code === "extra" && l.item === id);
        const amount = "refused" in none ? (line?.amount ?? 0) : Math.round((p.value.total - none.total) * 100) / 100;
        return [id, { amount, quantity: line?.quantity, name: names[id] }];
      }),
    );
    return { bags, extras: Object.fromEntries(entries) as Record<air.ExtraId, OptionPrice & { name: string }> };
  }

  async function extras(req: FastifyRequest, reply: FastifyReply, ctx: PageCtx, d: Fared, error?: string, status = 200): Promise<FastifyReply> {
    const ws = req.workspaceId;
    const priced = await preview(ctx, ws, d);
    if (!priced.ok) return refused(req, reply, ctx, d, priced.error);
    const options = await optionPrices(ctx, ws, d);
    return ui.send(req, reply, { ctx, title: "Bags and extras", kind: PAGES.extras, chrome: "flow", back: { label: "Back to seats", href: `/book/seats${draftQuery(d)}` }, status, main: extrasPage(ctx, { places: await places(ws), draft: d, preview: priced.value, ...options, error }) });
  }

  app.get("/book/extras", async (req, reply) => {
    const d = fared(req, reply);
    if (!d) return reply;
    const ctx = await ui.ctx(req);
    if (!named(d)) return reply.redirect(stepHref(ctx, "Passengers", d, { missing: "1" }), 303);
    return extras(req, reply, ctx, d);
  });

  async function review(req: FastifyRequest, reply: FastifyReply, ctx: PageCtx, d: Fared, error?: string, status = 200): Promise<FastifyReply> {
    const ws = req.workspaceId;
    const email = emailOf(ctx);
    const credits = email ? await trips.listCredits(ws, email) : { balance: 0, credits: [] };
    const asked = credits.balance > 0 ? d : { ...d, credit: false };
    const priced = await preview(ctx, ws, asked);
    if (!priced.ok) return refused(req, reply, ctx, d, priced.error);
    // What the account's tier takes off: the same trip priced for nobody, less what it costs this account.
    const plain = email && priced.value.loyalty ? await attempt(() => trips.previewTrip(ws, "", toRequest(asked).request)) : null;
    const saving = plain?.ok ? Math.max(0, Math.round((plain.value.total - priced.value.total) * 100) / 100) : 0;
    return ui.send(req, reply, { ctx, title: "Review your trip", kind: PAGES.review, chrome: "flow", back: { label: "Back to extras", href: `/book/extras${draftQuery(d)}` }, status, main: reviewPage(ctx, { places: await places(ws), draft: asked, preview: priced.value, creditBalance: credits.balance, saving, error }) });
  }

  app.get("/book/review", async (req, reply) => {
    const d = fared(req, reply);
    if (!d) return reply;
    const ctx = await ui.ctx(req);
    if (!named(d)) return reply.redirect(stepHref(ctx, "Passengers", d, { missing: "1" }), 303);
    return review(req, reply, ctx, d);
  });

  /** The review posts: the trip is quoted for the account (recorded), and the payment page shows what the quote fixed. */
  app.post("/book/review", async (req, reply) => {
    const d = fared(req, reply, formOf(req));
    if (!d) return reply;
    const ctx = await ui.ctx(req);
    const back = `/book/review${draftQuery(d)}`;
    if (!ctx.user) return reply.redirect(ui.signIn(req, back), 303);
    if (!named(d)) return reply.redirect(stepHref(ctx, "Passengers", d, { missing: "1" }), 303);
    const quoted = await attempt(() => trips.quoteTrip(req.workspaceId, emailOf(ctx), toRequest(d).request));
    if (!quoted.ok) return review(req, reply, ctx, d, sentence(quoted.error.message), quoted.error.status);
    return reply.redirect(ui.at(req, `/book/pay${query({ quote: quoted.value.quoteId, back })}`), 303);
  });

  async function pay(req: FastifyRequest, reply: FastifyReply, quoteId: string, back: string | undefined, error?: string, chosen?: string, status = 200, errorKind?: "card" | "price" | "retry") {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    const ws = req.workspaceId;
    const quote = await attempt(() => trips.peekQuote(ws, ctx.user.email, quoteId));
    if (!quote.ok) return ui.send(req, reply, { ctx, title: "Price no longer held", kind: PAGES.payment, chrome: "flow", status: quote.error.status, main: notHeldPage(ctx, { code: quote.error.code, message: quote.error.message, back }) });
    const methods = await payments.listMethods(ws, ctx.user.email);
    return ui.send(req, reply, { ctx, title: "Payment", kind: PAGES.payment, chrome: "flow", back: back ? { label: "Back to the review", href: back } : undefined, status, main: payPage(ctx, { places: await places(ws), quote: quote.value, methods, back: back ?? "/", error, errorKind, chosen }) });
  }

  const backOf = (v: string | undefined): string | undefined => (v && /^\/book\/review\?/.test(v) ? v : undefined);

  app.get("/book/pay", (req, reply) => pay(req, reply, one(queryOf(req).quote) ?? "", backOf(one(queryOf(req).back))));

  app.post("/book/pay", async (req, reply) => {
    const form = formOf(req);
    const quoteId = one(form.quote) ?? "";
    const back = backOf(one(form.back));
    const user = await ui.user(req);
    if (!user) return reply.redirect(ui.signIn(req, `/book/pay${query({ quote: quoteId, back })}`), 303);
    const payment = paymentOf(form);
    if (!payment) return pay(req, reply, quoteId, back, BAD_CARD, "new", 422);
    const booked = await attempt(() => trips.bookTrip(req.workspaceId, user.email, quoteId, payment));
    if (booked.ok) return reply.redirect(ui.at(req, `/trips/${encodeURIComponent(booked.value.id)}/confirmed`), 303);
    const err = booked.error;
    if (err.code.startsWith("QUOTE_")) {
      const ctx = await ui.ctx(req);
      return ui.send(req, reply, { ctx, title: "Price no longer held", kind: PAGES.payment, chrome: "flow", status: err.status, main: notHeldPage(ctx, { code: err.code, message: err.message, back }) });
    }
    // A fare that moved or seats that went cannot be paid for at this price; a booking that got no answer can be asked again.
    const kind = ["PRICE_CHANGED", "SOLD_OUT", "NOT_ENOUGH_SEATS", "SEAT_TAKEN", "CREDIT_CHANGED"].includes(err.code) ? "price" : err.retryable ? "retry" : "card";
    return pay(req, reply, quoteId, back, sentence(err.message), one(form.method), err.status, kind);
  });
}

/** A step that cannot go on: what happened, and where to go instead. */
function problemPage(ctx: PageCtx, title: string, text: string, more?: string): string {
  return `<div class="container tm-page-head tm-notheld"><p class="eyebrow">Booking</p><h1>${esc(title)}</h1>${notice({ tone: "warn", body: `<p>${esc(text)}</p>${more ? `<p><a class="link" href="${esc(more)}">What we arrange by phone</a></p>` : ""}` })}<p class="tm-step-actions">${button({ label: "Search flights", href: href(ctx.prefix, "/") })}</p></div>`;
}
