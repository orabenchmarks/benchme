import { MARKET_SHIPPING_IDS, MARKET_SHIPPING_LABELS, type MarketShippingId } from "@benchme/scenarios";
import { cardShape, type ChargeWith } from "@benchme/site-kit";
import { query, type PageCtx } from "@benchme/site-ui";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Shelf, VariantView } from "../db/catalog-repo.js";
import { basketPage, basketSignedOut, suggestionsFor } from "./pages/basket.js";
import { addressStep, chosenQuery, confirmationPage, emptyCheckout, giftCardStep, notHeld, paymentStep, reviewStep, shippingStep, type Chosen } from "./pages/checkout.js";
import { notFoundPage } from "./pages/help.js";
import { productView } from "./routes-browse.js";
import { KIND, attempt, formOf, one, queryOf, text, ticked, whole, type Ui } from "./site.js";

const cardSchema = z.object(cardShape());

/** What a payment form chose: a saved method by its id, or the card typed under "another card". Null when the card's fields do not read as a card. */
export function paymentOf(form: Record<string, string | string[] | undefined>): ChargeWith | null {
  const method = one(form.method);
  if (method && method !== "new") return { id: method };
  const card = cardSchema.safeParse({ number: one(form.number), expMonth: one(form.expMonth), expYear: one(form.expYear), cvc: one(form.cvc) });
  return card.success ? { card: card.data } : null;
}

export const imagesOf = (shelf: Shelf): Map<string, VariantView> => new Map(shelf.variants.map((v) => [v.id, v]));
const shippingOf = (v: string | string[] | undefined): MarketShippingId | undefined => ((MARKET_SHIPPING_IDS as readonly string[]).includes(one(v) ?? "") ? (one(v) as MarketShippingId) : undefined);
const chosenOf = (v: Record<string, string | string[] | undefined>): Chosen => ({ address: text(v.address), shipping: shippingOf(v.shipping), giftCard: text(v.giftCard)?.toUpperCase(), credit: ticked(v.credit) });

/** A quote that can no longer be placed as it stands: the reason codes that send the shopper back to the start of the checkout. */
const NOT_HELD = /^(QUOTE_|BASKET_CHANGED|PRICE_CHANGED|OUT_OF_STOCK|INSUFFICIENT_STOCK|GIFT_CARD_BALANCE_CHANGED|STORE_CREDIT_CHANGED|EMPTY_BASKET)/;

/**
 * The basket and the checkout. Every step is a page of its own that works with scripts off: a GET shows it, a form
 * posts what was chosen and goes on to the next (303), and a refusal shows the same step again with the store's
 * reason. Address → shipping → gift card and store credit → review (the quote) → payment → confirmation.
 */
export function registerShopPages(app: FastifyInstance, ui: Ui): void {
  const { basket, checkout, catalog, orders, storeAccount, payments } = ui.d;
  const ws = (req: FastifyRequest) => req.workspaceId;

  /** The basket page, as it stands, with what the last thing asked of it came to. */
  async function showBasket(req: FastifyRequest, reply: FastifyReply, ctx: PageCtx & { user: { email: string } }, said: { error?: string; code?: string; promoError?: { code: string; reason: string; message: string }; status?: number } = {}) {
    const [cart, shelf] = [await basket.getCart(ws(req), ctx.user.email), await catalog.shelf(ws(req))];
    const main = basketPage(ctx, { cart, shelf, suggestions: suggestionsFor(cart, shelf), error: said.error, errorCode: said.code, promoError: said.promoError });
    return ui.send(req, reply, { ctx, title: "Your basket", kind: KIND.basket, main, ...(said.status ? { status: said.status } : {}) });
  }
  /** Signed in for a write, or sent to sign in and come back to `next`. */
  async function writer(req: FastifyRequest, reply: FastifyReply, next: string): Promise<string | null> {
    const user = await ui.user(req);
    if (user) return user.email;
    reply.redirect(ui.signIn(req, next), 303);
    return null;
  }

  app.get("/basket", async (req, reply) => {
    const ctx = await ui.ctx(req);
    if (!ctx.user) return ui.send(req, reply, { ctx, title: "Your basket", kind: KIND.basket, main: basketSignedOut(ctx) });
    return showBasket(req, reply, ctx as PageCtx & { user: { email: string } });
  });

  // Adding to the basket, from a product's page or from the basket's own suggestions.
  app.post("/basket/items", async (req, reply) => {
    const f = formOf(req);
    const variantId = text(f.variantId) ?? "";
    const qty = whole(f.qty) ?? 1;
    const slug = text(f.product);
    const email = await writer(req, reply, slug ? `/products/${encodeURIComponent(slug)}${query({ variant: variantId || undefined, qty: qty > 1 ? qty : undefined, back: 1 })}` : "/basket");
    if (!email) return reply;
    const done = await attempt(() => basket.addToCart(ws(req), email, variantId, qty));
    if (done.ok) return ui.go(req, reply, "/basket");
    const ctx = await ui.ctx(req);
    // Refused: the page it was asked from, again, saying why.
    if (one(f.from) === "basket" || !slug) return showBasket(req, reply, ctx as PageCtx & { user: { email: string } }, { error: done.error, code: done.code, status: done.status });
    const view = await productView(ui, req, ctx, slug, { variant: variantId, qty, error: done.error, code: done.code });
    if (!view) return ui.send(req, reply, { ctx, title: "Not found", kind: KIND.help, main: notFoundPage(ctx, "That product"), status: 404 });
    return ui.send(req, reply, { ctx, ...view, kind: KIND.product, bodyClass: "has-buybar", status: done.status });
  });

  app.post<{ Params: { variantId: string } }>("/basket/items/:variantId", async (req, reply) => {
    const email = await writer(req, reply, "/basket");
    if (!email) return reply;
    const qty = whole(formOf(req).qty);
    const done = await attempt(() => (qty === 0 ? basket.removeFromCart(ws(req), email, req.params.variantId) : basket.updateCartItem(ws(req), email, req.params.variantId, qty ?? -1)));
    if (done.ok) return ui.go(req, reply, "/basket");
    return showBasket(req, reply, (await ui.ctx(req)) as PageCtx & { user: { email: string } }, { error: done.error, code: done.code, status: done.status });
  });

  app.post<{ Params: { variantId: string } }>("/basket/items/:variantId/remove", async (req, reply) => {
    const email = await writer(req, reply, "/basket");
    if (!email) return reply;
    const done = await attempt(() => basket.removeFromCart(ws(req), email, req.params.variantId));
    if (done.ok) return ui.go(req, reply, "/basket");
    return showBasket(req, reply, (await ui.ctx(req)) as PageCtx & { user: { email: string } }, { error: done.error, code: done.code, status: done.status });
  });

  app.post("/basket/promo", async (req, reply) => {
    const email = await writer(req, reply, "/basket");
    if (!email) return reply;
    const code = text(formOf(req).code) ?? "";
    const done = await attempt(() => basket.applyPromo(ws(req), email, code));
    if (done.ok) return ui.go(req, reply, "/basket");
    return showBasket(req, reply, (await ui.ctx(req)) as PageCtx & { user: { email: string } }, { promoError: { code: code.toUpperCase(), reason: done.code, message: done.error }, status: done.status });
  });

  app.post("/basket/promo/remove", async (req, reply) => {
    const email = await writer(req, reply, "/basket");
    if (!email) return reply;
    const done = await attempt(() => basket.removePromo(ws(req), email));
    if (done.ok) return ui.go(req, reply, "/basket");
    return showBasket(req, reply, (await ui.ctx(req)) as PageCtx & { user: { email: string } }, { error: done.error, code: done.code, status: done.status });
  });

  /** The signed-in shopper and their basket, for a step of the checkout; null after sending them where they must go first (sign in, or a basket with something in it). */
  async function shopper(req: FastifyRequest, reply: FastifyReply) {
    const ctx = await ui.member(req, reply);
    if (!ctx) return null;
    const cart = await basket.getCart(ws(req), ctx.user.email);
    // Nothing to check out: the checkout says so, and is still the checkout (its tools are still there to ask).
    if (cart.items.length === 0) {
      await ui.send(req, reply, { ctx, title: "Checkout", kind: KIND.checkout, main: emptyCheckout(ctx), chrome: "flow", back: { label: "Back to basket", href: "/basket" } });
      return null;
    }
    return { ctx, cart, images: imagesOf(await catalog.shelf(ws(req))) };
  }
  const flow = { chrome: "flow" as const, back: { label: "Back to basket", href: "/basket" } };

  app.get("/checkout", async (req, reply) => ui.go(req, reply, `/checkout/address${query(queryOf(req) as Record<string, string>)}`));

  async function showAddress(req: FastifyRequest, reply: FastifyReply, said: { typed?: Record<string, string | undefined>; error?: string; status?: number } = {}) {
    const s = await shopper(req, reply);
    if (!s) return reply;
    const addresses = await storeAccount.listAddresses(ws(req), s.ctx.user.email);
    const main = addressStep(s.ctx, { cart: s.cart, images: s.images, addresses, chosen: chosenOf({ ...queryOf(req), ...formOf(req) }), typed: said.typed, error: said.error });
    return ui.send(req, reply, { ctx: s.ctx, title: "Checkout: address", kind: KIND.checkout, main, ...flow, ...(said.status ? { status: said.status } : {}) });
  }
  app.get("/checkout/address", (req, reply) => showAddress(req, reply));
  app.post("/checkout/address", async (req, reply) => {
    const email = await writer(req, reply, "/checkout");
    if (!email) return reply;
    const f = formOf(req);
    const chosen = chosenOf(f);
    if (chosen.address && chosen.address !== "new") return ui.go(req, reply, `/checkout/shipping${chosenQuery(chosen)}`);
    // A new address is saved to the account, as on the account's own page, and the order goes there.
    const typed = { label: text(f.label), recipient: text(f.recipient), line1: text(f.line1), city: text(f.city), postcode: text(f.postcode), kind: text(f.kind) };
    const done = await attempt(() => storeAccount.addAddress(ws(req), email, { label: typed.label ?? "", recipient: typed.recipient ?? "", line1: typed.line1 ?? "", city: typed.city ?? "", postcode: typed.postcode ?? "", kind: (typed.kind as "home" | "work" | "locker" | undefined) ?? "home" }));
    if (done.ok) return ui.go(req, reply, `/checkout/shipping${chosenQuery({ ...chosen, address: done.value.id })}`);
    return showAddress(req, reply, { typed, error: done.error, status: done.status });
  });

  app.get("/checkout/shipping", async (req, reply) => {
    const s = await shopper(req, reply);
    if (!s) return reply;
    const chosen = chosenOf(queryOf(req));
    const address = chosen.address ? await storeAccount.getAddress(ws(req), s.ctx.user.email, chosen.address) : null;
    if (!address) return ui.go(req, reply, "/checkout/address");
    const options = await attempt(() => basket.shippingOptions(ws(req), s.ctx.user.email, address.id));
    const main = shippingStep(s.ctx, { cart: s.cart, images: s.images, address, options: options.ok ? options.value : [], chosen, error: options.ok ? undefined : `${options.error}${options.code === "TRY_AGAIN" ? " Reload the page to ask again." : ""}` });
    return ui.send(req, reply, { ctx: s.ctx, title: "Checkout: shipping", kind: KIND.checkout, main, ...flow, ...(options.ok ? {} : { status: options.status }) });
  });

  async function showGiftCard(req: FastifyRequest, reply: FastifyReply, chosen: Chosen, said: { error?: string; code?: string; status?: number } = {}) {
    const s = await shopper(req, reply);
    if (!s) return reply;
    const address = chosen.address ? await storeAccount.getAddress(ws(req), s.ctx.user.email, chosen.address) : null;
    if (!address || !chosen.shipping) return ui.go(req, reply, `/checkout/${address ? "shipping" : "address"}${chosenQuery(chosen)}`);
    const [cards, credit] = [await storeAccount.listGiftCards(ws(req), s.ctx.user.email), await storeAccount.getStoreCredit(ws(req), s.ctx.user.email)];
    const check = ticked(queryOf(req).check) && chosen.giftCard ? { code: chosen.giftCard, card: await storeAccount.checkGiftCard(ws(req), chosen.giftCard) } : undefined;
    const main = giftCardStep(s.ctx, { cart: s.cart, images: s.images, address, shippingLabel: MARKET_SHIPPING_LABELS[chosen.shipping as MarketShippingId], chosen, cards, credit: credit.balance, checked: check, error: said.error, errorCode: said.code });
    return ui.send(req, reply, { ctx: s.ctx, title: "Checkout: gift card and store credit", kind: KIND.checkout, main, ...flow, ...(said.status ? { status: said.status } : {}) });
  }
  app.get("/checkout/gift-card", (req, reply) => showGiftCard(req, reply, chosenOf(queryOf(req))));

  // The review step's form: the quote is made here, and the review shows it.
  app.post("/checkout/review", async (req, reply) => {
    const chosen = chosenOf(formOf(req));
    const email = await writer(req, reply, `/checkout/gift-card${chosenQuery(chosen)}`);
    if (!email) return reply;
    if (!chosen.address || !chosen.shipping) return ui.go(req, reply, `/checkout/address${chosenQuery(chosen)}`);
    const done = await attempt(() => checkout.quoteOrder(ws(req), email, { addressId: chosen.address as string, shippingMethod: chosen.shipping as MarketShippingId, giftCardCode: chosen.giftCard, useStoreCredit: chosen.credit || undefined }));
    if (done.ok) return ui.go(req, reply, `/checkout/review${query({ quote: done.value.quoteId })}`);
    return showGiftCard(req, reply, chosen, { error: done.error, code: done.code, status: done.status });
  });

  /** A quote held for the signed-in shopper, for the review and payment steps; null after saying it is no longer held. */
  async function held(req: FastifyRequest, reply: FastifyReply, ctx: PageCtx & { user: { email: string } }, quoteId: string) {
    const q = await attempt(() => checkout.peekOrderQuote(ws(req), ctx.user.email, quoteId));
    if (q.ok) return q.value;
    await ui.send(req, reply, { ctx, title: "That price is no longer held", kind: KIND.checkout, main: notHeld(ctx, { title: "That price is no longer held", message: q.error, code: q.code }), ...flow, status: q.status });
    return null;
  }

  app.get("/checkout/review", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    const quote = await held(req, reply, ctx, one(queryOf(req).quote) ?? "");
    if (!quote) return reply;
    const images = imagesOf(await catalog.shelf(ws(req)));
    return ui.send(req, reply, { ctx, title: "Checkout: review your order", kind: KIND.checkout, main: reviewStep(ctx, { quote, images }), ...flow });
  });

  async function showPayment(req: FastifyRequest, reply: FastifyReply, quoteId: string, said: { error?: string; code?: string; method?: string; status?: number } = {}) {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    const quote = await held(req, reply, ctx, quoteId);
    if (!quote) return reply;
    const [methods, shelf] = [await payments.listMethods(ws(req), ctx.user.email), await catalog.shelf(ws(req))];
    const main = paymentStep(ctx, { quote, images: imagesOf(shelf), methods, error: said.error, errorCode: said.code, chosenMethod: said.method });
    return ui.send(req, reply, { ctx, title: "Checkout: payment", kind: KIND.checkout, main, ...flow, ...(said.status ? { status: said.status } : {}) });
  }
  app.get("/checkout/payment", (req, reply) => showPayment(req, reply, one(queryOf(req).quote) ?? ""));

  app.post("/checkout/place", async (req, reply) => {
    const f = formOf(req);
    const quoteId = one(f.quote) ?? "";
    const email = await writer(req, reply, `/checkout/payment${query({ quote: quoteId })}`);
    if (!email) return reply;
    // Nothing to pay by card still names a way to pay, as the tool does; the order charges nothing to it.
    const payment = paymentOf(f) ?? (one(f.method) === undefined ? ({ id: "none" } as ChargeWith) : null);
    if (!payment) return showPayment(req, reply, quoteId, { error: "Check the card details: the number, the expiry month and year, and the security code.", code: "BAD_CARD", method: "new", status: 422 });
    const done = await attempt(() => checkout.placeOrder(ws(req), email, quoteId, payment));
    if (done.ok) return ui.go(req, reply, `/orders/${encodeURIComponent(done.value.id)}/confirmed`);
    if (NOT_HELD.test(done.code)) {
      const ctx = await ui.ctx(req);
      return ui.send(req, reply, { ctx, title: "The order was not placed", kind: KIND.checkout, main: notHeld(ctx, { title: "The order was not placed", message: done.error, code: done.code }), ...flow, status: done.status });
    }
    return showPayment(req, reply, quoteId, { error: `${done.error}${done.code === "TRY_AGAIN" ? " Nothing was charged: place the order again." : ""}`, code: done.code, method: one(f.method), status: done.status });
  });

  app.get<{ Params: { id: string } }>("/orders/:id/confirmed", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    const order = await orders.getOrder(ws(req), ctx.user.email, req.params.id);
    if (!order) return ui.send(req, reply, { ctx, title: "Not found", kind: KIND.help, main: notFoundPage(ctx, "That order"), status: 404 });
    const [methods, shelf] = [await payments.listMethods(ws(req), ctx.user.email), await catalog.shelf(ws(req))];
    const paidWith = methods.find((m) => m.id === order.paymentMethodId)?.label ?? null;
    return ui.send(req, reply, { ctx, title: `Order ${order.id} placed`, kind: KIND.order, main: confirmationPage(ctx, { order, images: imagesOf(shelf), paidWith }) });
  });
}
