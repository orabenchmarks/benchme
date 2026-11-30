import { MARKET_MAX_QTY, MARKET_SHIPPING, type MarketProduct } from "@benchme/scenarios";
import { button, date, emptyState, esc, field, href, icon, notice, plural, secureLine, type Html, type PageCtx } from "@benchme/site-ui";
import type { CartItemView, CartView } from "../../db/cart.js";
import type { Shelf, VariantView } from "../../db/catalog-repo.js";
import { collectionHref, helpHref, hidden, img, price, productHref, stockNote, stockWords, sum, totals, typeLine, variantWords } from "../parts.js";

export interface Suggestion {
  product: MarketProduct;
  /** The variant the "Add" button adds: the first on the shelf. */
  variant: VariantView;
  /** Why it is offered: "Fits Drift Wireless Headphones". */
  why: string;
}

export interface BasketData {
  cart: CartView;
  shelf: Shelf;
  suggestions: readonly Suggestion[];
  /** Why the last change to the basket was not made, and its reason code. */
  error?: string | undefined;
  errorCode?: string | undefined;
  /** Why the code just typed was refused: the code typed, the refusal's reason code, and its words. */
  promoError?: { code: string; reason: string; message: string } | undefined;
}

/**
 * What to offer beside a basket, never added for the shopper: accessories made for what is in it and not in it
 * already, the most reviewed first; with nothing in it that takes an accessory, the range's most reviewed spares.
 */
export function suggestionsFor(cart: CartView, shelf: Shelf, max = 3): Suggestion[] {
  const held = new Set(cart.items.map((i) => i.productId));
  const onShelf = (p: MarketProduct) => shelf.variants.find((v) => v.productId === p.id && (v.availability === "in-stock" || v.availability === "low"));
  const accessories = shelf.products.filter((p) => p.category === "accessories" && !held.has(p.id));
  const picks: Suggestion[] = [];
  const take = (p: MarketProduct, why: string) => {
    const variant = onShelf(p);
    if (variant && !picks.some((x) => x.product.id === p.id)) picks.push({ product: p, variant, why });
  };
  const byReviews = (a: MarketProduct, b: MarketProduct) => b.reviewCount - a.reviewCount || a.id.localeCompare(b.id);
  // What is made for a few models comes before what fits nearly everything, and each thing in the basket gets its
  // turn, so a basket of two models is offered something for both.
  for (const narrow of [true, false]) {
    for (const round of [0, 1, 2]) {
      for (const item of cart.items) {
        const pick = accessories.filter((a) => a.fits.includes(item.productId) && a.fits.length <= 8 === narrow).sort(byReviews)[round];
        if (pick) take(pick, `Fits ${item.name}`);
      }
    }
  }
  if (picks.length === 0) for (const p of [...accessories].sort(byReviews).slice(0, max)) take(p, typeLine(p));
  return picks.slice(0, max);
}

function line(ctx: PageCtx, i: CartItemView, shelf: Shelf): Html {
  const product = shelf.products.find((p) => p.id === i.productId);
  const at = (path: string) => href(ctx.prefix, `/basket/items/${encodeURIComponent(i.variantId)}${path}`);
  const link = product ? productHref(ctx, product.slug, i.variantId) : "#";
  const id = `qty-${i.variantId}`;
  const stock = i.availability === "in-stock" ? "" : `<p class="hd-cart__stock">${stockNote(i.availability, i.availability === "back-order" && i.backOrderShipsOn ? `Back-order: ships ${date(i.backOrderShipsOn)}` : i.availability === "low" ? "Low stock" : stockWords({ stock: 0, backOrderShipsOn: i.backOrderShipsOn, availability: i.availability }))}</p>`;
  return `<li class="hd-cart__line" data-variant-id="${esc(i.variantId)}" data-qty="${i.qty}"><a class="hd-cart__media" href="${esc(link)}">${img(ctx, i.image, "")}</a>
<div class="hd-cart__text"><a class="hd-cart__name" href="${esc(link)}">${esc(i.name)}</a>${variantWords(i) ? `<p class="hd-cart__meta">${esc(variantWords(i))}</p>` : ""}<p class="hd-cart__unit">${esc(price(i.unitPrice))} each</p>${stock}</div>
<form class="hd-cart__qty" method="post" action="${esc(at(""))}" data-ui="hd-qty"><div class="counter hd-qty" data-ui="counter"><label class="visually-hidden" for="${esc(id)}">Quantity of ${esc(i.name)}</label><span class="counter__control"><input class="counter__input" id="${esc(id)}" name="qty" type="number" value="${i.qty}" min="1" max="${MARKET_MAX_QTY}" inputmode="numeric"></span></div><button class="btn btn--secondary btn--sm hd-cart__update" type="submit">Update</button></form>
<p class="hd-cart__total" data-line-total="${i.lineTotal.toFixed(2)}">${esc(sum(i.lineTotal))}</p>
<form class="hd-cart__remove" method="post" action="${esc(at("/remove"))}"><button class="hd-linkbtn" type="submit" aria-label="Remove ${esc(i.name)}">${icon("trash", "icon icon--sm")}<span>Remove</span></button></form></li>`;
}

function promo(ctx: PageCtx, d: BasketData): Html {
  const p = d.cart.promo;
  const at = (path: string) => href(ctx.prefix, `/basket/promo${path}`);
  if (p) {
    const state = p.applies
      ? `<div class="hd-promo__applied" data-promo="${esc(p.code)}" data-applies="true">${icon("tag", "icon icon--sm")}<div><p class="hd-promo__code">${esc(p.code)}</p><p class="hd-promo__what">${esc(p.description)}${p.freeShipping ? ": standard shipping is free" : ""}</p></div></div>`
      : `<div data-promo="${esc(p.code)}" data-applies="false">${notice({ tone: "warn", title: `${p.code} is not taking anything off`, body: `<p>${esc(p.reason ? `${p.reason.message[0]?.toUpperCase() ?? ""}${p.reason.message.slice(1)}.` : "It does not apply to what is in the basket.")}</p>` })}</div>`;
    return `<div class="hd-promo">${state}<form method="post" action="${esc(at("/remove"))}"><button class="hd-linkbtn" type="submit">Remove code</button></form></div>`;
  }
  return `<div class="hd-promo"><form class="hd-promo__form" method="post" action="${esc(at(""))}">${field({ label: "Promo code", name: "code", value: d.promoError?.code, placeholder: "Enter a code", required: true, attrs: { autocapitalize: "characters", autocomplete: "off" } })}${button({ label: "Apply", variant: "secondary" })}</form>
${d.promoError ? `<div data-refused="${esc(d.promoError.reason)}" data-promo-code="${esc(d.promoError.code)}">${notice({ tone: "error", title: "That code was not applied", body: `<p>${esc(d.promoError.message)}</p>` })}</div>` : ""}<p class="hd-promo__hint">One code per order. <a href="${esc(helpHref(ctx, "promotions"))}">How promo codes work</a></p></div>`;
}

function upsell(ctx: PageCtx, d: BasketData): Html {
  if (d.suggestions.length === 0) return "";
  const card = (s: Suggestion) => `<li class="hd-upsell__item"><a class="hd-upsell__media" href="${esc(productHref(ctx, s.product.slug))}">${img(ctx, s.variant.image, "")}</a>
<div class="hd-upsell__text"><a class="hd-upsell__name" href="${esc(productHref(ctx, s.product.slug))}">${esc(s.product.name)}</a><p class="hd-upsell__why">${esc(s.why)}${variantWords(s.variant) ? ` · ${esc(variantWords(s.variant))}` : ""}</p><p class="hd-upsell__price">${esc(price(s.variant.price))}</p></div>
<form method="post" action="${esc(href(ctx.prefix, "/basket/items"))}">${hidden("variantId", s.variant.id)}${hidden("qty", "1")}${hidden("product", s.product.slug)}${button({ label: "Add", variant: "secondary", size: "sm", icon: "plus", attrs: { "aria-label": `Add ${s.product.name} to your basket` } })}</form></li>`;
  return `<section class="hd-upsell" aria-labelledby="upsell-title" data-section="upsell"><h2 class="hd-upsell__title" id="upsell-title">Goes with your basket</h2><ul class="hd-upsell__list">${d.suggestions.map(card).join("")}</ul></section>`;
}

/** The basket of someone who is not signed in: there is none to show yet. */
export function basketSignedOut(ctx: PageCtx): Html {
  return `<div class="container hd-page"><header class="hd-page__head"><h1 class="hd-page__title">Your basket</h1></header>${emptyState({
    icon: "bag",
    title: "Sign in to see your basket",
    text: "Your basket is kept with your account, so it is there on any device. Sign in or create an account to start one.",
    action: `<div class="hd-empty__actions">${button({ label: "Sign in", href: href(ctx.prefix, "/login?next=%2Fbasket") })}${button({ label: "Create an account", href: href(ctx.prefix, "/signup?next=%2Fbasket"), variant: "secondary" })}</div>`,
  })}</div>`;
}

/** The basket: its lines with their quantities, the promo code, what it comes to, something that goes with it, and the way to the checkout. */
export function basketPage(ctx: PageCtx, d: BasketData): Html {
  const c = d.cart;
  if (c.items.length === 0) {
    return `<div class="container hd-page" data-basket-count="0"><header class="hd-page__head"><h1 class="hd-page__title">Your basket</h1></header>${d.error ? `<div data-refused="${esc(d.errorCode ?? "")}">${notice({ tone: "error", body: `<p>${esc(d.error)}</p>` })}</div>` : ""}${emptyState({
      icon: "bag",
      title: "Your basket is empty",
      text: "Everything we make is tuned to the same curve. Start with the headphones, or look through the whole range.",
      action: `<div class="hd-empty__actions">${button({ label: "Shop headphones", href: collectionHref(ctx, "headphones") })}${button({ label: "Shop everything", href: collectionHref(ctx, "all"), variant: "secondary" })}</div>`,
    })}</div>`;
  }
  const short = Math.max(0, Math.round((MARKET_SHIPPING.freeStandardOver - c.subtotal) * 100) / 100);
  const shippingNote = c.freeStandardShipping ? `${icon("check", "icon icon--sm")}<span>Standard shipping is free for this basket.</span>` : `${icon("truck", "icon icon--sm")}<span>Add ${esc(sum(short))} more for free standard shipping.</span>`;
  const lines = [{ label: `Subtotal (${plural(c.itemCount, "item")})`, amount: c.subtotal }, ...(c.promo && c.discount > 0 ? [{ label: `Promo code ${c.promo.code}`, amount: -c.discount, kind: "discount" as const }] : [])];
  return `<div class="container hd-page" data-basket-count="${c.itemCount}" data-subtotal="${c.subtotal.toFixed(2)}" data-discount="${c.discount.toFixed(2)}"><header class="hd-page__head"><h1 class="hd-page__title">Your basket</h1><p class="hd-page__intro">${esc(plural(c.itemCount, "item"))}</p></header>
${d.error ? `<div data-refused="${esc(d.errorCode ?? "")}">${notice({ tone: "error", title: "The basket was not changed", body: `<p>${esc(d.error)}</p>` })}</div>` : ""}
<div class="hd-basket"><div class="hd-basket__main"><ul class="hd-cart">${c.items.map((i) => line(ctx, i, d.shelf)).join("")}</ul>${upsell(ctx, d)}</div>
<aside class="summary hd-basket__summary" aria-label="Order summary"><h2 class="summary__title">Summary</h2>${promo(ctx, d)}
${totals({ lines, total: { label: "Items", amount: c.itemsTotal }, footnote: "Shipping and sales tax are worked out at checkout, for where the order is going." })}
<p class="hd-basket__ship${c.freeStandardShipping ? " hd-basket__ship--free" : ""}">${shippingNote}</p>
${button({ label: "Checkout", href: href(ctx.prefix, "/checkout"), size: "lg", block: true, icon: "lock" })}${secureLine("Secure checkout. Nothing is charged until you place the order.")}
<p class="hd-basket__more"><a href="${esc(collectionHref(ctx, "all"))}">Keep shopping</a></p></aside></div></div>`;
}
