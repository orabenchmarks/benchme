import { TablesTypes as T, type tablesRules as rules } from "@benchme/scenarios";
import { DomainError } from "@benchme/site-kit";
import { PAGE_SIZE, pageOf, type PageCtx } from "@benchme/site-ui";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { HoldView } from "../db/tables-repo.js";
import { accountFrame, okNotice, reservationsPage, waitlistPage, type ReservationsTab } from "./pages/account.js";
import { changePage, changeReviewPage, type ChangeAsk } from "./pages/change.js";
import { notFoundPage, profilePage } from "./pages/misc.js";
import { cancelPage, reservationPage } from "./pages/reservation.js";
import { partyOf } from "./routes-browse.js";
import { detailsOf, paymentOf } from "./routes-book.js";
import { PhotoPicker } from "./photos.js";
import { OTHER_KINDS, SESSION_COOKIE, formOf, one, queryOf, type Ui } from "./site.js";
import { day, sentence } from "./words.js";

type Id = { Params: { id: string } };
type Values = Record<string, string | string[] | undefined>;

/** The account's pages: reservations, one reservation and what can be done with it, places in line, the profile. Each is the signed-in account's own. */
export function registerAccountPages(app: FastifyInstance, ui: Ui): void {
  const { tables, payments, account, auth } = ui.d;
  const missing = (req: FastifyRequest, reply: FastifyReply, ctx: PageCtx, what = "That reservation") => ui.send(req, reply, { ctx, title: "Not found", kind: OTHER_KINDS.help, main: notFoundPage(ctx, what), status: 404 });

  app.get("/reservations", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    const q = queryOf(req);
    const tab: ReservationsTab = one(q.show) === "past" ? "past" : "upcoming";
    const [all, dir] = await Promise.all([tables.listReservations(req.workspaceId, ctx.user.email, {}), ui.directory(req)]);
    const upcoming = all.filter((r) => r.status === "confirmed" && r.cancellation !== null);
    const past = all.filter((r) => !upcoming.includes(r));
    // Two reservations at one restaurant are shown with two of its pictures: no page shows one twice.
    const picker = new PhotoPicker();
    const main = reservationsPage(ctx, { tab, counts: { upcoming: upcoming.length, past: past.length }, slice: pageOf(tab === "past" ? past : upcoming, one(q.page), PAGE_SIZE), photoOf: (r) => picker.take(dir.photos.candidates(r.restaurantId)) });
    return ui.send(req, reply, { ctx, title: "Your reservations", kind: "account", main: accountFrame(ctx, { title: "Your reservations", intro: `Signed in as ${ctx.user.email}.`, current: "/reservations", main }) });
  });

  app.get("/reservations/waitlist", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    const q = queryOf(req);
    const [entries, requests, dir] = await Promise.all([tables.listWaitlist(req.workspaceId, ctx.user.email), tables.listPrivateDiningRequests(req.workspaceId, ctx.user.email), ui.directory(req)]);
    const joined = entries.find((e) => e.id === one(q.joined));
    const flash = joined
      ? okNotice("You are on the waitlist", `${joined.restaurantName}, ${day(joined.date)} at ${joined.time}: you are number ${joined.position ?? "–"} in line. It is not a booking.`)
      : one(q.left)
        ? okNotice("You have left the waitlist", `Place ${one(q.left)} is given up.`)
        : one(q.requested)
          ? okNotice("Your request is sent", `Private dining request ${one(q.requested)} is with the restaurant, which answers it itself. Nothing has been booked or charged.`)
          : "";
    const main = waitlistPage(ctx, { entries: pageOf(entries, one(q.page), PAGE_SIZE), requests, names: new Map(dir.rows.map((r) => [r.id, r.name])), flash });
    return ui.send(req, reply, { ctx, title: "Waitlists and requests", kind: "account", main: accountFrame(ctx, { title: "Waitlists and requests", intro: "Your places in line for full tables, and the private dining requests you have sent.", current: "/reservations/waitlist", main }) });
  });

  app.post<Id>("/waitlist/:id/leave", async (req, reply) => {
    const user = await ui.user(req);
    if (!user) return ui.signIn(req, reply, "/reservations/waitlist");
    try {
      const left = await tables.leaveWaitlist(req.workspaceId, user.email, req.params.id);
      return reply.redirect(ui.at(req, `/reservations/waitlist?left=${encodeURIComponent(left.id)}`), 303);
    } catch (err) {
      if (!(err instanceof DomainError)) throw err;
      return reply.redirect(ui.at(req, "/reservations/waitlist"), 303);
    }
  });

  /** One reservation of the signed-in account's, and its restaurant; null after answering that it is not there. */
  async function own(req: FastifyRequest<Id>, reply: FastifyReply) {
    const ctx = await ui.member(req, reply);
    if (!ctx) return null;
    const r = await tables.getReservation(req.workspaceId, ctx.user.email, req.params.id);
    const dir = r ? await ui.directory(req) : null;
    const row = r && dir ? dir.byId.get(r.restaurantId) : undefined;
    if (!r || !row || !dir) {
      await missing(req, reply, ctx);
      return null;
    }
    return { ctx, email: ctx.user.email, r, row, photo: dir.photos.lead(row.id) };
  }
  const frame = (ctx: PageCtx, r: rules.ReservationView, title: string, main: string, intro = true) => accountFrame(ctx, { title, ...(intro ? { intro: `${r.restaurantName} · reservation ${r.id}` } : {}), current: "/reservations", main });

  async function detail(req: FastifyRequest<Id>, reply: FastifyReply, extra: { error?: string; status?: number } = {}) {
    const o = await own(req, reply);
    if (!o) return reply;
    const q = queryOf(req);
    const flash = q.changed
      ? okNotice("Your reservation is changed", "The new table and what was paid are below.")
      : q.cancelled
        ? okNotice("Your reservation is cancelled", "What came back to your card, and anything kept, is below.")
        : q.updated
          ? okNotice("Saved", "The restaurant will see the occasion and your note.")
          : "";
    return ui.send(req, reply, { ctx: o.ctx, title: `Reservation ${o.r.id}`, kind: "reservation", status: extra.status ?? 200, main: frame(o.ctx, o.r, "Your reservation", reservationPage(o.ctx, { ...o, flash, error: extra.error }), false) });
  }
  app.get<Id>("/reservations/:id", (req, reply) => detail(req, reply));

  app.post<Id>("/reservations/:id/details", async (req, reply) => {
    const user = await ui.user(req);
    if (!user) return ui.signIn(req, reply, `/reservations/${encodeURIComponent(req.params.id)}`);
    const d = detailsOf(formOf(req));
    try {
      await tables.changeReservation(req.workspaceId, user.email, req.params.id, { occasion: d.occasion ?? null, note: d.note ?? "" }, null);
      return reply.redirect(ui.at(req, `/reservations/${encodeURIComponent(req.params.id)}?updated=1`), 303);
    } catch (err) {
      if (!(err instanceof DomainError)) throw err;
      return detail(req, reply, { error: sentence(err.message), status: err.status });
    }
  });

  const askOf = (v: Values, r: rules.ReservationView): ChangeAsk => {
    const party = one(v.partySize) ? partyOf(v) : { partySize: r.partySize, children: r.children };
    const area = one(v.area);
    return { date: one(v.date) || r.date, time: one(v.time) || r.time, ...party, area: (T.AREA_KINDS as readonly string[]).includes(area ?? "") ? (area as T.AreaKind) : r.area };
  };

  async function change(req: FastifyRequest<Id>, reply: FastifyReply, v: Values, extra: { error?: string; status?: number } = {}) {
    const o = await own(req, reply);
    if (!o) return reply;
    if (o.r.status !== "confirmed" || !o.r.cancellation) return reply.redirect(ui.at(req, `/reservations/${encodeURIComponent(o.r.id)}`), 303);
    return ui.send(req, reply, { ctx: o.ctx, title: "Change your reservation", kind: "reservation", status: extra.status ?? 200, main: frame(o.ctx, o.r, "Change your reservation", changePage(o.ctx, { ...o, ask: askOf(v, o.r), error: extra.error })) });
  }
  app.get<Id>("/reservations/:id/change", (req, reply) => change(req, reply, queryOf(req)));

  app.post<Id>("/reservations/:id/change/hold", async (req, reply) => {
    const f = formOf(req);
    const user = await ui.user(req);
    if (!user) return ui.signIn(req, reply, `/reservations/${encodeURIComponent(req.params.id)}/change`);
    const r = await tables.getReservation(req.workspaceId, user.email, req.params.id);
    if (!r) return change(req, reply, f);
    const ask = askOf(f, r);
    try {
      const hold = await tables.holdTable(req.workspaceId, user.email, { restaurantId: r.restaurantId, ...ask, menuId: r.menuId, pairing: r.pairing, reservationId: r.id });
      return reply.redirect(ui.at(req, `/reservations/${encodeURIComponent(r.id)}/change/review?hold=${encodeURIComponent(hold.holdId)}`), 303);
    } catch (err) {
      if (!(err instanceof DomainError)) throw err;
      return change(req, reply, f, { error: sentence(err.message), status: err.status });
    }
  });

  async function changeReview(req: FastifyRequest<Id>, reply: FastifyReply, holdId: string, extra: { error?: string; status?: number; chosen?: string | undefined } = {}) {
    const o = await own(req, reply);
    if (!o) return reply;
    let hold: HoldView | null = null;
    try {
      hold = await tables.getHold(req.workspaceId, o.email, holdId);
    } catch (err) {
      if (!(err instanceof DomainError)) throw err;
    }
    // A hold that lapsed, was used, or is not this reservation's: back to choosing.
    if (!hold || hold.reservationId !== o.r.id) return reply.redirect(ui.at(req, `/reservations/${encodeURIComponent(o.r.id)}/change`), 303);
    const methods = await payments.listMethods(req.workspaceId, o.email);
    return ui.send(req, reply, { ctx: o.ctx, title: "Confirm the change", kind: "review", status: extra.status ?? 200, main: frame(o.ctx, o.r, "Confirm the change", changeReviewPage(o.ctx, { ...o, hold, methods, chosen: extra.chosen, error: extra.error })) });
  }
  app.get<Id>("/reservations/:id/change/review", (req, reply) => changeReview(req, reply, one(queryOf(req).hold) ?? ""));

  app.post<Id>("/reservations/:id/change", async (req, reply) => {
    const f = formOf(req);
    const holdId = one(f.hold) ?? "";
    const user = await ui.user(req);
    if (!user) return ui.signIn(req, reply, `/reservations/${encodeURIComponent(req.params.id)}`);
    // A change that costs nothing posts no payment; one that asks more posts the chosen method or a typed card.
    const paying = one(f.method) !== undefined;
    const payment = paying ? paymentOf(f) : null;
    if (paying && !payment) return changeReview(req, reply, holdId, { error: "Check the card details: the number, the expiry month and year, and the security code.", status: 422, chosen: "new" });
    try {
      const changed = await tables.changeReservation(req.workspaceId, user.email, req.params.id, { holdId }, payment);
      return reply.redirect(ui.at(req, `/reservations/${encodeURIComponent(changed.id)}?changed=1`), 303);
    } catch (err) {
      if (!(err instanceof DomainError)) throw err;
      if (["HOLD_NOT_FOUND", "HOLD_EXPIRED", "HOLD_USED", "HOLD_REPLACED"].includes(err.code)) return change(req, reply, {}, { error: sentence(err.message), status: err.status });
      return changeReview(req, reply, holdId, { error: err.code === "PAYMENT_REQUIRED" ? "Choose a card to pay the difference with." : sentence(err.message), status: err.status, chosen: one(f.method) });
    }
  });

  async function cancel(req: FastifyRequest<Id>, reply: FastifyReply, extra: { error?: string; status?: number } = {}) {
    const o = await own(req, reply);
    if (!o) return reply;
    if (o.r.status !== "confirmed" || !o.r.cancellation) return reply.redirect(ui.at(req, `/reservations/${encodeURIComponent(o.r.id)}`), 303);
    return ui.send(req, reply, { ctx: o.ctx, title: "Cancel your reservation", kind: "reservation", status: extra.status ?? 200, main: frame(o.ctx, o.r, "Cancel your reservation", cancelPage(o.ctx, { ...o, error: extra.error })) });
  }
  app.get<Id>("/reservations/:id/cancel", (req, reply) => cancel(req, reply));
  app.post<Id>("/reservations/:id/cancel", async (req, reply) => {
    const user = await ui.user(req);
    if (!user) return ui.signIn(req, reply, `/reservations/${encodeURIComponent(req.params.id)}/cancel`);
    try {
      const cancelled = await tables.cancelReservation(req.workspaceId, user.email, req.params.id);
      return reply.redirect(ui.at(req, `/reservations/${encodeURIComponent(cancelled.id)}?cancelled=1`), 303);
    } catch (err) {
      if (!(err instanceof DomainError)) throw err;
      return cancel(req, reply, { error: sentence(err.message), status: err.status });
    }
  });

  /** What an api token opens here, door by door: none is offered where the workspace has neither door. */
  const tokenUses = (req: FastifyRequest): string[] => [...(req.doors.has("rest") ? [`against ${req.prefix}/api/v1/…`] : []), ...(req.doors.has("mcp") ? [`to connect an MCP client to ${req.prefix}/mcp`] : [])];

  app.get("/account", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    const [profile, full] = await Promise.all([account.getAccount(req.workspaceId, ctx.user.email), auth.userForSession(req.workspaceId, req.cookies[SESSION_COOKIE])]);
    if (!profile) return missing(req, reply, ctx, "That account");
    const uses = tokenUses(req);
    return ui.send(req, reply, { ctx, title: "Your profile", kind: "account", main: accountFrame(ctx, { title: "Profile", current: "/account", main: profilePage(ctx, { account: profile, token: uses.length ? { value: full?.apiToken ?? null, uses } : null }) }) });
  });

  app.post("/account/token", async (req, reply) => {
    const user = await ui.user(req);
    if (!user) return ui.signIn(req, reply, "/account");
    if (tokenUses(req).length === 0) return reply.code(404).send({ error: "NOT_FOUND" });
    await auth.issueApiToken(req.workspaceId, user.email);
    return reply.redirect(ui.at(req, "/account"), 303);
  });
}
