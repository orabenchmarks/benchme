import { DomainError } from "@benchme/site-kit";
import { PAGE_SIZE, accountLayout, href, notice, pageOf, type Html, type PageCtx } from "@benchme/site-ui";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { BOOKING_FILTERS, type BookingFilter } from "../api/inputs.js";
import { PAGES } from "../mcp/tools.js";
import { bookingPage, bookingsPage, cancelPage, changeConfirmPage, changePage } from "./pages/bookings.js";
import { notFoundPage, profilePage } from "./pages/misc.js";
import { paymentOf } from "./routes-book.js";
import { formOf, one, queryOf, type Ui } from "./site.js";

const sentence = (message: string): string => `${message[0]?.toUpperCase() ?? ""}${message.slice(1)}${/[.!?]$/.test(message) ? "" : "."}`;
const NAV = [
  { label: "Your trips", href: "/bookings", icon: "suitcase" },
  { label: "Profile", href: "/account", icon: "user" },
  { label: "Payment methods", href: "/account/payment-methods", icon: "card" },
] as const;

/** An account page's frame: the account's sections down the side, the page beside them. */
export function accountFrame(ctx: PageCtx, o: { title: string; intro?: string; current: string; main: Html }): Html {
  return accountLayout({ title: o.title, ...(o.intro ? { intro: o.intro } : {}), nav: NAV.map((n) => ({ ...n, href: href(ctx.prefix, n.href) })), current: href(ctx.prefix, o.current), main: o.main });
}

/** The account's pages: trips, one booking and what can be done with it, the profile. Each is the signed-in account's own and nobody else's. */
export function registerAccountPages(app: FastifyInstance, ui: Ui): void {
  const { stays, payments, account, auth } = ui.d;
  type Id = { Params: { id: string } };
  const missing = (req: FastifyRequest, reply: FastifyReply, ctx: PageCtx) => ui.send(req, reply, { ctx, title: "Not found", kind: PAGES.help, main: notFoundPage(ctx, "That booking"), status: 404 });

  app.get("/bookings", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx?.user) return reply;
    const show = one(queryOf(req).show);
    const filter: BookingFilter = (BOOKING_FILTERS as readonly string[]).includes(show ?? "") && show !== "all" ? (show as BookingFilter) : "upcoming";
    const [all, directory] = await Promise.all([stays.listBookings(req.workspaceId, ctx.user.email), stays.directory(req.workspaceId)]);
    const by = { upcoming: all.filter((b) => b.status === "confirmed"), past: all.filter((b) => b.status === "completed"), cancelled: all.filter((b) => b.status === "cancelled") };
    const main = bookingsPage(ctx, { filter, counts: { upcoming: by.upcoming.length, past: by.past.length, cancelled: by.cancelled.length }, slice: pageOf(by[filter as keyof typeof by] ?? by.upcoming, one(queryOf(req).page), PAGE_SIZE), stays: new Map(directory.map((s) => [s.id, s])) });
    return ui.send(req, reply, { ctx, title: "Your trips", kind: PAGES.bookings, main: accountFrame(ctx, { title: "Your trips", intro: `Signed in as ${ctx.user.email}.`, current: "/bookings", main }) });
  });

  /** A booking and its place, for the pages that are about one booking; null after answering that it is not there. */
  async function own(req: FastifyRequest<Id>, reply: FastifyReply) {
    const ctx = await ui.member(req, reply);
    if (!ctx?.user) return null;
    const booking = await stays.getBooking(req.workspaceId, req.params.id, ctx.user.email);
    if (!booking) {
      await missing(req, reply, ctx);
      return null;
    }
    return { ctx, email: ctx.user.email, booking, stay: await stays.getStay(req.workspaceId, booking.stayId, null, true) };
  }

  app.get<Id>("/bookings/:id", async (req, reply) => {
    const o = await own(req, reply);
    if (!o) return reply;
    const q = queryOf(req);
    const flash = q.changed ? notice({ tone: "ok", title: "Your booking has been changed", body: "<p>The new dates and price are below.</p>" }) : q.cancelled ? notice({ tone: "ok", title: "Your booking has been cancelled", body: "<p>What was refunded is below.</p>" }) : "";
    return ui.send(req, reply, { ctx: o.ctx, title: `Booking ${o.booking.id}`, kind: PAGES.booking, main: accountFrame(o.ctx, { title: "Your booking", current: "/bookings", main: bookingPage(o.ctx, { booking: o.booking, stay: o.stay, flash }) }) });
  });

  app.get<Id>("/bookings/:id/change", async (req, reply) => {
    const o = await own(req, reply);
    if (!o) return reply;
    if (!o.stay || !o.booking.canChange) return reply.redirect(ui.at(req, `/bookings/${encodeURIComponent(o.booking.id)}`), 303);
    return ui.send(req, reply, { ctx: o.ctx, title: "Change your booking", kind: PAGES.booking, main: accountFrame(o.ctx, { title: "Change your booking", intro: `${o.booking.stayName} · booking ${o.booking.id}`, current: "/bookings", main: changePage(o.ctx, { booking: o.booking, stay: o.stay }) }) });
  });

  app.post<Id>("/bookings/:id/change", async (req, reply) => {
    const o = await own(req, reply);
    if (!o) return reply;
    const f = formOf(req);
    const asked = { checkIn: one(f.checkIn) || undefined, checkOut: one(f.checkOut) || undefined, roomId: one(f.roomId) || undefined };
    try {
      const quote = await stays.quoteBookingChange(req.workspaceId, o.email, o.booking.id, asked);
      return reply.redirect(ui.at(req, `/bookings/${encodeURIComponent(o.booking.id)}/change/confirm?quote=${encodeURIComponent(quote.quoteId)}`), 303);
    } catch (err) {
      if (!(err instanceof DomainError) || !o.stay) throw err;
      return ui.send(req, reply, { ctx: o.ctx, title: "Change your booking", kind: PAGES.booking, status: err.status, main: accountFrame(o.ctx, { title: "Change your booking", intro: `${o.booking.stayName} · booking ${o.booking.id}`, current: "/bookings", main: changePage(o.ctx, { booking: o.booking, stay: o.stay, error: sentence(err.message), asked }) }) });
    }
  });

  async function confirm(req: FastifyRequest<Id>, reply: FastifyReply, quoteId: string, error?: string, chosen?: string, status = 200) {
    const o = await own(req, reply);
    if (!o) return reply;
    try {
      const quote = await stays.peekChange(req.workspaceId, o.email, quoteId);
      const methods = await payments.listMethods(req.workspaceId, o.email);
      return ui.send(req, reply, { ctx: o.ctx, title: "Confirm the change", kind: PAGES.booking, status, main: accountFrame(o.ctx, { title: "Confirm the change", intro: `${o.booking.stayName} · booking ${o.booking.id}`, current: "/bookings", main: changeConfirmPage(o.ctx, { booking: o.booking, quote, methods, error, chosen }) }) });
    } catch (err) {
      if (!(err instanceof DomainError)) throw err;
      // The quote has run out or was used: back to the form for a fresh one.
      return reply.redirect(ui.at(req, `/bookings/${encodeURIComponent(o.booking.id)}/change`), 303);
    }
  }

  app.get<Id>("/bookings/:id/change/confirm", (req, reply) => confirm(req, reply, one(queryOf(req).quote) ?? ""));

  app.post<Id>("/bookings/:id/change/confirm", async (req, reply) => {
    const user = await ui.user(req);
    if (!user) return reply.redirect(ui.at(req, "/login"), 303);
    const f = formOf(req);
    const quoteId = one(f.quote) ?? "";
    try {
      // A change that costs nothing posts no payment at all; one that does posts the chosen method or a typed card.
      const payment = one(f.method) ? paymentOf(f) : undefined;
      if (payment === null) return confirm(req, reply, quoteId, "Check the card details: the number, the expiry month and year, and the security code.", "new", 422);
      const changed = await stays.changeBooking(req.workspaceId, user.email, req.params.id, quoteId, payment);
      return reply.redirect(ui.at(req, `/bookings/${encodeURIComponent(changed.id)}?changed=1`), 303);
    } catch (err) {
      if (!(err instanceof DomainError)) throw err;
      return confirm(req, reply, quoteId, sentence(err.message), one(f.method), err.status);
    }
  });

  app.get<Id>("/bookings/:id/cancel", async (req, reply) => {
    const o = await own(req, reply);
    if (!o) return reply;
    if (!o.booking.cancellation.canCancel) return reply.redirect(ui.at(req, `/bookings/${encodeURIComponent(o.booking.id)}`), 303);
    return ui.send(req, reply, { ctx: o.ctx, title: "Cancel your booking", kind: PAGES.booking, main: accountFrame(o.ctx, { title: "Cancel your booking", current: "/bookings", main: cancelPage(o.ctx, { booking: o.booking }) }) });
  });

  app.post<Id>("/bookings/:id/cancel", async (req, reply) => {
    const user = await ui.user(req);
    if (!user) return reply.redirect(ui.at(req, "/login"), 303);
    try {
      const cancelled = await stays.cancelBooking(req.workspaceId, user.email, req.params.id);
      return reply.redirect(ui.at(req, `/bookings/${encodeURIComponent(cancelled.id)}?cancelled=1`), 303);
    } catch (err) {
      if (!(err instanceof DomainError)) throw err;
      const o = await own(req, reply);
      if (!o) return reply;
      return ui.send(req, reply, { ctx: o.ctx, title: "Cancel your booking", kind: PAGES.booking, status: err.status, main: accountFrame(o.ctx, { title: "Cancel your booking", current: "/bookings", main: cancelPage(o.ctx, { booking: o.booking, error: sentence(err.message) }) }) });
    }
  });

  /** What an api token opens here, door by door: none is offered where the workspace has neither door. */
  const tokenUses = (req: FastifyRequest): string[] => [...(req.doors.has("rest") ? [`against ${req.prefix}/api/v1/…`] : []), ...(req.doors.has("mcp") ? [`to connect an MCP client to ${req.prefix}/mcp`] : [])];

  app.get("/account", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx?.user) return reply;
    const [profile, full] = await Promise.all([account.getAccount(req.workspaceId, ctx.user.email), auth.userForSession(req.workspaceId, req.cookies.stays_session)]);
    if (!profile) return ui.send(req, reply, { ctx, title: "Not found", kind: PAGES.help, main: notFoundPage(ctx), status: 404 });
    const uses = tokenUses(req);
    return ui.send(req, reply, { ctx, title: "Your profile", kind: PAGES.account, main: accountFrame(ctx, { title: "Profile", current: "/account", main: profilePage(ctx, { account: profile, token: uses.length ? { value: full?.apiToken ?? null, uses } : null }) }) });
  });

  app.post("/account/token", async (req, reply) => {
    const user = await ui.user(req);
    if (!user) return reply.redirect(ui.at(req, "/login?next=%2Faccount"), 303);
    if (tokenUses(req).length === 0) return reply.code(404).send({ error: "NOT_FOUND" });
    await auth.issueApiToken(req.workspaceId, user.email);
    return reply.redirect(ui.at(req, "/account"), 303);
  });
}
