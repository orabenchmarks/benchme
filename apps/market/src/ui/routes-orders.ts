import { MARKET_ORDER_STATUSES, MARKET_RETURN_CONDITIONS, MARKET_RETURN_RESOLUTIONS, MARKET_SHIPPING_IDS, type MarketOrder, type MarketOrderChange, type MarketOrderStatus, type MarketProduct, type MarketReturnCondition, type MarketReturnResolution, type MarketShippingId } from "@benchme/scenarios";
import { date, esc, href, icon, pageOf, query, type PageCtx } from "@benchme/site-ui";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { accountFrame } from "./pages/account.js";
import { returnForm, returnPage, returnsList, warrantyForm } from "./pages/after-sales.js";
import { notFoundPage } from "./pages/help.js";
import { changeConfirm, changeForm } from "./pages/order-change.js";
import { orderPage, ordersList } from "./pages/orders.js";
import { imagesOf, paymentOf } from "./routes-shop.js";
import { KIND, attempt, formOf, one, queryOf, text, whole, type Ui } from "./site.js";

type Member = PageCtx & { user: { email: string; name: string } };
type ById = { Params: { id: string } };

/** The orders and what comes after them: the list, an order, cancelling and changing it, a return and its label, a warranty claim. */
export function registerOrderPages(app: FastifyInstance, ui: Ui): void {
  const { orders, afterSales, catalog, storeAccount, payments } = ui.d;
  const ws = (req: FastifyRequest) => req.workspaceId;
  const missing = (req: FastifyRequest, reply: FastifyReply, ctx: PageCtx, what: string) => ui.send(req, reply, { ctx, title: "Not found", kind: KIND.help, main: notFoundPage(ctx, what), status: 404 });
  const productsOf = async (req: FastifyRequest): Promise<{ products: Map<string, MarketProduct>; images: ReturnType<typeof imagesOf> }> => {
    const shelf = await catalog.shelf(ws(req));
    return { products: new Map(shelf.products.map((p) => [p.id, p])), images: imagesOf(shelf) };
  };
  /** An order's page in the account's frame: `title` over it, the order's own page or one of its forms under it. */
  const framed = (ctx: Member, order: MarketOrder, title: string, intro: string, main: string) => accountFrame(ctx, { title, intro, current: "/orders", main: `<p class="hd-back"><a class="hd-back__link" href="${esc(href(ctx.prefix, `/orders/${encodeURIComponent(order.id)}`))}">${icon("chevron-left", "icon icon--sm")}<span>Order ${esc(order.id)}</span></a></p>${main}` });

  app.get("/orders", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    const asked = one(queryOf(req).status);
    const status = (MARKET_ORDER_STATUSES as readonly string[]).includes(asked ?? "") ? (asked as MarketOrderStatus) : undefined;
    const all = await orders.listOrders(ws(req), ctx.user.email);
    const shown = status ? all.filter((o) => o.status === status) : all;
    const { images } = await productsOf(req);
    const main = accountFrame(ctx, { title: "Your orders", intro: "Where each order is, and what you can still do with it.", current: "/orders", main: ordersList(ctx, { slice: pageOf(shown, one(queryOf(req).page)), all, status, images }) });
    return ui.send(req, reply, { ctx, title: "Your orders", kind: KIND.account, main });
  });

  /** An order's page, with what the last thing asked of it came to. */
  async function showOrder(req: FastifyRequest, reply: FastifyReply, ctx: Member, id: string, said: { error?: string; code?: string; status?: number } = {}) {
    const order = await orders.getOrder(ws(req), ctx.user.email, id);
    if (!order) return missing(req, reply, ctx, "That order");
    const [{ products, images }, returns, claims, methods] = [await productsOf(req), await afterSales.listReturns(ws(req), ctx.user.email, order.id), (await afterSales.listWarrantyClaims(ws(req), ctx.user.email)).filter((c) => c.orderId === order.id), await payments.listMethods(ws(req), ctx.user.email)];
    const q = queryOf(req);
    const did = one(q.did) === "changed" || one(q.did) === "cancelled" ? { kind: one(q.did) as "changed" | "cancelled" } : one(q.did) === "claimed" ? { kind: "claimed" as const, id: one(q.claim) } : undefined;
    const body = orderPage(ctx, { order, images, products, returns, claims, paidWith: methods.find((m) => m.id === order.paymentMethodId)?.label ?? null, did, error: said.error, errorCode: said.code });
    const main = accountFrame(ctx, { title: `Order ${order.id}`, intro: `Placed ${order.placedOn === ctx.today ? "today" : `on ${date(order.placedOn)}`}`, current: "/orders", main: body });
    return ui.send(req, reply, { ctx, title: `Order ${order.id}`, kind: KIND.order, main, ...(said.status ? { status: said.status } : {}) });
  }
  app.get<ById>("/orders/:id", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    return showOrder(req, reply, ctx, req.params.id);
  });

  /** The signed-in account for a write about an order; null after sending the visitor to sign in and come back to `next`. */
  async function member(req: FastifyRequest, reply: FastifyReply, next: string): Promise<Member | null> {
    const ctx = await ui.ctx(req);
    if (ctx.user) return ctx as Member;
    reply.redirect(ui.signIn(req, next), 303);
    return null;
  }

  app.post<ById>("/orders/:id/cancel", async (req, reply) => {
    const ctx = await member(req, reply, `/orders/${encodeURIComponent(req.params.id)}`);
    if (!ctx) return reply;
    const done = await attempt(() => orders.cancelOrder(ws(req), ctx.user.email, req.params.id));
    if (done.ok) return ui.go(req, reply, `/orders/${encodeURIComponent(done.value.id)}?did=cancelled`);
    return showOrder(req, reply, ctx, req.params.id, { error: done.error, code: done.code, status: done.status });
  });

  // Changing an order: what to change, then what it comes to, then confirm.
  async function showChange(req: FastifyRequest, reply: FastifyReply, ctx: Member, id: string, said: { picked?: { address?: string; shipping?: string; swaps?: Record<number, string> }; error?: string; code?: string; status?: number } = {}) {
    const order = await orders.getOrder(ws(req), ctx.user.email, id);
    if (!order) return missing(req, reply, ctx, "That order");
    if (order.status !== "processing" && !said.error) return ui.go(req, reply, `/orders/${encodeURIComponent(order.id)}`);
    const [addresses, shelf] = [await storeAccount.listAddresses(ws(req), ctx.user.email), await catalog.shelf(ws(req))];
    const held = new Set(order.lines.map((l) => l.productId));
    const main = framed(ctx, order, "Change your order", "While an order is processing, where it goes, how it ships and the colour or size of an item can change.", changeForm(ctx, { order, addresses, variants: shelf.variants.filter((v) => held.has(v.productId)), picked: said.picked, error: said.error, errorCode: said.code }));
    return ui.send(req, reply, { ctx, title: `Change order ${order.id}`, kind: KIND.order, main, ...(said.status ? { status: said.status } : {}) });
  }
  app.get<ById>("/orders/:id/change", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    return showChange(req, reply, ctx, req.params.id);
  });
  app.post<ById>("/orders/:id/change", async (req, reply) => {
    const ctx = await member(req, reply, `/orders/${encodeURIComponent(req.params.id)}/change`);
    if (!ctx) return reply;
    const order = await orders.getOrder(ws(req), ctx.user.email, req.params.id);
    if (!order) return missing(req, reply, ctx, "That order");
    const f = formOf(req);
    const address = text(f.address);
    const shipping = (MARKET_SHIPPING_IDS as readonly string[]).includes(one(f.shipping) ?? "") ? (one(f.shipping) as MarketShippingId) : undefined;
    const swaps = order.lines.flatMap((l) => {
      const to = text(f[`swap_${l.lineNo}`]);
      return to && to !== l.variantId ? [{ lineNo: l.lineNo, variantId: to }] : [];
    });
    // Only what differs from the order is a change: the form sends every field as it stands.
    const change: MarketOrderChange = { ...(address && address !== order.address.id ? { addressId: address } : {}), ...(shipping && shipping !== order.shippingMethod ? { shippingMethod: shipping } : {}), ...(swaps.length ? { swaps } : {}) };
    const done = await attempt(() => orders.quoteOrderChange(ws(req), ctx.user.email, order.id, change));
    if (done.ok) return ui.go(req, reply, `/orders/${encodeURIComponent(order.id)}/change/confirm${query({ quote: done.value.quoteId })}`);
    const picked = { address, shipping, swaps: Object.fromEntries(swaps.map((s) => [s.lineNo, s.variantId])) };
    return showChange(req, reply, ctx, order.id, { picked: { ...(picked.address ? { address: picked.address } : {}), ...(picked.shipping ? { shipping: picked.shipping } : {}), swaps: picked.swaps }, error: done.error, code: done.code, status: done.status });
  });

  async function showConfirm(req: FastifyRequest, reply: FastifyReply, ctx: Member, id: string, quoteId: string, said: { error?: string; code?: string; method?: string; status?: number } = {}) {
    const order = await orders.getOrder(ws(req), ctx.user.email, id);
    if (!order) return missing(req, reply, ctx, "That order");
    const quote = await attempt(() => orders.peekOrderChange(ws(req), ctx.user.email, quoteId));
    if (!quote.ok || quote.value.orderId !== order.id) return showChange(req, reply, ctx, order.id, { error: quote.ok ? "That quote is for another order: ask for a new one." : `${quote.error} Choose the change again.`, code: quote.ok ? "QUOTE_NOT_FOUND" : quote.code, status: quote.ok ? 404 : quote.status });
    const [methods, shelf] = [await payments.listMethods(ws(req), ctx.user.email), await catalog.shelf(ws(req))];
    const main = framed(ctx, order, "Confirm the change", "Here is the order as it would be, and what the change comes to. Nothing changes until you confirm.", changeConfirm(ctx, { order, quote: quote.value, methods, images: imagesOf(shelf), error: said.error, errorCode: said.code, chosenMethod: said.method }));
    return ui.send(req, reply, { ctx, title: `Confirm the change to order ${order.id}`, kind: KIND.order, main, ...(said.status ? { status: said.status } : {}) });
  }
  app.get<ById>("/orders/:id/change/confirm", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    return showConfirm(req, reply, ctx, req.params.id, one(queryOf(req).quote) ?? "");
  });
  app.post<ById>("/orders/:id/change/confirm", async (req, reply) => {
    const f = formOf(req);
    const quoteId = one(f.quote) ?? "";
    const ctx = await member(req, reply, `/orders/${encodeURIComponent(req.params.id)}/change/confirm${query({ quote: quoteId })}`);
    if (!ctx) return reply;
    // A change that costs nothing more is made with no payment; one that does takes the card chosen.
    const payment = one(f.method) === undefined ? null : paymentOf(f);
    if (one(f.method) !== undefined && !payment) return showConfirm(req, reply, ctx, req.params.id, quoteId, { error: "Check the card details: the number, the expiry month and year, and the security code.", method: "new", status: 422 });
    const done = await attempt(() => orders.changeOrder(ws(req), ctx.user.email, quoteId, payment));
    if (done.ok) return ui.go(req, reply, `/orders/${encodeURIComponent(done.value.id)}?did=changed`);
    if (/^(QUOTE_|ORDER_CHANGED|OUT_OF_STOCK)/.test(done.code)) return showChange(req, reply, ctx, req.params.id, { error: `${done.error} Choose the change again.`, code: done.code, status: done.status });
    return showConfirm(req, reply, ctx, req.params.id, quoteId, { error: done.error, code: done.code, method: one(f.method), status: done.status });
  });

  // A return: the form, then the return's own page with its label.
  async function showReturnForm(req: FastifyRequest, reply: FastifyReply, ctx: Member, id: string, said: { picked?: Parameters<typeof returnForm>[1]["picked"]; error?: string; code?: string; status?: number } = {}) {
    const order = await orders.getOrder(ws(req), ctx.user.email, id);
    if (!order) return missing(req, reply, ctx, "That order");
    const shelf = await catalog.shelf(ws(req));
    const held = new Set(order.lines.map((l) => l.productId));
    const main = framed(ctx, order, "Return items", "Choose what is coming back and what you would like for it. The label is on us.", returnForm(ctx, { order, products: new Map(shelf.products.map((p) => [p.id, p])), variants: shelf.variants.filter((v) => held.has(v.productId)), picked: said.picked, error: said.error, errorCode: said.code }));
    return ui.send(req, reply, { ctx, title: `Return items from order ${order.id}`, kind: KIND.order, main, ...(said.status ? { status: said.status } : {}) });
  }
  app.get<ById>("/orders/:id/return", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    return showReturnForm(req, reply, ctx, req.params.id);
  });
  app.post<ById>("/orders/:id/return", async (req, reply) => {
    const ctx = await member(req, reply, `/orders/${encodeURIComponent(req.params.id)}/return`);
    if (!ctx) return reply;
    const order = await orders.getOrder(ws(req), ctx.user.email, req.params.id);
    if (!order) return missing(req, reply, ctx, "That order");
    const f = formOf(req);
    const condition = (lineNo: number): MarketReturnCondition => ((MARKET_RETURN_CONDITIONS as readonly string[]).includes(one(f[`condition_${lineNo}`]) ?? "") ? (one(f[`condition_${lineNo}`]) as MarketReturnCondition) : "opened");
    const items = order.lines.flatMap((l) => {
      const qty = whole(f[`qty_${l.lineNo}`]) ?? 0;
      return qty > 0 ? [{ lineNo: l.lineNo, qty, condition: condition(l.lineNo) }] : [];
    });
    const asked = one(f.resolution);
    const resolution = (MARKET_RETURN_RESOLUTIONS as readonly string[]).includes(asked ?? "") ? (asked as MarketReturnResolution) : "refund";
    const exchange = text(f.exchange);
    const done = await attempt(() => afterSales.startReturn(ws(req), ctx.user.email, { orderId: order.id, items, resolution, ...(resolution === "exchange" && exchange ? { exchangeVariantId: exchange } : {}) }));
    if (done.ok) return ui.go(req, reply, `/returns/${encodeURIComponent(done.value.id)}?started=1`);
    const picked = { qty: Object.fromEntries(items.map((i) => [i.lineNo, i.qty])), condition: Object.fromEntries(order.lines.map((l) => [l.lineNo, condition(l.lineNo)])), resolution, exchange };
    return showReturnForm(req, reply, ctx, order.id, { picked, error: done.error, code: done.code, status: done.status });
  });

  app.get("/returns", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    const all = await afterSales.listReturns(ws(req), ctx.user.email);
    const main = accountFrame(ctx, { title: "Your returns", intro: "Each return's prepaid label, and where the money goes.", current: "/returns", main: returnsList(ctx, { slice: pageOf([...all].reverse(), one(queryOf(req).page)) }) });
    return ui.send(req, reply, { ctx, title: "Your returns", kind: KIND.returns, main });
  });
  app.get<ById>("/returns/:id", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    const ret = await afterSales.getReturn(ws(req), ctx.user.email, req.params.id);
    if (!ret) return missing(req, reply, ctx, "That return");
    const shelf = await catalog.shelf(ws(req));
    const main = accountFrame(ctx, { title: `Return ${ret.id}`, intro: `From order ${ret.orderId}`, current: "/returns", main: returnPage(ctx, { ret, variants: shelf.variants, started: one(queryOf(req).started) === "1" }) });
    return ui.send(req, reply, { ctx, title: `Return ${ret.id}`, kind: KIND.returns, main });
  });

  // A warranty claim.
  async function showWarranty(req: FastifyRequest, reply: FastifyReply, ctx: Member, id: string, said: { picked?: { line?: number; issue?: string }; error?: string; code?: string; status?: number } = {}) {
    const order = await orders.getOrder(ws(req), ctx.user.email, id);
    if (!order) return missing(req, reply, ctx, "That order");
    const [shelf, claims] = [await catalog.shelf(ws(req)), (await afterSales.listWarrantyClaims(ws(req), ctx.user.email)).filter((c) => c.orderId === order.id)];
    const main = framed(ctx, order, "Open a warranty claim", "Tell us which item is faulty and what it does. We repair or replace it at no cost.", warrantyForm(ctx, { order, products: new Map(shelf.products.map((p) => [p.id, p])), claims, variants: shelf.variants, picked: said.picked, error: said.error, errorCode: said.code }));
    return ui.send(req, reply, { ctx, title: `Warranty claim for order ${order.id}`, kind: KIND.order, main, ...(said.status ? { status: said.status } : {}) });
  }
  app.get<ById>("/orders/:id/warranty", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    return showWarranty(req, reply, ctx, req.params.id);
  });
  app.post<ById>("/orders/:id/warranty", async (req, reply) => {
    const ctx = await member(req, reply, `/orders/${encodeURIComponent(req.params.id)}/warranty`);
    if (!ctx) return reply;
    const f = formOf(req);
    const lineNo = whole(f.line) ?? 0;
    const issue = text(f.issue) ?? "";
    const done = await attempt(() => afterSales.requestWarrantyClaim(ws(req), ctx.user.email, { orderId: req.params.id, lineNo, issue }));
    if (done.ok) return ui.go(req, reply, `/orders/${encodeURIComponent(done.value.orderId)}${query({ did: "claimed", claim: done.value.id })}`);
    return showWarranty(req, reply, ctx, req.params.id, { picked: { ...(lineNo ? { line: lineNo } : {}), issue }, error: done.error, code: done.code, status: done.status });
  });
}
