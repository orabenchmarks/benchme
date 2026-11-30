import { TablesTypes as T } from "@benchme/scenarios";
import { DomainError, cardShape, type ChargeWith } from "@benchme/site-kit";
import { button, esc, notice } from "@benchme/site-ui";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { HoldView } from "../db/tables-repo.js";
import { paymentPage, reviewPage } from "./pages/flow.js";
import { notFoundPage } from "./pages/misc.js";
import { confirmationPage } from "./pages/reservation.js";
import { OTHER_KINDS, formOf, one, queryOf, type Ui } from "./site.js";
import { sentence } from "./words.js";

const cardSchema = z.object(cardShape());
const BAD_CARD = "Check the card details: the number, the expiry month and year, and the security code.";

/** What a payment form chose: a saved method by its id, or the card typed under "a new card". Null when the card's fields do not read as one. */
export function paymentOf(form: Record<string, string | string[] | undefined>): ChargeWith | null {
  const method = one(form.method);
  if (method && method !== "new") return { id: method };
  const card = cardSchema.safeParse({ number: one(form.number), expMonth: one(form.expMonth), expYear: one(form.expYear), cvc: one(form.cvc) });
  return card.success ? { card: card.data } : null;
}

/** The occasion and the note a form carries, as the rules take them. */
export function detailsOf(v: Record<string, string | string[] | undefined>): { occasion?: T.Occasion | null; note?: string } {
  const occasion = one(v.occasion);
  const note = (one(v.note) ?? "").trim().slice(0, 300);
  return { occasion: (T.OCCASIONS as readonly string[]).includes(occasion ?? "") ? (occasion as T.Occasion) : null, ...(note ? { note } : {}) };
}

/** The booking flow: the held table (review) → payment, when the table takes money → the confirmation. Every step is a link or a form post. */
export function registerBookingFlow(app: FastifyInstance, ui: Ui): void {
  const { tables, payments } = ui.d;
  type Held = { Params: { id: string } };

  /** A hold that is no longer good (booked, lapsed, let go for another): said plainly, with the way back. */
  async function notHeld(req: FastifyRequest, reply: FastifyReply, err: DomainError) {
    const ctx = await ui.ctx(req);
    const used = err.code === "HOLD_USED";
    const main = `<div class="container tt-page-head tt-page-head--narrow"><p class="eyebrow">Your table</p><h1>${used ? "That table is already booked" : "That table is no longer held"}</h1>${notice({ tone: used ? "info" : "warn", body: `<p>${esc(sentence(err.message))}</p>` })}<p class="tt-flow-actions">${used ? button({ label: "Your reservations", href: ui.at(req, "/reservations") }) : button({ label: "Find a table", href: ui.at(req, "/restaurants") })}</p></div>`;
    return ui.send(req, reply, { ctx, title: used ? "Already booked" : "No longer held", kind: "review", chrome: "flow", main, status: err.status });
  }

  /** The signed-in account's hold, and its restaurant; null after answering (sign-in, gone, someone else's, a change's). */
  async function heldFor(req: FastifyRequest<Held>, reply: FastifyReply) {
    const ctx = await ui.member(req, reply);
    if (!ctx) return null;
    let hold: HoldView | null;
    try {
      hold = await tables.getHold(req.workspaceId, ctx.user.email, req.params.id);
    } catch (err) {
      if (!(err instanceof DomainError)) throw err;
      await notHeld(req, reply, err);
      return null;
    }
    const dir = hold ? await ui.directory(req) : null;
    const row = hold && dir ? dir.byId.get(hold.restaurantId) : undefined;
    if (!hold || !row || !dir) {
      await ui.send(req, reply, { ctx, title: "Not found", kind: OTHER_KINDS.help, main: notFoundPage(ctx, "That hold"), status: 404 });
      return null;
    }
    if (hold.reservationId) {
      reply.redirect(ui.at(req, `/reservations/${encodeURIComponent(hold.reservationId)}/change/review?hold=${encodeURIComponent(hold.holdId)}`), 303);
      return null;
    }
    return { ctx, hold, row, photo: dir.photos.lead(row.id) };
  }

  async function review(req: FastifyRequest<Held>, reply: FastifyReply, extra: { error?: string; status?: number; values?: Record<string, string | string[] | undefined> } = {}) {
    const held = await heldFor(req, reply);
    if (!held) return reply;
    const v = extra.values ?? queryOf(req);
    return ui.send(req, reply, { ctx: held.ctx, title: `Your table at ${held.hold.restaurantName}`, kind: "review", chrome: "flow", back: { label: "Back to the restaurant", href: `/restaurants/${encodeURIComponent(held.hold.restaurantId)}` }, status: extra.status ?? 200, main: reviewPage(held.ctx, { ...held, occasion: one(v.occasion), note: one(v.note), error: extra.error }) });
  }

  async function pay(req: FastifyRequest<Held>, reply: FastifyReply, extra: { error?: string; status?: number; values?: Record<string, string | string[] | undefined> } = {}) {
    const held = await heldFor(req, reply);
    if (!held) return reply;
    // A table that takes nothing has no payment step.
    if (held.hold.dueNow <= 0) return reply.redirect(ui.at(req, `/hold/${encodeURIComponent(held.hold.holdId)}`), 303);
    const v = extra.values ?? queryOf(req);
    const methods = await payments.listMethods(req.workspaceId, held.ctx.user.email);
    return ui.send(req, reply, { ctx: held.ctx, title: "Payment", kind: "payment", chrome: "flow", back: { label: "Back to your table", href: `/hold/${encodeURIComponent(held.hold.holdId)}` }, status: extra.status ?? 200, main: paymentPage(held.ctx, { ...held, methods, occasion: one(v.occasion), note: one(v.note), chosen: one(v.method), error: extra.error }) });
  }

  app.get<Held>("/hold/:id", (req, reply) => review(req, reply));
  app.get<Held>("/hold/:id/pay", (req, reply) => pay(req, reply));

  app.post<Held>("/hold/:id/book", async (req, reply) => {
    const f = formOf(req);
    const user = await ui.user(req);
    if (!user) return ui.signIn(req, reply, `/hold/${encodeURIComponent(req.params.id)}`);
    // The pay step posts a method (or a card); the review step of a table that takes nothing posts none.
    const paying = one(f.method) !== undefined;
    const payment = paying ? paymentOf(f) : null;
    if (paying && !payment) return pay(req, reply, { error: BAD_CARD, status: 422, values: { ...f, method: "new" } });
    try {
      const booked = await tables.bookTable(req.workspaceId, user.email, req.params.id, detailsOf(f), payment);
      return reply.redirect(ui.at(req, `/reservations/${encodeURIComponent(booked.id)}/confirmed`), 303);
    } catch (err) {
      if (!(err instanceof DomainError)) throw err;
      if (["HOLD_NOT_FOUND", "HOLD_EXPIRED", "HOLD_USED", "HOLD_REPLACED"].includes(err.code)) return notHeld(req, reply, err);
      const message = err.code === "PAYMENT_REQUIRED" ? "Choose a card to pay with: this table takes a payment when it is booked." : sentence(err.message);
      return paying || err.code === "PAYMENT_REQUIRED" ? pay(req, reply, { error: message, status: err.status, values: f }) : review(req, reply, { error: message, status: err.status, values: f });
    }
  });

  app.get<Held>("/reservations/:id/confirmed", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    const r = await tables.getReservation(req.workspaceId, ctx.user.email, req.params.id);
    const dir = r ? await ui.directory(req) : null;
    const row = r && dir ? dir.byId.get(r.restaurantId) : undefined;
    if (!r || !row || !dir) return ui.send(req, reply, { ctx, title: "Not found", kind: OTHER_KINDS.help, main: notFoundPage(ctx, "That reservation"), status: 404 });
    const charges = r.chargeIds.length ? await payments.listCharges(req.workspaceId, ctx.user.email) : [];
    const paidWith = charges.find((c) => c.id === r.chargeIds[0])?.method.label ?? null;
    return ui.send(req, reply, { ctx, title: `Reservation ${r.id} confirmed`, kind: "reservation", chrome: "flow", main: confirmationPage(ctx, { r, row, photo: dir.photos.lead(row.id), paidWith }) });
  });
}
