import { MARKET_DELIVERY_CITIES, MARKET_RETURNS, MARKET_WAREHOUSE_CITY, type MarketAddress, type MarketOrder, type MarketOrderLine, type MarketShippingOption } from "@benchme/scenarios";
import type { PaymentMethod } from "@benchme/site-kit";
import { button, cardFields, check, choiceCards, date, definitions, emptyState, esc, field, flowLayout, href, icon, notice, panel, plural, query, secureLine, select, stepper, type Choice, type Html, type PageCtx } from "@benchme/site-ui";
import type { GiftCardView } from "../../db/account-repo.js";
import type { CartView } from "../../db/cart.js";
import type { VariantView } from "../../db/catalog-repo.js";
import type { OrderQuoteView } from "../../db/checkout-repo.js";
import { ADDRESS_KIND, addressLines, helpHref, hidden, lineRow, sum, totals, type TotalsLine } from "../parts.js";

/** What the shopper has chosen so far, carried from step to step in the address. */
export interface Chosen {
  address?: string | undefined;
  shipping?: string | undefined;
  giftCard?: string | undefined;
  credit?: boolean | undefined;
}
export const chosenQuery = (c: Chosen): string => query({ address: c.address, shipping: c.shipping, giftCard: c.giftCard, credit: c.credit ? 1 : undefined });

const STEPS = ["Address", "Shipping", "Gift card", "Review", "Payment"] as const;
const PATHS = ["/checkout/address", "/checkout/shipping", "/checkout/gift-card", "/checkout/review", "/checkout/payment"] as const;

function steps(ctx: PageCtx, current: number, c: Chosen, quoteId?: string): Html {
  return stepper({
    label: "Checkout steps",
    current,
    steps: STEPS.map((label, i) => {
      if (i >= current) return { label };
      // A step behind the quote is opened with what was chosen; the review, with the quote itself.
      return { label, href: href(ctx.prefix, `${PATHS[i]}${i === 3 && quoteId ? query({ quote: quoteId }) : chosenQuery(c)}`) };
    }),
  });
}

type Images = ReadonlyMap<string, VariantView>;
const imageOf = (images: Images, variantId: string): string | undefined => images.get(variantId)?.image;

/** The summary beside the steps before there is a quote: the basket, and what has been chosen for it. */
/**
 * The summary rail in a <details>: open beside the form on a wide screen; on a phone, where it comes first, a line
 * with the total that opens it (the store's script folds it there; with scripts off it stays open, long but whole).
 */
const foldable = (amount: number, attrs: string, body: Html): Html =>
  `<details class="hd-rail" open data-ui="hd-rail"${attrs}><summary class="hd-rail__toggle"><span>${icon("bag", "icon icon--sm")}Order summary</span><strong>${esc(sum(amount))}</strong></summary>${body}</details>`;

function basketRail(ctx: PageCtx, cart: CartView, images: Images, rows: { label: string; value: string }[]): Html {
  const lines: TotalsLine[] = [{ label: `Subtotal (${plural(cart.itemCount, "item")})`, amount: cart.subtotal }, ...(cart.promo && cart.discount > 0 ? [{ label: `Promo code ${cart.promo.code}`, amount: -cart.discount, kind: "discount" as const }] : [])];
  return foldable(cart.itemsTotal, "", `<aside class="summary hd-summary" aria-label="Your order"><h2 class="summary__title">Your order</h2>
<ul class="hd-lines">${cart.items.map((i) => lineRow(ctx, i, { image: imageOf(images, i.variantId), note: i.availability === "back-order" && i.backOrderShipsOn ? `Back-order: ships ${date(i.backOrderShipsOn)}` : undefined })).join("")}</ul>
${rows.length ? `<dl class="summary__rows">${rows.map((r) => `<div><dt>${esc(r.label)}</dt><dd>${esc(r.value)}</dd></div>`).join("")}</dl>` : ""}
${totals({ lines, total: { label: "Items", amount: cart.itemsTotal }, footnote: "Shipping and sales tax are added on the review step, before anything is paid." })}
<p class="hd-summary__edit"><a href="${esc(href(ctx.prefix, "/basket"))}">Edit basket</a></p></aside>`);
}

/** A quote's price as lines that add up: items, discount, shipping, tax, the total; then the gift card, the credit and what is left for a card. */
export function quoteTotals(q: Pick<OrderQuoteView, "items" | "subtotal" | "discount" | "promoCode" | "shipping" | "shippingLabel" | "tax" | "taxRate" | "total" | "giftCardCode" | "giftCardApplied" | "storeCreditApplied" | "amountDue"> & { address: { city: string } }): Html {
  const units = q.items.reduce((n, l) => n + l.qty, 0);
  const lines: TotalsLine[] = [
    { label: `Items (${units})`, amount: q.subtotal },
    ...(q.discount > 0 ? [{ label: q.promoCode ? `Promo code ${q.promoCode}` : "Discount", amount: -q.discount, kind: "discount" as const }] : []),
    { label: q.shippingLabel, amount: q.shipping, ...(q.shipping === 0 ? { words: "Free" } : {}) },
    { label: `Sales tax, ${q.address.city}`, amount: q.tax, note: q.taxRate > 0 ? `${q.taxRate}% of the items after any discount` : "No sales tax there" },
  ];
  const payments: TotalsLine[] = [
    ...(q.giftCardApplied > 0 ? [{ label: `Gift card ${q.giftCardCode ?? ""}`.trim(), amount: -q.giftCardApplied, kind: "payment" as const }] : []),
    ...(q.storeCreditApplied > 0 ? [{ label: "Store credit", amount: -q.storeCreditApplied, kind: "payment" as const }] : []),
  ];
  return totals({ lines, total: { label: "Order total", amount: q.total }, payments, due: { label: "To pay by card", amount: q.amountDue } });
}

function quoteRail(ctx: PageCtx, q: OrderQuoteView, images: Images): Html {
  return foldable(q.total, "", `<aside class="summary hd-summary" aria-label="Your order" data-quote-id="${esc(q.quoteId)}"><h2 class="summary__title">Your order</h2>
<ul class="hd-lines">${q.items.map((l) => lineRow(ctx, l, { image: imageOf(images, l.variantId) })).join("")}</ul>
<dl class="summary__rows"><div><dt>Deliver to</dt><dd>${esc(`${q.address.recipient}, ${q.address.city}`)}</dd></div><div><dt>${esc(q.shippingLabel)}</dt><dd>Arrives by ${esc(date(q.estimatedDelivery, "short"))}</dd></div></dl>
${quoteTotals(q)}</aside>`);
}

export interface AddressStep {
  cart: CartView;
  images: Images;
  addresses: readonly MarketAddress[];
  chosen: Chosen;
  /** What was typed for a new address that was refused, to show again. */
  typed?: Record<string, string | undefined> | undefined;
  error?: string | undefined;
}

/**
 * The fields of an address, as every form of the store takes them. `when-chosen` for the fields under "a new address"
 * beside saved ones: never `required` in the markup (a browser would refuse the form for a hidden, empty field), and
 * required by the kit's choices script only while that choice is chosen; the server says what an address lacks.
 */
export function addressFields(v: Record<string, string | undefined> = {}, need: "always" | "when-chosen" = "always"): Html {
  const req = need === "always" ? { required: true } : { requiredWhenChosen: true };
  return `${field({ label: "Label", name: "label", value: v.label, placeholder: "Home, Work …", ...req, width: "half" })}${field({ label: "Recipient", name: "recipient", value: v.recipient, autocomplete: "name", ...req, width: "half" })}
${field({ label: "Street and number, or the parcel locker", name: "line1", value: v.line1, autocomplete: "address-line1", ...req })}
${select({ label: "City", name: "city", value: v.city, width: "third", options: MARKET_DELIVERY_CITIES.map((c) => ({ value: c, label: c })) })}${field({ label: "Postcode", name: "postcode", value: v.postcode, autocomplete: "postal-code", ...req, width: "third" })}${select({ label: "Kind of address", name: "kind", value: v.kind ?? "home", width: "third", options: Object.entries(ADDRESS_KIND).map(([value, label]) => ({ value, label })) })}`;
}

export function addressStep(ctx: PageCtx, d: AddressStep): Html {
  const adding = d.typed !== undefined || d.addresses.length === 0;
  const picked = adding ? "new" : (d.chosen.address ?? d.addresses.find((a) => a.isDefault)?.id ?? d.addresses[0]?.id);
  const choices: Choice[] = [
    ...d.addresses.map((a) => ({ value: a.id, title: a.label, detail: [addressLines(a).join(", "), ADDRESS_KIND[a.kind] ?? a.kind], checked: picked === a.id, ...(a.isDefault ? { badge: "Default" } : {}) })),
    // Beside saved addresses the new one's fields are required only while it is chosen (`addressFields`, when-chosen).
    { value: "new", title: "A new address", detail: ["It is saved to your account."], checked: picked === "new", reveal: `<div class="form form--grid hd-address-form"${d.addresses.length ? " data-optional" : ""}>${addressFields(d.typed, d.addresses.length ? "when-chosen" : "always")}</div>` },
  ];
  const main = `${d.error ? notice({ tone: "error", title: "That address was not saved", body: `<p>${esc(d.error)}</p>` }) : ""}
<form class="hd-step" method="post" action="${esc(href(ctx.prefix, "/checkout/address"))}">${panel({ title: "Where is it going?", intro: `We deliver to ${MARKET_DELIVERY_CITIES.slice(0, -1).join(", ")} and ${MARKET_DELIVERY_CITIES.at(-1)}.`, body: choiceCards({ legend: "Delivery address", name: "address", choices, hideLegend: true }) })}
<div class="hd-step__actions">${button({ label: "Continue to shipping", size: "lg" })}<a class="link" href="${esc(href(ctx.prefix, "/basket"))}">Back to basket</a></div></form>`;
  return flowLayout({ stepper: steps(ctx, 0, d.chosen), title: "Checkout", main, rail: basketRail(ctx, d.cart, d.images, []) });
}

export interface ShippingStep {
  cart: CartView;
  images: Images;
  address: MarketAddress;
  options: readonly MarketShippingOption[];
  chosen: Chosen;
  error?: string | undefined;
}

export function shippingStep(ctx: PageCtx, d: ShippingStep): Html {
  const firstOpen = d.options.find((o) => o.available)?.id;
  const picked = d.options.find((o) => o.id === d.chosen.shipping && o.available)?.id ?? firstOpen;
  const window = (o: MarketShippingOption) => (o.earliestDelivery === o.estimatedDelivery ? `Arrives ${date(o.estimatedDelivery, "full")}` : `Arrives ${date(o.earliestDelivery, "short")} to ${date(o.estimatedDelivery, "full")}`);
  const choices: Choice[] = d.options.map((o) => ({
    value: o.id,
    title: o.label,
    detail: o.available ? [window(o), `Leaves our warehouse ${date(o.shipsOn, "short")}`] : [`Not available for this order: ${o.reason?.message ?? "it cannot ship this way"}.`],
    aside: o.price === 0 ? "Free" : sum(o.price),
    checked: picked === o.id,
    disabled: !o.available,
  }));
  const back = d.cart.items.some((i) => i.availability === "back-order");
  const main = `${d.error ? notice({ tone: "error", body: `<p>${esc(d.error)}</p>` }) : ""}
<form class="hd-step" method="get" action="${esc(href(ctx.prefix, "/checkout/gift-card"))}">${hidden("address", d.address.id)}${d.chosen.giftCard ? hidden("giftCard", d.chosen.giftCard) : ""}${d.chosen.credit ? hidden("credit", "1") : ""}
${panel({ title: "How should it ship?", intro: `To ${d.address.recipient}, ${d.address.line1}, ${d.address.city}${d.address.kind === "locker" ? " (a parcel locker)" : ""}.`, aside: `<a class="link" href="${esc(href(ctx.prefix, `/checkout/address${chosenQuery(d.chosen)}`))}">Change</a>`, body: `${choiceCards({ legend: "Shipping", name: "shipping", choices, hideLegend: true })}${back ? notice({ tone: "info", body: "<p>Something in your basket is on back-order. An order ships whole, so the dates above wait for it.</p>" }) : ""}<p class="hd-step__hint">Delivery dates are for an order placed now. <a href="${esc(helpHref(ctx, "shipping"))}">Shipping and delivery</a></p>` })}
<div class="hd-step__actions">${button({ label: "Continue", size: "lg", disabled: !firstOpen })}<a class="link" href="${esc(href(ctx.prefix, `/checkout/address${chosenQuery(d.chosen)}`))}">Back</a></div></form>`;
  return flowLayout({ stepper: steps(ctx, 1, d.chosen), title: "Shipping", main, rail: basketRail(ctx, d.cart, d.images, [{ label: "Deliver to", value: `${d.address.label}: ${d.address.city}` }]) });
}

export interface GiftCardStep {
  cart: CartView;
  images: Images;
  address: MarketAddress;
  shippingLabel: string;
  chosen: Chosen;
  /** The gift cards sent to this account, with what each has left. */
  cards: readonly GiftCardView[];
  credit: number;
  /** The card whose code is in the box, when it was looked up: its balance, or that there is no such card. */
  checked?: { code: string; card: GiftCardView | null } | undefined;
  error?: string | undefined;
  errorCode?: string | undefined;
}

export function giftCardStep(ctx: PageCtx, d: GiftCardStep): Html {
  const here = (extra: Record<string, string | number | undefined>) => href(ctx.prefix, `/checkout/gift-card${query({ address: d.chosen.address, shipping: d.chosen.shipping, credit: d.chosen.credit ? 1 : undefined, ...extra })}`);
  const own = d.cards.length
    ? `<div class="hd-own-cards"><p class="hd-own-cards__title">Gift cards sent to your account</p><ul>${d.cards.map((c) => `<li><span class="hd-code">${esc(c.code)}</span><span>${esc(sum(c.balance))} left</span>${c.balance > 0 ? `<a class="link" href="${esc(here({ giftCard: c.code }))}">Use this card</a>` : '<span class="hd-own-cards__spent">Spent</span>'}</li>`).join("")}</ul></div>`
    : "";
  const looked = d.checked ? (d.checked.card ? notice({ tone: d.checked.card.balance > 0 ? "ok" : "warn", body: `<p><strong>${esc(d.checked.card.code)}</strong> has ${esc(sum(d.checked.card.balance))} left${d.checked.card.balance > 0 ? ". It pays as much of the order as it can." : ": there is nothing on it to spend."}</p>` }) : notice({ tone: "error", body: `<p>${esc(d.checked.code)} is not one of our gift card codes.</p>` })) : "";
  const main = `${d.error ? `<div data-refused="${esc(d.errorCode ?? "")}">${notice({ tone: "error", title: "That could not be priced", body: `<p>${esc(d.error)}</p>` })}</div>` : ""}
<form class="hd-step" method="post" action="${esc(href(ctx.prefix, "/checkout/review"))}">${hidden("address", d.chosen.address ?? "")}${hidden("shipping", d.chosen.shipping ?? "")}
${panel({
  title: "Gift card",
  intro: "One gift card per order. It pays after any promo code, and what it does not cover goes on your card.",
  body: `<div class="hd-giftcard">${field({ label: "Gift card code", name: "giftCard", value: d.chosen.giftCard, placeholder: "HALD-XXXX-XXXX", attrs: { autocapitalize: "characters", autocomplete: "off" } })}<button class="btn btn--secondary" type="submit" formmethod="get" formaction="${esc(href(ctx.prefix, "/checkout/gift-card"))}" name="check" value="1">Check balance</button></div>${looked}${own}`,
})}
${panel({
  title: "Store credit",
  intro: "Credit from a return you took as credit. It pays after a gift card and before your card.",
  body: d.credit > 0 ? check({ label: `Use my store credit: ${sum(d.credit)} available`, name: "credit", value: "1", checked: d.chosen.credit === true }) : '<p class="hd-step__hint">You have no store credit on this account.</p>',
})}
<div class="hd-step__actions">${button({ label: "Review your order", size: "lg" })}<a class="link" href="${esc(href(ctx.prefix, `/checkout/shipping${chosenQuery(d.chosen)}`))}">Back</a></div>
<p class="hd-step__hint">Nothing to add? Go straight on. <a href="${esc(helpHref(ctx, "gift-cards"))}">Gift cards and store credit</a></p></form>`;
  return flowLayout({ stepper: steps(ctx, 2, d.chosen), title: "Gift card and store credit", main, rail: basketRail(ctx, d.cart, d.images, [{ label: "Deliver to", value: `${d.address.label}: ${d.address.city}` }, { label: "Shipping", value: d.shippingLabel }]) });
}

const itemTable = (ctx: PageCtx, lines: readonly MarketOrderLine[], images: Images): Html => `<ul class="hd-lines hd-lines--wide">${lines.map((l) => lineRow(ctx, l, { image: imageOf(images, l.variantId), note: `${sum(l.unitPrice)} each` })).join("")}</ul>`;

const chosenOf = (q: OrderQuoteView): Chosen => ({ address: q.address.id, shipping: q.shippingMethod, giftCard: q.giftCardCode ?? undefined, credit: q.storeCreditApplied > 0 });

export function reviewStep(ctx: PageCtx, d: { quote: OrderQuoteView; images: Images }): Html {
  const q = d.quote;
  const c = chosenOf(q);
  const edit = (path: string) => `<a class="link" href="${esc(href(ctx.prefix, `${path}${chosenQuery(c)}`))}">Change</a>`;
  const main = `<div class="hd-step" data-quote-id="${esc(q.quoteId)}" data-total="${q.total.toFixed(2)}" data-due="${q.amountDue.toFixed(2)}">
${panel({ title: "Delivery", aside: edit("/checkout/address"), body: definitions([{ label: "Deliver to", value: addressLines(q.address).join(", ") }, { label: "Shipping", value: `${q.shippingLabel}: leaves our warehouse ${date(q.shipsOn, "short")}` }, { label: "Arrives by", value: date(q.estimatedDelivery, "full") }]) })}
${panel({ title: "Items", aside: `<a class="link" href="${esc(href(ctx.prefix, "/basket"))}">Edit basket</a>`, body: itemTable(ctx, q.items, d.images) })}
${panel({ title: "Price", intro: "This is the price of your order. It is held for 15 minutes, and placing the order charges exactly this.", body: quoteTotals(q) })}
${panel({ title: "Terms of this order", body: `<ul class="hd-termlist">${q.terms.map((t) => `<li>${icon("check", "icon icon--sm")}<span>${esc(t)}</span></li>`).join("")}</ul>` })}
<div class="hd-step__actions">${button({ label: "Continue to payment", size: "lg", href: href(ctx.prefix, `/checkout/payment${query({ quote: q.quoteId })}`) })}<a class="link" href="${esc(href(ctx.prefix, `/checkout/gift-card${chosenQuery(c)}`))}">Back</a></div></div>`;
  return flowLayout({ stepper: steps(ctx, 3, c, q.quoteId), title: "Review your order", intro: "Check where it is going, what is in it and what it comes to. Nothing is charged yet.", main, rail: quoteRail(ctx, q, d.images) });
}

export function paymentStep(ctx: PageCtx, d: { quote: OrderQuoteView; images: Images; methods: readonly PaymentMethod[]; error?: string | undefined; errorCode?: string | undefined; chosenMethod?: string | undefined }): Html {
  const q = d.quote;
  const c = chosenOf(q);
  const picked = d.chosenMethod ?? d.methods[0]?.id ?? "new";
  const choices: Choice[] = [
    ...d.methods.map((m, i) => ({ value: m.id, title: m.label, detail: [`Expires ${String(m.expMonth).padStart(2, "0")}/${m.expYear}`], checked: picked === m.id, ...(i === 0 ? { badge: "First on your account" } : {}) })),
    { value: "new", title: "Another card", detail: ["Typed in for this order only. It is not saved."], checked: picked === "new", reveal: cardFields() },
  ];
  const free = q.amountDue === 0;
  const body = free
    ? notice({ tone: "ok", title: "Nothing to pay by card", body: `<p>${esc(q.giftCardApplied > 0 && q.storeCreditApplied > 0 ? "Your gift card and store credit cover" : q.giftCardApplied > 0 ? "Your gift card covers" : "Your store credit covers")} the whole order.</p>` })
    : choiceCards({ legend: "Pay with", name: "method", choices, hideLegend: true });
  const main = `${d.error ? `<div data-refused="${esc(d.errorCode ?? "")}">${notice({ tone: "error", title: "The order was not placed", body: `<p>${esc(d.error)}</p><p>Nothing was charged. Choose another way to pay, or try again.</p>` })}</div>` : ""}
<form class="hd-step hd-pay" method="post" action="${esc(href(ctx.prefix, "/checkout/place"))}">${hidden("quote", q.quoteId)}
${panel({ title: free ? "Payment" : "How would you like to pay?", body })}
<div class="hd-step__actions">${button({ label: free ? "Place order" : `Pay ${sum(q.amountDue)} and place order`, size: "lg", icon: "lock" })}<a class="link" href="${esc(href(ctx.prefix, `/checkout/review${query({ quote: q.quoteId })}`))}">Back to review</a></div>
${secureLine("Payments are encrypted. By placing the order you accept the terms shown on the review step.")}</form>`;
  return flowLayout({ stepper: steps(ctx, 4, c, q.quoteId), title: "Payment", main, rail: quoteRail(ctx, q, d.images) });
}

/** The checkout of an empty basket: nothing to pay for yet, and the way back to the shop. */
export function emptyCheckout(ctx: PageCtx): Html {
  return `<div class="container hd-page hd-page--narrow"><header class="hd-page__head"><h1 class="hd-page__title">Checkout</h1></header>${emptyState({
    icon: "bag",
    title: "Your basket is empty",
    text: "There is nothing to check out yet. Add something to your basket and come back here to choose where it goes and how it ships.",
    action: `<div class="hd-empty__actions">${button({ label: "Shop headphones", href: href(ctx.prefix, "/collections/headphones") })}${button({ label: "Your basket", href: href(ctx.prefix, "/basket"), variant: "secondary" })}</div>`,
  })}</div>`;
}

/** A quote that can no longer be placed (used, out of date, or overtaken by the shelf): said plainly, with the way back. */
export function notHeld(ctx: PageCtx, o: { title: string; message: string; code: string }): Html {
  return `<div class="container hd-page hd-page--narrow" data-refused="${esc(o.code)}"><header class="hd-page__head"><h1 class="hd-page__title">${esc(o.title)}</h1></header>${notice({ tone: "warn", body: `<p>${esc(o.message)}</p><p>Nothing was charged.</p>` })}
<div class="hd-step__actions">${button({ label: "Start checkout again", href: href(ctx.prefix, "/checkout") })}${button({ label: "Back to basket", href: href(ctx.prefix, "/basket"), variant: "secondary" })}</div></div>`;
}

export function confirmationPage(ctx: PageCtx, d: { order: MarketOrder; images: Images; paidWith: string | null }): Html {
  const o = d.order;
  const first = ctx.user?.name.split(" ")[0] ?? "";
  const lines: TotalsLine[] = [
    { label: `Items (${o.lines.reduce((n, l) => n + l.qty, 0)})`, amount: o.subtotal },
    ...(o.discount > 0 ? [{ label: o.promoCode ? `Promo code ${o.promoCode}` : "Discount", amount: -o.discount, kind: "discount" as const }] : []),
    { label: "Shipping", amount: o.shipping, ...(o.shipping === 0 ? { words: "Free" } : {}) },
    { label: "Sales tax", amount: o.tax },
  ];
  const payments: TotalsLine[] = [...(o.giftCardApplied > 0 ? [{ label: `Gift card ${o.giftCardCode ?? ""}`.trim(), amount: -o.giftCardApplied, kind: "payment" as const }] : []), ...(o.storeCreditApplied > 0 ? [{ label: "Store credit", amount: -o.storeCreditApplied, kind: "payment" as const }] : [])];
  return `<div class="container hd-confirm" data-order-id="${esc(o.id)}" data-total="${o.total.toFixed(2)}" data-paid="${o.paid.toFixed(2)}">
<header class="hd-confirm__head"><span class="hd-confirm__mark">${icon("check")}</span><p class="hd-eyebrow">Order placed</p><h1 class="hd-confirm__title">Thank you${first ? `, ${esc(first)}` : ""}.</h1>
<p class="hd-confirm__text">Order <strong>${esc(o.id)}</strong> is in. It leaves our warehouse soon and should arrive by <strong>${esc(date(o.estimatedDelivery, "full"))}</strong>.</p>
<div class="hd-confirm__actions">${button({ label: "View your order", href: href(ctx.prefix, `/orders/${encodeURIComponent(o.id)}`) })}${button({ label: "Keep shopping", href: href(ctx.prefix, "/collections/all"), variant: "secondary" })}</div></header>
<div class="hd-confirm__grid"><div class="hd-confirm__main">${panel({ title: "What you ordered", body: itemTable(ctx, o.lines, d.images) })}
${panel({
  title: "What happens next",
  body: `<ol class="hd-next"><li><strong>We pack it</strong><span>It leaves our warehouse in ${esc(MARKET_WAREHOUSE_CITY)} on the day the checkout showed you.</span></li>
<li><strong>You can still change your mind</strong><span>Until it ships, cancel it or change where it goes, how it ships, or a colour or size, from <a href="${esc(href(ctx.prefix, `/orders/${encodeURIComponent(o.id)}`))}">the order</a>.</span></li>
<li><strong>It ships, with tracking</strong><span>The tracking number appears on the order as soon as the carrier has it.</span></li>
<li><strong>${MARKET_RETURNS.windowDays} days to be sure</strong><span>Not right? Send it back within ${MARKET_RETURNS.windowDays} days of delivery; the label is on us.</span></li></ol>`,
})}</div>
<div class="hd-confirm__side">${panel({ title: "Delivery", body: definitions([{ label: "Deliver to", value: addressLines(o.address).join(", ") }, { label: "Arrives by", value: date(o.estimatedDelivery, "full") }]) })}
${panel({ title: "Paid", body: `${totals({ lines, total: { label: "Order total", amount: o.total }, payments, due: { label: d.paidWith ? `Charged to ${d.paidWith}` : "Charged to your card", amount: o.paid } })}` })}</div></div>
<p class="hd-confirm__note">A question about it? Read <a href="${esc(helpHref(ctx, "orders"))}">how orders work</a>, or <a href="${esc(helpHref(ctx, "contact"))}">contact us</a>: we answer the phone ourselves.</p></div>`;
}
