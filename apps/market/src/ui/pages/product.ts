import { MARKET_MAX_QTY, MARKET_RETURNS, MARKET_SHIPPING, type MarketProduct, type MarketProductView } from "@benchme/scenarios";
import { breadcrumb, button, counter, date, drawer, esc, gallery, href, icon, notice, pager, plural, query, type Html, type PageCtx, type PageSlice } from "@benchme/site-ui";
import type { ReviewView, ReviewsView, Shelf } from "../../db/catalog-repo.js";
import { ARROW, CATEGORY_LABEL, badgesHtml, chipList, collectionHref, eyebrow, helpHref, img, picture, price, priceHtml, productHref, specChips, starsHtml, stockNote, stockWords, sum, swatchStyle, typeLine, variantWords } from "../parts.js";

type Variant = MarketProductView["variants"][number];

export interface ProductData {
  product: MarketProductView;
  /** The variant the page opens on: the one the address names, else the first that can be bought. */
  chosen: Variant;
  qty: number;
  reviews: ReviewsView;
  slice: PageSlice<ReviewView>;
  shelf: Shelf;
  /** Why the last thing asked of this page was not done (a quantity the shelf does not have). */
  error?: string | undefined;
  errorCode?: string | undefined;
  /** A line for someone who was sent to sign in on the way to their basket and is back. */
  welcomeBack?: boolean | undefined;
}

export const REVIEWS_PER_PAGE = 5;

const self = (ctx: PageCtx, d: ProductData, change: Record<string, string | number | undefined> = {}): string =>
  href(ctx.prefix, `/products/${encodeURIComponent(d.product.slug)}${query({ variant: d.chosen.id === defaultVariant(d.product).id ? undefined : d.chosen.id, ...change })}`);

/** The variant a product's page opens on when its address names none: the first on the shelf, else the first that can be ordered. */
export function defaultVariant(p: MarketProductView): Variant {
  return p.variants.find((v) => v.availability === "in-stock" || v.availability === "low") ?? p.variants.find((v) => v.availability !== "out") ?? (p.variants[0] as Variant);
}

function photos(ctx: PageCtx, d: ProductData, heroOf: string | undefined) {
  const p = d.product;
  const seen = new Set<string>();
  const shots: { rel: string; alt: string }[] = [];
  const add = (rel: string | undefined, alt: string) => {
    if (!rel || seen.has(rel)) return;
    seen.add(rel);
    shots.push({ rel, alt });
  };
  add(d.chosen.image, `${p.name}${d.chosen.colour ? `, ${d.chosen.colour}` : ""}`);
  for (const v of p.variants) add(v.image, `${p.name}${v.colour ? `, ${v.colour}` : ""}`);
  add(p.image, p.name);
  for (const c of p.contents) add(d.shelf.products.find((x) => x.id === c.productId)?.image, c.name);
  add(heroOf, `${CATEGORY_LABEL[p.category] ?? "Halden"} in use`);
  // With few photographs, the first is shown again close up, as detail shots are.
  const details = shots.length < 4 && shots[0] ? [1, 2].slice(0, 4 - shots.length).map((n) => ({ rel: (shots[0] as { rel: string }).rel, alt: `${shots[0]?.alt ?? p.name}, detail`, detail: n })) : [];
  return [...shots.slice(0, 5).map((s) => ({ ...picture(ctx, s.rel, s.alt), detail: 0 })), ...details.map((s) => ({ ...picture(ctx, s.rel, s.alt), detail: s.detail }))];
}

/** The gallery, its close-ups marked so the stylesheet crops them. */
function productGallery(ctx: PageCtx, d: ProductData, heroOf: string | undefined): Html {
  const shots = photos(ctx, d, heroOf);
  let html = gallery({ images: shots.map(({ src, alt }) => ({ src, alt })), label: `Photographs of ${d.product.name}` });
  shots.forEach((s, i) => {
    if (s.detail) html = html.replace(`class="gallery__cell" href="${esc(s.src)}" data-index="${i}"`, `class="gallery__cell gallery__cell--detail-${s.detail}" href="${esc(s.src)}" data-index="${i}"`);
  });
  return html;
}

function options(d: ProductData): Html {
  const p = d.product;
  if (p.variants.length === 1 && !d.chosen.colour && !d.chosen.size) return `<input type="hidden" name="variantId" value="${esc(d.chosen.id)}">`;
  const bySize = p.variants.some((v) => v.size !== null);
  const priced = new Set(p.variants.map((v) => v.price)).size > 1;
  const rows = p.variants
    .map((v) => {
      const out = v.availability === "out";
      return `<label class="hd-option${out ? " hd-option--out" : ""}"><input type="radio" name="variantId" value="${esc(v.id)}"${v.id === d.chosen.id ? " checked" : ""}${out ? " disabled" : ""} data-price="${esc(price(v.price))}" data-image="${esc(v.image)}" data-label="${esc(variantWords(v))}">
<span class="hd-option__body">${v.colour ? `<span class="hd-dot" style="${swatchStyle(v.colour)}" aria-hidden="true"></span>` : ""}<span class="hd-option__name">${esc(variantWords(v))}</span>${priced ? `<span class="hd-option__price">${esc(price(v.price))}</span>` : ""}${stockNote(v.availability, stockWords(v), "hd-option__stock")}</span></label>`;
    })
    .join("");
  return `<fieldset class="hd-options"><legend class="hd-options__legend">${bySize ? "Size" : "Colour"}<span class="hd-options__chosen" data-chosen>${esc(variantWords(d.chosen))}</span></legend>${rows}</fieldset>`;
}

function buyBox(ctx: PageCtx, d: ProductData): Html {
  const p = d.product;
  const saving = p.compareAtPrice !== null && p.compareAtPrice > p.price ? p.compareAtPrice - p.price : 0;
  const soldOut = p.variants.every((v) => v.availability === "out");
  const chips = specChips(p.specs, 4);
  const terms = [
    p.limitPerCustomer !== null ? `Limited to ${p.limitPerCustomer} per customer, over all your orders.` : "",
    p.finalSale ? "Clearance: this is a final sale. It cannot be returned, and promo codes do not apply to it." : "",
    p.hygiene && !p.finalSale ? "Worn in the ear: once opened it can be returned only if it is faulty." : "",
    p.oversized ? "A large item: it ships by standard or express to a street address, not to a parcel locker and not next-day." : "",
  ].filter(Boolean);
  const promises = [
    { icon: "truck", words: `Free standard shipping on orders of ${price(MARKET_SHIPPING.freeStandardOver)} or more`, link: { label: "Shipping and delivery", topic: "shipping" } },
    p.finalSale ? { icon: "return", words: "Final sale: not returnable", link: { label: "Returns", topic: "returns" } } : { icon: "return", words: `${MARKET_RETURNS.windowDays}-day returns, with a prepaid label`, link: { label: "Returns and exchanges", topic: "returns" } },
    { icon: "shield", words: `${p.warrantyMonths}-month warranty`, link: { label: "Warranty", topic: "warranty" } },
  ];
  return `<div class="hd-buybox">
${eyebrow(typeLine(p))}<h1 class="hd-buybox__title">${esc(p.name)}</h1>
<a class="hd-rating" href="#reviews">${starsHtml(p.rating)}<span>${p.rating.toFixed(1)}</span><span class="hd-rating__count">${esc(plural(p.reviewCount, "review"))}</span></a>
${chips.length ? `<div class="hd-keyspecs">${chipList(chips, "chips hd-chips", "Key specs")}<a class="hd-keyspecs__link" href="#specs">Full specs</a></div>` : ""}
<p class="hd-buybox__price"><span data-price>${priceHtml({ price: d.chosen.price, compareAtPrice: p.compareAtPrice }, "hd-price hd-price--lg")}</span>${saving > 0 ? `<span class="hd-buybox__saving">Save ${esc(sum(saving))}</span>` : ""}</p>
<p class="hd-buybox__summary">${esc(p.summary)}</p>
${d.welcomeBack ? notice({ tone: "info", body: "<p>You're signed in. Choose Add to basket to put it in your basket.</p>" }) : ""}${d.error ? `<div data-refused="${esc(d.errorCode ?? "")}">${notice({ tone: "error", title: "That could not be added", body: `<p>${esc(d.error)}</p>` })}</div>` : ""}
<form class="hd-buy" id="buy-form" method="post" action="${esc(href(ctx.prefix, "/basket/items"))}" data-ui="hd-buy"><input type="hidden" name="product" value="${esc(p.slug)}">
${options(d)}
<div class="hd-buy__row">${counter({ label: "Quantity", name: "qty", value: d.qty, min: 1, max: Math.min(MARKET_MAX_QTY, p.limitPerCustomer ?? MARKET_MAX_QTY) })}${button({ label: soldOut ? "Out of stock" : "Add to basket", icon: "bag", size: "lg", disabled: soldOut, attrs: { "data-add": true } })}</div>
${ctx.user ? "" : '<p class="hd-buy__note">You will be asked to sign in before it goes in your basket.</p>'}</form>
${terms.length ? `<ul class="hd-terms">${terms.map((t) => `<li>${icon("info", "icon icon--sm")}<span>${esc(t)}</span></li>`).join("")}</ul>` : ""}
<ul class="hd-promises">${promises.map((x) => `<li>${icon(x.icon)}<span>${esc(x.words)}. <a href="${esc(helpHref(ctx, x.link.topic))}">${esc(x.link.label)}</a></span></li>`).join("")}</ul>
</div>`;
}

/** The details as a specs sheet: "Key: value" lines become rows (the box contents have their own list), the rest are features. */
function specs(ctx: PageCtx, p: MarketProductView): Html {
  const rows: [string, Html][] = [];
  const features: string[] = [];
  let box: string[] = [];
  for (const d of p.details) {
    const i = d.indexOf(":");
    if (i > 0 && i < 40) {
      const key = d.slice(0, i).trim();
      const value = d.slice(i + 1).trim();
      if (key.toLowerCase() === "in the box") box = value.split(/,\s*|\s+and\s+/).map((s) => `${s.trim()[0]?.toUpperCase() ?? ""}${s.trim().slice(1)}`).filter(Boolean);
      else rows.push([key, esc(value)]);
    } else features.push(d);
  }
  if (features.length) rows.unshift(["Features", features.length === 1 ? esc(features[0] ?? "") : `<ul class="hd-specs__list">${features.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>`]);
  const colours = [...new Set(p.variants.map((v) => v.colour).filter((c): c is string => c !== null))];
  const sizes = [...new Set(p.variants.map((v) => v.size).filter((s): s is string => s !== null))];
  if (colours.length) rows.push([colours.length === 1 ? "Colour" : "Colours", esc(colours.join(", "))]);
  if (sizes.length) rows.push(["Sizes", esc(sizes.join(", "))]);
  rows.push(["Warranty", `${p.warrantyMonths} months from delivery. <a href="${esc(helpHref(ctx, "warranty"))}">How the warranty works</a>`]);
  rows.push(["Model number", esc(p.id)]);
  rows.push(["Released", esc(date(p.releasedOn))]);
  const inBox = box.length ? [p.name, ...box] : [];
  return `<section class="hd-specs" id="specs" aria-labelledby="specs-title"><div class="hd-specs__head"><h2 class="hd-specs__title" id="specs-title">Tech specs</h2><p class="hd-specs__note">Every figure on this page is measured on our bench.</p></div>
<div class="hd-specs__grid"><table class="hd-specs__table"><tbody>${rows.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${v}</td></tr>`).join("")}</tbody></table>
${inBox.length ? `<div class="hd-box"><h3 class="hd-box__title">What's in the box</h3><ol class="hd-box__list">${inBox.map((b) => `<li>${esc(b)}</li>`).join("")}</ol></div>` : ""}</div></section>`;
}

const mini = (ctx: PageCtx, p: Pick<MarketProduct, "slug" | "name" | "image" | "price" | "kind">, note: string): Html =>
  `<li><a class="hd-mini" href="${esc(productHref(ctx, p.slug))}"><span class="hd-mini__media">${img(ctx, p.image, "")}</span><span class="hd-mini__text"><span class="hd-mini__name">${esc(p.name)}</span><span class="hd-mini__meta">${esc(note)}</span></span><span class="hd-mini__price">${esc(price(p.price))}</span></a></li>`;

/** What goes with it: the models an accessory fits, the accessories made for a model, what a bundle holds, and the bundles a product comes in. */
function goesWith(ctx: PageCtx, d: ProductData): Html {
  const p = d.product;
  const byId = (id: string) => d.shelf.products.find((x) => x.id === id);
  const blocks: Html[] = [];
  if (p.contents.length) {
    const apart = p.contents.reduce((s, c) => s + Math.round(c.price * 100) * c.qty, 0) / 100;
    const items = p.contents.map((c) => {
      const part = byId(c.productId);
      return part ? mini(ctx, part, `${c.qty} in the bundle · ${price(c.price)} on its own`) : "";
    });
    blocks.push(`<div class="hd-with__block"><h2 class="hd-with__title">In this bundle</h2><p class="hd-with__intro">One box, ${esc(plural(p.contents.length, "product"))}. Bought one by one today they come to ${esc(sum(apart))}${apart > p.price ? `: the bundle saves ${esc(sum(apart - p.price))}` : ""}.</p><ul class="hd-minis">${items.join("")}</ul></div>`);
  }
  if (p.fitsModels.length) {
    const models = p.fitsModels.map((m) => {
      const model = byId(m.id);
      return `<li>${model ? `<a href="${esc(productHref(ctx, model.slug))}">${esc(m.name)}</a>` : esc(m.name)}</li>`;
    });
    blocks.push(`<div class="hd-with__block"><h2 class="hd-with__title">What it fits</h2><p class="hd-with__intro">Made for ${esc(plural(p.fitsModels.length, "model"))}. Two models with similar names do not always take the same part. <a href="${esc(helpHref(ctx, "compatibility"))}">What fits what</a></p><ul class="hd-fits">${models.join("")}</ul></div>`);
  }
  if (p.accessories.length) {
    const items = p.accessories.slice(0, 6).map((a) => {
      const acc = byId(a.id);
      return acc ? mini(ctx, acc, typeLine(acc)) : "";
    });
    blocks.push(`<div class="hd-with__block"><div class="hd-with__head"><h2 class="hd-with__title">Made for ${esc(p.name)}</h2><a class="hd-arrow-link" href="${esc(`${collectionHref(ctx, "accessories")}${query({ fits: p.id })}`)}">All ${p.accessories.length} that fit${ARROW}</a></div><ul class="hd-minis">${items.join("")}</ul></div>`);
  }
  const bundles = d.shelf.products.filter((b) => b.includes.some((i) => i.productId === p.id));
  if (bundles.length) blocks.push(`<div class="hd-with__block"><h2 class="hd-with__title">Comes in a bundle</h2><p class="hd-with__intro">The same product with what goes with it, in one box.</p><ul class="hd-minis">${bundles.map((b) => mini(ctx, b, `${plural(b.includes.length, "product")} in one box`)).join("")}</ul></div>`);
  return blocks.length ? `<section class="hd-with" id="goes-with"><div class="container hd-with__inner">${blocks.join("")}</div></section>` : "";
}

function reviews(ctx: PageCtx, d: ProductData): Html {
  const r = d.reviews;
  const most = Math.max(1, ...r.ratingCounts.map((c) => c.count));
  const bars = [...r.ratingCounts]
    .sort((a, b) => b.stars - a.stars)
    .map((c) => `<li><span class="hd-bars__label">${c.stars} ${c.stars === 1 ? "star" : "stars"}</span><span class="hd-bars__bar"><span style="width:${Math.round((c.count / most) * 100)}%"></span></span><span class="hd-bars__count">${c.count}</span></li>`)
    .join("");
  const list = d.slice.items
    .map(
      (x) => `<li class="hd-review"><div class="hd-review__head">${starsHtml(x.rating)}<h3 class="hd-review__title">${esc(x.title)}</h3></div><p class="hd-review__body">${esc(x.body)}</p>
<p class="hd-review__meta"><span class="hd-review__author">${esc(x.author)}</span>${x.verified ? `<span class="hd-review__verified">${icon("check", "icon icon--xs")}Verified buyer</span>` : ""}<span>${esc(date(x.date))}</span></p></li>`,
    )
    .join("");
  const shown = d.slice.total ? `Showing ${d.slice.from}–${d.slice.to} of the ${d.slice.total} most recent written reviews.` : "";
  return `<section class="hd-reviews-band" id="reviews" aria-labelledby="reviews-title"><div class="container hd-reviews-band__inner">
<div class="hd-reviews-band__summary"><h2 class="hd-reviews-band__title" id="reviews-title">Reviews</h2><div class="hd-score"><p class="hd-score__avg">${r.rating.toFixed(1)}</p><div class="hd-score__detail">${starsHtml(r.rating)}<p>${esc(plural(r.reviewCount, "rating"))}</p></div></div><ul class="hd-bars" aria-label="Ratings by stars">${bars}</ul><p class="hd-reviews-band__note">${esc(shown)}</p></div>
<div class="hd-reviews-band__list">${d.slice.total ? `<ul class="hd-review-list">${list}</ul>${pager({ page: d.slice.page, pages: d.slice.pages, hrefFor: (n) => `${self(ctx, d, { reviews: n === 1 ? undefined : n })}#reviews`, label: "Pages of reviews" })}` : '<p class="hd-reviews-band__empty">No written reviews yet.</p>'}</div>
</div></section>`;
}

function shipping(ctx: PageCtx, p: MarketProductView): Html {
  const S = MARKET_SHIPPING;
  const cards = [
    { icon: "truck", title: "Shipping", lines: [`Standard ${sum(S.standardFee)}, free on orders of ${price(S.freeStandardOver)} or more: 3 to 5 business days.`, p.oversized ? `Express ${sum(S.expressFee)}. A large item: no next-day delivery, no parcel lockers.` : `Express ${sum(S.expressFee)}, next-day ${sum(S.nextDayFee)}. The checkout shows the delivery date before you pay.`], link: { label: "Shipping and delivery", topic: "shipping" } },
    { icon: "return", title: "Returns", lines: p.finalSale ? ["Clearance is final sale: it cannot be returned, opened or not.", "If it is faulty, it is covered by its warranty."] : [`Send it back within ${MARKET_RETURNS.windowDays} days of delivery; the label is on us.`, p.hygiene ? "Worn in the ear: once opened, only if it is faulty." : "Opened is fine. Shipping charges are not refunded."], link: { label: "Returns and exchanges", topic: "returns" } },
    { icon: "shield", title: "Warranty", lines: [`Covered against defects for ${p.warrantyMonths} months from delivery.`, "We repair or replace at no cost, shipping included."], link: { label: "Warranty", topic: "warranty" } },
  ];
  return `<section class="hd-policies" aria-label="Shipping, returns and warranty"><div class="container hd-policies__inner">${cards
    .map((c) => `<div class="hd-policy">${icon(c.icon)}<h2 class="hd-policy__title">${esc(c.title)}</h2>${c.lines.map((l) => `<p>${esc(l)}</p>`).join("")}<a class="hd-arrow-link" href="${esc(helpHref(ctx, c.link.topic))}">${esc(c.link.label)}${ARROW}</a></div>`)
    .join("")}</div></section>`;
}

/** A product's page: its photographs, the buy box with stock per variant, the description and specs, what goes with it, its reviews, and the policies in short. */
export function productPage(ctx: PageCtx, d: ProductData, collectionHero: string | undefined): Html {
  const p = d.product;
  const crumbs = [{ label: "Home", href: href(ctx.prefix, "/") }, { label: CATEGORY_LABEL[p.category] ?? p.category, href: collectionHref(ctx, p.category) }, { label: p.name }];
  return `<div class="container">${breadcrumb(crumbs)}</div>
<div class="container hd-pdp" data-product-id="${esc(p.id)}"><div class="hd-pdp__gallery">${productGallery(ctx, d, collectionHero)}${badgesHtml(p, "hd-badges hd-pdp__badges")}</div>${buyBox(ctx, d)}</div>
<div class="hd-pdp-band"><div class="container hd-pdp-info"><div class="hd-pdp-info__description"><h2 class="hd-pdp-info__title">About ${esc(p.name)}</h2><p>${esc(p.description)}</p></div>
<aside class="hd-help" aria-labelledby="help-title"><h2 class="hd-help__title" id="help-title">Questions about ${esc(p.name)}?</h2><p class="hd-help__text">Our support team answers the phone themselves, Monday to Friday, 8 am to 6 pm.</p><a class="hd-arrow-link" href="${esc(helpHref(ctx, "contact"))}">Contact us${ARROW}</a></aside>
${specs(ctx, p)}</div></div>
${goesWith(ctx, d)}${reviews(ctx, d)}${shipping(ctx, p)}
${drawer({
    id: "added",
    title: "Added to your basket",
    body: `<div class="hd-added"><div class="hd-added__item"><span class="hd-line__media">${img(ctx, d.chosen.image, "")}</span><span class="hd-added__text"><span class="hd-added__name">${esc(p.name)}</span><span class="hd-added__meta" data-added-meta>${esc(variantWords(d.chosen))}</span></span><span class="hd-added__price" data-added-price>${esc(price(d.chosen.price))}</span></div>
<p class="hd-added__count" data-added-count></p><div class="hd-added__actions">${button({ label: "Checkout", href: href(ctx.prefix, "/checkout/address"), icon: "lock", block: true })}${button({ label: "View basket", href: href(ctx.prefix, "/basket"), variant: "secondary", block: true })}<button class="hd-linkbtn hd-added__keep" type="button" data-close>Keep shopping</button></div></div>`,
  })}
<div class="hd-buybar" aria-hidden="true" data-ui="hd-buy-bar"><div class="hd-buybar__info"><span class="hd-buybar__name">${esc(p.name)}</span><span class="hd-buybar__price" data-price-text>${esc(price(d.chosen.price))}</span></div><button class="btn btn--primary hd-buybar__btn" type="submit" form="buy-form" tabindex="-1"${p.variants.every((v) => v.availability === "out") ? " disabled" : ""}>Add to basket</button></div>`;
}
