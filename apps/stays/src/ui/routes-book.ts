import type { StaysRequest } from "@benchme/scenarios";
import { DomainError, cardShape, type ChargeWith } from "@benchme/site-kit";
import { button, notice, query } from "@benchme/site-ui";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { requestShape, toRequest } from "../api/inputs.js";
import { PAGES } from "../mcp/tools.js";
import { confirmationPage, paymentPage, reviewPage } from "./pages/checkout.js";
import { notFoundPage } from "./pages/misc.js";
import { lookingQuery } from "./parts.js";
import { formOf, one, queryOf, type Ui } from "./site.js";

const requestSchema = z.object(requestShape());
const cardSchema = z.object(cardShape());
const sentence = (message: string): string => `${message[0]?.toUpperCase() ?? ""}${message.slice(1)}${/[.!?]$/.test(message) ? "" : "."}`;

/** What a payment form chose: a saved method by its id, or the card typed under "another card". Null when the card's fields do not read as a card. */
export function paymentOf(form: Record<string, string | string[] | undefined>): ChargeWith | null {
  const method = one(form.method);
  if (method && method !== "new") return { id: method };
  const card = cardSchema.safeParse({ number: one(form.number), expMonth: one(form.expMonth), expYear: one(form.expYear), cvc: one(form.cvc) });
  return card.success ? { card: card.data } : null;
}

/**
 * What a payment form lacks when "another card" was chosen and its fields do not read as a card, in plain words. The
 * fields are sent whichever card was chosen and are read only for "another card": a saved card is never refused for
 * them.
 */
export function cardProblem(form: Record<string, string | string[] | undefined>): string {
  const typed = ["number", "expMonth", "expYear", "cvc"].some((k) => (one(form[k]) ?? "").trim() !== "");
  return typed ? "Check the card details: the number, the expiry month and year, and the security code." : "Type the card's number, its expiry month and year and its security code, or choose one of your saved cards.";
}

/** The booking flow's pages: review your stay → payment → confirmation. Every step is a form post; scripts only refresh the price as extras are ticked. */
export function registerBookingFlow(app: FastifyInstance, ui: Ui): void {
  const { stays, payments } = ui.d;
  const stayUrl = (req: FastifyRequest, r: Pick<StaysRequest, "stayId" | "checkIn" | "checkOut" | "adults" | "children" | "pets">) => ui.at(req, `/stays/${encodeURIComponent(r.stayId)}${query(lookingQuery(r))}`);

  /** The review page for a request, priced as it stands; `error` says why the last thing asked was not done. */
  async function review(req: FastifyRequest, reply: FastifyReply, request: StaysRequest, guestName: string | undefined, error?: string, status = 200) {
    const ctx = await ui.ctx(req);
    const email = ctx.user?.email ?? "";
    const stay = await stays.getStay(req.workspaceId, request.stayId, request, email !== "");
    if (!stay) return ui.send(req, reply, { ctx, title: "Not found", kind: PAGES.help, main: notFoundPage(ctx, "That place"), status: 404 });
    let shown = request;
    let why = error;
    let price;
    try {
      price = await stays.preview(req.workspaceId, shown, email);
    } catch (err) {
      if (!(err instanceof DomainError)) throw err;
      // An extra or a code that does not apply is said, and the stay is priced without it; anything else means the stay itself cannot be had.
      if (!/^(EXTRA_|PROMO_)/.test(err.code)) return reply.redirect(stayUrl(req, request), 303);
      why = why ?? sentence(err.message);
      shown = err.code.startsWith("PROMO_") ? { ...request, promoCode: null } : { ...request, extras: [] };
      try {
        price = await stays.preview(req.workspaceId, shown, email);
      } catch (again) {
        if (!(again instanceof DomainError)) throw again;
        shown = { ...request, extras: [], promoCode: null };
        price = await stays.preview(req.workspaceId, shown, email);
      }
    }
    return ui.send(req, reply, { ctx, title: "Review your stay", kind: PAGES.review, chrome: "flow", back: { label: "Back to the stay", href: `/stays/${encodeURIComponent(request.stayId)}${query(lookingQuery(request))}` }, status: why && status === 200 ? 422 : status, main: reviewPage(ctx, { stay, request: shown, guestName: guestName ?? ctx.user?.name ?? "", price, error: why }) });
  }

  app.get("/book", async (req, reply) => {
    const parsed = requestSchema.safeParse(req.query);
    if (!parsed.success) {
      const stayId = one(queryOf(req).stayId);
      return reply.redirect(ui.at(req, stayId ? `/stays/${encodeURIComponent(stayId)}` : "/search"), 303);
    }
    return review(req, reply, toRequest(parsed.data), parsed.data.guestName);
  });

  app.post("/book", async (req, reply) => {
    const parsed = requestSchema.safeParse(req.body);
    if (!parsed.success) return reply.redirect(ui.at(req, "/search"), 303);
    const request = toRequest(parsed.data);
    const user = await ui.user(req);
    if (!user) return reply.redirect(ui.at(req, `/login?next=${encodeURIComponent(`/book${query({ stayId: request.stayId, roomId: request.roomId, ratePlan: request.ratePlan, ...lookingQuery(request), extras: [...request.extras], promoCode: request.promoCode ?? undefined })}`)}`), 303);
    try {
      const quote = await stays.quoteStay(req.workspaceId, user.email, request, { guestName: parsed.data.guestName });
      return reply.redirect(ui.at(req, `/book/pay?quote=${encodeURIComponent(quote.quoteId)}`), 303);
    } catch (err) {
      if (!(err instanceof DomainError)) throw err;
      return review(req, reply, request, parsed.data.guestName, sentence(err.message), err.status);
    }
  });

  /** A price that is no longer held (used, run out, or never this account's): said plainly, with the way back. */
  async function notHeld(req: FastifyRequest, reply: FastifyReply, err: DomainError) {
    const ctx = await ui.ctx(req);
    const main = `<div class="container ls-page-head"><h1>That price is no longer held</h1>${notice({ tone: "warn", body: `<p>${sentence(err.message)}</p>` })}<p>${button({ label: "Find a stay", href: ui.at(req, "/search") })}</p></div>`;
    return ui.send(req, reply, { ctx, title: "Price no longer held", kind: PAGES.payment, chrome: "flow", main, status: err.status });
  }

  async function pay(req: FastifyRequest, reply: FastifyReply, quoteId: string, error?: string, chosen?: string, status = 200) {
    const ctx = await ui.member(req, reply);
    if (!ctx?.user) return reply;
    let quote;
    try {
      quote = await stays.peekQuote(req.workspaceId, ctx.user.email, quoteId);
    } catch (err) {
      if (!(err instanceof DomainError)) throw err;
      return notHeld(req, reply, err);
    }
    const [stay, methods] = await Promise.all([stays.getStay(req.workspaceId, quote.stayId, quote, true), payments.listMethods(req.workspaceId, ctx.user.email)]);
    if (!stay) return notHeld(req, reply, new DomainError("NOT_FOUND", "that place is no longer listed", 404));
    return ui.send(req, reply, { ctx, title: "Payment", kind: PAGES.payment, chrome: "flow", back: { label: "Back to your stay", href: `/stays/${encodeURIComponent(quote.stayId)}` }, status, main: paymentPage(ctx, { quote, stay, methods, error, chosen }) });
  }

  app.get("/book/pay", (req, reply) => pay(req, reply, one(queryOf(req).quote) ?? ""));

  app.post("/book/pay", async (req, reply) => {
    const form = formOf(req);
    const quoteId = one(form.quote) ?? "";
    const user = await ui.user(req);
    if (!user) return reply.redirect(ui.at(req, `/login?next=${encodeURIComponent(`/book/pay?quote=${quoteId}`)}`), 303);
    const payment = paymentOf(form);
    if (!payment) return pay(req, reply, quoteId, cardProblem(form), "new", 422);
    try {
      const booking = await stays.bookStay(req.workspaceId, user.email, quoteId, payment);
      return reply.redirect(ui.at(req, `/bookings/${encodeURIComponent(booking.id)}/confirmed`), 303);
    } catch (err) {
      if (!(err instanceof DomainError)) throw err;
      if (err.code.startsWith("QUOTE_")) return notHeld(req, reply, err);
      return pay(req, reply, quoteId, sentence(err.message), one(form.method), err.status);
    }
  });

  app.get<{ Params: { id: string } }>("/bookings/:id/confirmed", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx?.user) return reply;
    const booking = await stays.getBooking(req.workspaceId, req.params.id, ctx.user.email);
    const stay = booking && (await stays.getStay(req.workspaceId, booking.stayId, null, true));
    if (!booking || !stay) return ui.send(req, reply, { ctx, title: "Not found", kind: PAGES.help, main: notFoundPage(ctx, "That booking"), status: 404 });
    return ui.send(req, reply, { ctx, title: `Booking ${booking.id} confirmed`, kind: PAGES.confirmation, chrome: "flow", main: confirmationPage(ctx, { booking, stay }) });
  });
}
