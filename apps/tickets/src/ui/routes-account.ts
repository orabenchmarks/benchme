import { TICKETS_POLICY } from "@benchme/scenarios";
import { PAGE_SIZE, href, pageOf, pager } from "@benchme/site-ui";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { OrderView } from "../services/box-office.js";
import { SESSION_COOKIE } from "../site.js";
import { membershipPage, profilePage, type ClubSavings } from "./pages/account.js";
import { notFoundPage } from "./pages/misc.js";
import { accountFrame, exchangePage, orderPage, ordersPage, refundPage } from "./pages/orders.js";
import { allShowtimes } from "./routes-browse.js";
import { attempt, one, queryOf, sentence, type Ui } from "./site.js";

/** What Reel Club has saved a member, from their own orders: the booking fees not charged and each free exchange's fee. */
export function savingsOf(orders: readonly OrderView[]): ClubSavings {
  const member = orders.filter((o) => o.member);
  const fees = member.reduce((sum, o) => {
    const fee = TICKETS_POLICY.bookingFee[o.event.kind === "film" ? "cinema" : "live"];
    return sum + Math.min(fee.cap, fee.perTicket * o.tickets.length);
  }, 0);
  const exchanges = orders.reduce((sum, o) => sum + o.exchanges.filter((x) => x.free).length * TICKETS_POLICY.exchangeFeePerTicket * o.tickets.length, 0);
  return { fees: Math.round(fees * 100) / 100, exchanges: Math.round(exchanges * 100) / 100, orders: member.length };
}

/** The account's pages: its orders, one order and what can be done with it, the membership, the profile. Each is the signed-in account's own. */
export function registerAccountPages(app: FastifyInstance, ui: Ui): void {
  const { catalog, boxOffice, account, auth } = ui.d;
  type Id = { Params: { id: string } };

  app.get("/account/orders", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    const ws = req.workspaceId;
    const when = one(queryOf(req).when) === "past" ? "past" : "upcoming";
    const [upcoming, past] = await Promise.all([boxOffice.listOrders(ws, ctx.user.email, { when: "upcoming", status: "confirmed" }), boxOffice.listOrders(ws, ctx.user.email, { when: "all" })]);
    // Past and refunded together: what can no longer be used.
    const done = past.filter((o) => !(o.upcoming && o.status === "confirmed"));
    const shown = when === "upcoming" ? upcoming : done;
    const slice = pageOf(shown, one(queryOf(req).page), PAGE_SIZE);
    const events = new Map((await catalog.eventsByIds(ws, [...new Set(slice.items.map((o) => o.event.id))])).map((e) => [e.id, e]));
    const pages = pager({ page: slice.page, pages: slice.pages, hrefFor: (n) => href(ctx.prefix, `/account/orders?when=${when}&page=${n}`) });
    const main = accountFrame(ctx, { title: "My tickets", intro: `Signed in as ${ctx.user.email}.`, current: "/account/orders", main: ordersPage(ctx, { when, orders: slice.items, counts: { upcoming: upcoming.length, past: done.length }, events, pager: pages }) });
    return ui.send(req, reply, { ctx, title: "My tickets", kind: "account", main });
  });

  /** An order of the account's, for the pages about one order; null after answering that it is not there. */
  async function own(req: FastifyRequest<Id>, reply: FastifyReply) {
    const ctx = await ui.member(req, reply);
    if (!ctx) return null;
    const order = await boxOffice.getOrder(req.workspaceId, ctx.user.email, req.params.id);
    if (!order) {
      await ui.send(req, reply, { ctx, title: "Not found", kind: "help", main: notFoundPage(ctx, "That order"), status: 404 });
      return null;
    }
    return { ctx, order };
  }

  app.get<Id>("/orders/:id", async (req, reply) => {
    const o = await own(req, reply);
    if (!o) return reply;
    const q = queryOf(req);
    const flash = one(q.refunded) === "1" ? `Refunded: ${o.order.refund ? `$${o.order.refund.amount.toFixed(2)}` : "the order"} is on its way back to your card.` : one(q.exchanged) === "1" ? "Exchanged: your new tickets are below." : undefined;
    const [event] = await catalog.eventsByIds(req.workspaceId, [o.order.event.id]);
    return ui.send(req, reply, { ctx: o.ctx, title: `Order ${o.order.id}`, kind: "order", main: orderPage(o.ctx, { order: o.order, event, flash }) });
  });

  app.get<Id>("/orders/:id/exchange", async (req, reply) => {
    const o = await own(req, reply);
    if (!o) return reply;
    if (!o.order.terms.canExchange) return reply.redirect(ui.at(req, `/orders/${encodeURIComponent(o.order.id)}`), 303);
    const ws = req.workspaceId;
    const [times, membership, films] = await Promise.all([
      allShowtimes(ui, ws, { eventId: o.order.event.id }, 150),
      boxOffice.getMembership(ws, o.ctx.user.email),
      o.order.event.kind === "film" ? catalog.searchEvents(ws, { kind: "film" }) : Promise.resolve([]),
    ]);
    const others = films.filter((f) => f.id !== o.order.event.id).slice(0, 12);
    const events = new Map((await catalog.eventsByIds(ws, others.map((f) => f.id))).map((e) => [e.id, e]));
    const on = times.filter((t) => t.status !== "cancelled");
    const q = queryOf(req);
    const asked = one(q.city);
    const city = [...new Set(on.map((t) => t.venue.city))].find((c) => c === asked) ?? (asked === undefined ? o.order.showing.venue.city : undefined);
    const main = exchangePage(o.ctx, { order: o.order, times: on, city, day: one(q.date), films: others, events, membership });
    return ui.send(req, reply, { ctx: o.ctx, title: "Exchange your tickets", kind: "order", main });
  });

  app.get<Id>("/orders/:id/refund", async (req, reply) => {
    const o = await own(req, reply);
    if (!o) return reply;
    if (!o.order.terms.canRefund) return reply.redirect(ui.at(req, `/orders/${encodeURIComponent(o.order.id)}`), 303);
    return ui.send(req, reply, { ctx: o.ctx, title: "Refund your order", kind: "order", main: refundPage(o.ctx, { order: o.order }) });
  });

  app.post<Id>("/orders/:id/refund", async (req, reply) => {
    const user = await ui.user(req);
    if (!user) return reply.redirect(ui.signIn(req, `/orders/${encodeURIComponent(req.params.id)}/refund`), 303);
    const done = await attempt(() => boxOffice.refundOrder(req.workspaceId, user.email, req.params.id));
    if (done.ok) return reply.redirect(ui.at(req, `/orders/${encodeURIComponent(done.value.id)}?refunded=1`), 303);
    const o = await own(req, reply);
    if (!o) return reply;
    return ui.send(req, reply, { ctx: o.ctx, title: "Refund your order", kind: "order", status: done.error.status, main: refundPage(o.ctx, { order: o.order, error: sentence(done.error.message) }) });
  });

  app.get("/account/membership", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    const [membership, orders] = await Promise.all([boxOffice.getMembership(req.workspaceId, ctx.user.email), boxOffice.listOrders(req.workspaceId, ctx.user.email, { when: "all" })]);
    const main = accountFrame(ctx, { title: "Reel Club", intro: membership.member ? `${membership.name}, ${ctx.user.name}.` : "Membership for people who go often.", current: "/account/membership", main: membershipPage(ctx, { membership, savings: savingsOf(orders), upcoming: orders.filter((o) => o.upcoming && o.status === "confirmed") }) });
    return ui.send(req, reply, { ctx, title: "Reel Club", kind: "account", main });
  });

  /** What an api token opens here, door by door: none is offered where the workspace has neither door. */
  const tokenUses = (req: FastifyRequest): string[] => [...(req.doors.has("rest") ? [`against ${req.prefix}/api/v1/…`] : []), ...(req.doors.has("mcp") ? [`to connect an MCP client to ${req.prefix}/mcp`] : [])];

  app.get("/account", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    const [profile, full, membership] = await Promise.all([account.getAccount(req.workspaceId, ctx.user.email), auth.userForSession(req.workspaceId, req.cookies[SESSION_COOKIE]), boxOffice.getMembership(req.workspaceId, ctx.user.email)]);
    if (!profile) return ui.send(req, reply, { ctx, title: "Not found", kind: "help", main: notFoundPage(ctx), status: 404 });
    const uses = tokenUses(req);
    const main = accountFrame(ctx, { title: "Account", intro: "Your details and how you sign in.", current: "/account", main: profilePage(ctx, { account: profile, member: membership.member, token: uses.length ? { value: full?.apiToken ?? null, uses } : null }) });
    return ui.send(req, reply, { ctx, title: "Your account", kind: "account", main });
  });

  app.post("/account/token", async (req, reply) => {
    const user = await ui.user(req);
    if (!user) return reply.redirect(ui.signIn(req, "/account"), 303);
    if (tokenUses(req).length === 0) return reply.code(404).send({ error: "NOT_FOUND" });
    await auth.issueApiToken(req.workspaceId, user.email);
    return reply.redirect(ui.at(req, "/account"), 303);
  });
}
