import { TICKETS_TICKET_TYPES, type TicketsTicketType } from "@benchme/scenarios";
import { DomainError, cardShape, type ChargeWith } from "@benchme/site-kit";
import { button, esc, notice, query, type PageCtx } from "@benchme/site-ui";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { HoldInput, HoldView, OrderView } from "../services/box-office.js";
import { confirmationPage, notHeldPage, paymentPage, reviewPage } from "./pages/checkout.js";
import { notFoundPage } from "./pages/misc.js";
import { emptyChoice, flowSteps, seatsPage, type SeatChoice, type SeatsData } from "./pages/seats.js";
import { eventHref, seatsHref } from "./parts.js";
import { refusalWords } from "./refusal-words.js";
import { attempt, formOf, many, one, queryOf, sentence, type Ui, type Values } from "./site.js";

const cardSchema = z.object(cardShape());
const count = (v: string | string[] | undefined, most = 20): number => Math.max(0, Math.min(most, Math.floor(Number(one(v) ?? 0)) || 0));

/** What a payment form chose: a saved method by its id, or the card typed under "another card". Null when the card's fields do not read as a card. */
export function paymentOf(form: Values): ChargeWith | null {
  const method = one(form.method);
  if (method && method !== "new") return { id: method };
  const card = cardSchema.safeParse({ number: one(form.number), expMonth: one(form.expMonth), expYear: one(form.expYear), cvc: one(form.cvc) });
  return card.success ? { card: card.data } : null;
}

/** A seats form (or the address it came back on) as what was chosen. Anything that does not read is left out. */
export function choiceOf(v: Values): SeatChoice {
  const counts: SeatChoice["counts"] = {};
  for (const t of TICKETS_TICKET_TYPES) {
    const n = count(v[t]);
    if (n > 0) counts[t] = n;
  }
  const extras: Record<string, number> = {};
  for (const [key, value] of Object.entries(v)) {
    if (!key.startsWith("extra_")) continue;
    const n = count(value);
    if (n > 0) extras[key.slice(6)] = n;
  }
  const how = one(v.how);
  return {
    how: how === "pick" || how === "best" ? how : "auto",
    seats: [...new Set(many(v.seat).flatMap((s) => s.split(",")).map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z]{1,3}\d{1,3}$/.test(s)))],
    counts,
    tier: (one(v.tier) ?? "").trim(),
    wheelchair: count(v.wheelchair),
    fare: one(v.fare) === "flex" ? "flex" : "standard",
    extras,
  };
}

/** A choice as an address carries it, to come back to after signing in or to change what a hold has. */
export function choiceQuery(c: SeatChoice, exchange?: string): Record<string, string | string[] | undefined> {
  return {
    ...Object.fromEntries(Object.entries(c.counts).map(([t, n]) => [t, String(n)])),
    seat: c.seats.length ? c.seats : undefined,
    tier: c.tier || undefined,
    wheelchair: c.wheelchair ? String(c.wheelchair) : undefined,
    fare: c.fare === "flex" ? "flex" : undefined,
    ...Object.fromEntries(Object.entries(c.extras).map(([code, n]) => [`extra_${code}`, String(n)])),
    exchange,
  };
}

/** What a hold had, as a choice on the seats page: to change it, the buyer starts from it. */
function choiceFromHold(h: HoldView): SeatChoice {
  const counts: SeatChoice["counts"] = {};
  for (const t of h.tickets) counts[t.type] = (counts[t.type] ?? 0) + 1;
  return { how: "auto", seats: h.seats, counts, tier: "", wheelchair: 0, fare: h.fare, extras: Object.fromEntries(h.extras.map((e) => [e.code, e.quantity])) };
}

/** The ticket types of a party, one a place, in the order the site lists them: adults first. */
const typesOf = (counts: SeatChoice["counts"]): TicketsTicketType[] => TICKETS_TICKET_TYPES.flatMap((t) => Array.from({ length: counts[t] ?? 0 }, () => t));

/** The hold a choice asks for, or what is missing from it, said to the person. */
export function holdInputOf(showingId: string, c: SeatChoice, exchange: string | undefined): HoldInput | { title: string; text: string } {
  const types = typesOf(c.counts);
  const how = c.how === "auto" ? (c.seats.length ? "pick" : "best") : c.how;
  const more: Partial<HoldInput> = {
    ...(c.wheelchair ? { wheelchairUsers: c.wheelchair } : {}),
    ...(exchange ? { exchangeOrderId: exchange } : { fare: c.fare, ...(Object.keys(c.extras).length ? { extras: Object.entries(c.extras).map(([code, quantity]) => ({ code, quantity })) } : {}) }),
  };
  if (how === "pick") {
    if (c.seats.length === 0) return { title: "Choose your seats", text: "Pick your seats on the map, or ask for the best available." };
    // Seats picked with no tickets chosen are adult tickets, one a seat: the next page shows them, and they can be changed there.
    const each = types.length ? types : c.seats.map((): TicketsTicketType => "adult");
    if (each.length !== c.seats.length) return { title: "Seats and tickets don't match", text: `You chose ${c.seats.length} ${c.seats.length === 1 ? "seat" : "seats"} for ${each.length} ${each.length === 1 ? "ticket" : "tickets"}. Choose one seat for each ticket (a family bundle is four seats).` };
    return { showingId, seats: c.seats.map((seat, i) => ({ seat, ticketType: each[i] as TicketsTicketType })), ...more };
  }
  if (types.length === 0) return { title: "Choose your tickets", text: "Say how many tickets of each type you want, then we find the best places together." };
  return { showingId, bestAvailable: { ...(c.tier ? { tier: c.tier } : {}), ...c.counts }, ...more };
}

/** The flow's pages: the seats, the review of a hold, the payment, the confirmation. Every step is a form post; scripts only draw and total. */
export function registerFlow(app: FastifyInstance, ui: Ui): void {
  const { catalog, boxOffice } = ui.d;
  type Id = { Params: { id: string } };

  async function seats(req: FastifyRequest<Id>, reply: FastifyReply, choice: SeatChoice, error?: { title: string; text: string }, status = 200) {
    const ctx = await ui.ctx(req);
    const ws = req.workspaceId;
    const exchangeId = one(queryOf(req).exchange) || one(formOf(req).exchange) || undefined;
    const read = await attempt(() => catalog.getSeatMap(ws, req.params.id));
    if (!read.ok) {
      const main = `<div class="container tk-gone">${flowSteps(0)}${notice({ tone: "warn", title: refusalWords(read.error).title, body: `<p>${esc(sentence(read.error.message))} The seat map could not be read just now.</p>` })}<p class="tk-gone__actions">${button({ label: "Try again", href: seatsHref(ctx, req.params.id, { exchange: exchangeId }), icon: "refresh" })}</p></div>`;
      return ui.send(req, reply, { ctx, title: "Seats", kind: "seats", chrome: "flow", main, status: read.error.status });
    }
    const map = read.value;
    if (!map) return ui.send(req, reply, { ctx, title: "Not found", kind: "help", main: notFoundPage(ctx, "That showtime"), status: 404 });
    const [event] = await catalog.eventsByIds(ws, [map.showing.eventId]);
    const member = ctx.user ? (await boxOffice.getMembership(ws, ctx.user.email)).member : false;
    const order = exchangeId && ctx.user ? await boxOffice.getOrder(ws, ctx.user.email, exchangeId) : null;
    const counts: SeatChoice["counts"] = {};
    for (const t of order?.tickets ?? []) counts[t.type] = (counts[t.type] ?? 0) + 1;
    const back = { label: `Back to ${map.showing.title}`, href: `/events/${encodeURIComponent(map.showing.eventId)}` };
    if (map.showing.status === "cancelled" || map.showing.status === "started") {
      const main = `<div class="container tk-gone">${flowSteps(0)}${notice({ tone: "warn", title: map.showing.status === "cancelled" ? "This showing has been cancelled" : "This showing has started", body: `<p>${map.showing.status === "cancelled" ? (map.showing.change?.reason ?? "It will not go ahead.") : "Tickets are no longer sold for it."}</p>` })}<p class="tk-gone__actions">${button({ label: "Other showtimes", href: eventHref(ctx, map.showing.eventId) })}</p></div>`;
      return ui.send(req, reply, { ctx, title: "Seats", kind: "seats", chrome: "flow", back, main, status: 409 });
    }
    const data: SeatsData = {
      map,
      event: event ?? { id: map.showing.eventId, kind: map.showing.kind, genre: "", title: map.showing.title },
      member,
      signedIn: ctx.user !== null,
      choice: order && Object.keys(choice.counts).length === 0 ? { ...choice, counts } : choice,
      exchange: order ? { orderId: order.id, tickets: order.tickets.length, fare: order.fare, counts } : undefined,
      error: error ?? (map.showing.status === "sold-out" ? { title: "Sold out", text: "Every place at this showing has been sold. Try another showtime." } : undefined),
    };
    return ui.send(req, reply, { ctx, title: `Seats: ${map.showing.title}`, kind: "seats", chrome: "flow", back, main: seatsPage(ctx, data), status });
  }

  app.get<Id>("/showtimes/:id/seats", (req, reply) => seats(req, reply, choiceOf(queryOf(req))));

  app.post<Id>("/showtimes/:id/seats", async (req, reply) => {
    const form = formOf(req);
    const choice = choiceOf(form);
    const exchange = one(form.exchange) || undefined;
    const user = await ui.user(req);
    if (!user) return reply.redirect(ui.signIn(req, `/showtimes/${encodeURIComponent(req.params.id)}/seats${query(choiceQuery(choice, exchange))}`), 303);
    const input = holdInputOf(req.params.id, choice, exchange);
    if (!("showingId" in input)) return seats(req, reply, choice, input, 422);
    const held = await attempt(() => boxOffice.holdSeats(req.workspaceId, user.email, input));
    if (held.ok) return reply.redirect(ui.at(req, `/holds/${encodeURIComponent(held.value.id)}`), 303);
    // Seats someone else took are not shown chosen again; everything else the buyer chose is kept.
    const kept = held.error.code === "SEAT_TAKEN" ? { ...choice, seats: [] } : choice;
    return seats(req, reply, kept, refusalWords(held.error), held.error.status);
  });

  /** The account's own hold for a page about it; null after answering that it is not there or not good any more. */
  async function heldFor(req: FastifyRequest<Id>, reply: FastifyReply, kind: "review" | "payment"): Promise<{ ctx: PageCtx & { user: { email: string; name: string } }; hold: HoldView } | null> {
    const ctx = await ui.member(req, reply);
    if (!ctx) return null;
    const hold = await boxOffice.getHold(req.workspaceId, ctx.user.email, req.params.id);
    if (!hold) {
      await ui.send(req, reply, { ctx, title: "Not found", kind: "help", main: notFoundPage(ctx, "That hold"), status: 404 });
      return null;
    }
    if (hold.status !== "active") {
      const why = { expired: "Seats are held for 8 minutes while you pay, and these ran out. They may still be free: choose them again.", used: "These seats have been bought: they are under My tickets.", released: "You chose other seats at this showing since, and those replaced these." }[hold.status as "expired" | "used" | "released"];
      await ui.send(req, reply, { ctx, title: "Seats no longer held", kind, chrome: "flow", main: notHeldPage(ctx, { message: why, seatsHref: hold.status === "used" ? undefined : seatsHref(ctx, hold.showingId, { exchange: hold.exchange?.orderId }) }), status: 409 });
      return null;
    }
    return { ctx, hold };
  }

  const around = async (ws: string, hold: HoldView) => {
    const [[event], [prices]] = await Promise.all([catalog.eventsByIds(ws, [hold.eventId]), catalog.priceLists(ws, [hold.showingId])]);
    return { event, prices };
  };
  const changeHref = (ctx: PageCtx, h: HoldView) => seatsHref(ctx, h.showingId, choiceQuery(choiceFromHold(h), h.exchange?.orderId));

  app.get<Id>("/holds/:id", async (req, reply) => {
    const found = await heldFor(req, reply, "review");
    if (!found) return reply;
    const { ctx, hold } = found;
    const { event, prices } = await around(req.workspaceId, hold);
    const main = reviewPage(ctx, { hold, event, prices }, { changeHref: changeHref(ctx, hold) });
    return ui.send(req, reply, { ctx, title: hold.exchange ? "Review your exchange" : "Review your tickets", kind: "review", chrome: "flow", back: { label: `Back to ${hold.title}`, href: `/events/${encodeURIComponent(hold.eventId)}` }, main });
  });

  async function pay(req: FastifyRequest<Id>, reply: FastifyReply, error?: string, chosen?: string, status = 200) {
    const found = await heldFor(req, reply, "payment");
    if (!found) return reply;
    const { ctx, hold } = found;
    const [{ event, prices }, methods] = await Promise.all([around(req.workspaceId, hold), ui.d.payments.listMethods(req.workspaceId, ctx.user.email)]);
    const main = paymentPage(ctx, { hold, event, prices, methods, error, chosen, reviewHref: ui.at(req, `/holds/${encodeURIComponent(hold.id)}`), seatsHref: changeHref(ctx, hold) });
    return ui.send(req, reply, { ctx, title: hold.exchange ? "Confirm your exchange" : "Payment", kind: "payment", chrome: "flow", back: { label: "Back to the review", href: `/holds/${encodeURIComponent(hold.id)}` }, main, status });
  }

  app.get<Id>("/holds/:id/pay", (req, reply) => pay(req, reply));

  app.post<Id>("/holds/:id/pay", async (req, reply) => {
    const user = await ui.user(req);
    if (!user) return reply.redirect(ui.signIn(req, `/holds/${encodeURIComponent(req.params.id)}/pay`), 303);
    const form = formOf(req);
    const ws = req.workspaceId;
    const hold = await boxOffice.getHold(ws, user.email, req.params.id);
    if (!hold) return pay(req, reply);
    const due = hold.exchange ? hold.due : hold.total;
    const payment = due > 0 ? paymentOf(form) : null;
    if (due > 0 && !payment) return pay(req, reply, "Check the card details: the number, the expiry month and year, and the security code.", "new", 422);
    const swap = hold.exchange;
    const done = swap ? await attempt(() => boxOffice.exchangeTickets(ws, user.email, swap.orderId, hold.id, payment)) : await attempt(() => boxOffice.buyTickets(ws, user.email, hold.id, payment as ChargeWith));
    if (done.ok) return reply.redirect(ui.at(req, `/orders/${encodeURIComponent(done.value.id)}/confirmed${swap ? "?exchanged=1" : ""}`), 303);
    const err: DomainError = done.error;
    // What can no longer be had as it was held is said once, with the way back to the seats; anything else is the payment's to fix.
    if (/^(HOLD_|SEATS_TAKEN|PRICE_CHANGED|SHOWING_|SOLD_OUT|EXCHANGE_|ORDER_)/.test(err.code)) {
      const ctx = await ui.ctx(req);
      return ui.send(req, reply, { ctx, title: "Seats no longer held", kind: "payment", chrome: "flow", main: notHeldPage(ctx, { message: `${sentence(err.message)} Nothing was charged.`, seatsHref: seatsHref(ctx, hold.showingId, { exchange: swap?.orderId }) }), status: err.status });
    }
    return pay(req, reply, sentence(err.message), one(form.method), err.status);
  });

  app.get<Id>("/orders/:id/confirmed", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    const order: OrderView | null = await boxOffice.getOrder(req.workspaceId, ctx.user.email, req.params.id);
    if (!order) return ui.send(req, reply, { ctx, title: "Not found", kind: "help", main: notFoundPage(ctx, "That order"), status: 404 });
    const [event] = await catalog.eventsByIds(req.workspaceId, [order.event.id]);
    return ui.send(req, reply, { ctx, title: `Order ${order.id} confirmed`, kind: "order", chrome: "flow", back: { label: "My tickets", href: "/account/orders" }, main: confirmationPage(ctx, { order, event, exchanged: one(queryOf(req).exchanged) === "1" }) });
  });
}

export { emptyChoice };
