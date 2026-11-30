import { MARKET_RETURNS, MARKET_SHIPPING, type MarketProduct, type MarketProductSummary } from "@benchme/scenarios";
import { esc, href, icon, notice, type Html, type PageCtx } from "@benchme/site-ui";
import type { ReviewView, Shelf, StoreView } from "../../db/catalog-repo.js";
import { ARROW, collectionHref, eyebrow, helpHref, img, price, priceHtml, productGrid, productHref, sectionHead, starsHtml, typeLine } from "../parts.js";
import { BENCH_GRAPH } from "./bench-graph.js";

export interface HomeData {
  store: StoreView;
  shelf: Shelf;
  /** Every product, as a list shows it. */
  all: readonly MarketProductSummary[];
  bestsellers: readonly MarketProductSummary[];
  onSale: readonly MarketProductSummary[];
  flagship: MarketProduct | null;
  /** A review each of three well-loved products, in a buyer's words. */
  quotes: readonly { product: MarketProductSummary; review: ReviewView }[];
  subscribed: boolean;
}

/** The tagline as the hero sets it: one line per sentence. */
const taglineLines = (t: string): Html =>
  t
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean)
    .map((s) => `<span>${esc(s)}</span>`)
    .join(" ");

function hero(ctx: PageCtx, d: HomeData): Html {
  const [first, second] = d.store.collections;
  const facts = [
    { icon: "truck", strong: "Free shipping", text: `on orders of ${price(MARKET_SHIPPING.freeStandardOver)} or more` },
    { icon: "clock", strong: "Express", text: "delivery from the next business day" },
    { icon: "return", strong: `${MARKET_RETURNS.windowDays}-day returns`, text: "with a prepaid return label" },
    { icon: "shield", strong: "12-month warranty", text: "on every product we make" },
  ];
  return `<section class="hd-hero" data-section="hero">
<div class="container hd-hero__inner"><div class="hd-hero__content">
${eyebrow(d.store.collections.slice(0, 3).map((c) => c.name).join(" · "), "hd-eyebrow--on-dark")}
<h1 class="hd-hero__title">${taglineLines(d.store.tagline)}</h1>
<p class="hd-hero__text">Headphones, earbuds and speakers from a workshop of acoustic engineers in ${esc(d.store.warehouseCity)}. Every unit is measured against one reference curve before it ships.</p>
<div class="hd-hero__actions">${first ? `<a class="btn btn--primary btn--lg" href="${esc(collectionHref(ctx, first.slug))}">Shop ${esc(first.name.toLowerCase())}</a>` : ""}${
    second ? `<a class="btn btn--glass btn--lg" href="${esc(collectionHref(ctx, second.slug))}">Shop ${esc(second.name.toLowerCase())}</a>` : ""
  }</div></div></div>
<div class="hd-hero__media">${img(ctx, "img/skerry-dj.jpg", "Over-ear headphones with a braided cable on a dark desk", "", true)}</div>
<div class="hd-hero__rail"><div class="container"><ul class="hd-hero__facts">${facts.map((f) => `<li>${icon(f.icon)}<span><strong>${esc(f.strong)}</strong> ${esc(f.text)}</span></li>`).join("")}</ul></div></div>
</section>`;
}

function categories(ctx: PageCtx, d: HomeData): Html {
  const tile = (c: StoreView["collections"][number]) => {
    const ps = d.all.filter((p) => p.category === c.slug);
    const from = ps.length ? Math.min(...ps.map((p) => p.price)) : null;
    return `<li><a class="hd-cat" href="${esc(collectionHref(ctx, c.slug))}"><span class="hd-cat__media">${img(ctx, c.hero, "")}</span>
<span class="hd-cat__body"><span class="hd-cat__text"><span class="hd-cat__name">${esc(c.name)}</span><span class="hd-cat__meta">${ps.length} ${ps.length === 1 ? "product" : "products"}${from !== null ? ` · from ${esc(price(from))}` : ""}</span></span><span class="hd-cat__go">${ARROW}</span></span></a></li>`;
  };
  return `<section class="section hd-cats" data-section="collections"><div class="container">
${sectionHead({ kicker: "Shop by category", title: "Find your fit", link: { label: "Shop everything", href: collectionHref(ctx, "all") } })}
<ul class="hd-cats__list">${d.store.collections.map(tile).join("")}</ul></div></section>`;
}

const bestsellers = (ctx: PageCtx, d: HomeData): Html => `<section class="section hd-best" data-section="bestsellers"><div class="container">
${sectionHead({ kicker: "Most loved", title: "Bestsellers", link: { label: "Shop all products", href: collectionHref(ctx, "all") } })}
${productGrid(ctx, d.bestsellers, d.shelf, "hd-grid--4")}</div></section>`;

function spotlight(ctx: PageCtx, d: HomeData): Html {
  const p = d.flagship;
  if (!p) return "";
  const stats = [
    p.specs.batteryHours !== null ? { value: `${p.specs.batteryHours} h`, label: p.specs.noiseCancelling ? "battery, noise cancelling on" : "battery per charge" } : null,
    p.specs.weightGrams !== null ? { value: `${p.specs.weightGrams} g`, label: "on the head" } : null,
    { value: `${p.warrantyMonths} mo`, label: "warranty" },
    { value: p.rating.toFixed(1), label: `average of ${p.reviewCount} reviews` },
  ].filter((s): s is { value: string; label: string } => s !== null);
  const short = p.name.split(" ")[0] ?? p.name;
  return `<section class="section hd-spotlight" data-section="spotlight"><div class="container hd-spotlight__inner">
<div class="hd-spotlight__media">${img(ctx, p.image, p.name)}</div>
<div class="hd-spotlight__body">${eyebrow(`Our flagship · ${typeLine(p)}`)}<h2 class="hd-spotlight__title">${esc(p.name)}</h2><p class="hd-spotlight__text">${esc(p.summary)}</p>
<dl class="hd-stats">${stats.map((s) => `<div class="hd-stats__item"><dt>${esc(s.label)}</dt><dd>${esc(s.value)}</dd></div>`).join("")}</dl>
<div class="hd-spotlight__actions"><a class="btn btn--primary btn--lg" href="${esc(productHref(ctx, p.slug))}">Shop ${esc(short)}</a><p class="hd-spotlight__price">${priceHtml(p)}</p></div>
<a class="hd-arrow-link" href="${esc(collectionHref(ctx, "headphones"))}">See all headphones${ARROW}</a></div></div></section>`;
}

const sale = (ctx: PageCtx, d: HomeData): Html =>
  d.onSale.length === 0
    ? ""
    : `<section class="section hd-sale" data-section="sale"><div class="container">
${sectionHead({ kicker: "On sale now", title: "Lower prices, same curve", intro: "A sale price is the price while the sale lasts. A promo code works on top of it.", link: { label: "See everything on sale", href: href(ctx.prefix, "/collections/all?onSale=1") } })}
${productGrid(ctx, d.onSale, d.shelf, "hd-grid--4")}</div></section>`;

const bench = (ctx: PageCtx): Html => `<section class="section hd-bench" data-section="story"><div class="container hd-bench__inner">
<div class="hd-bench__body">${eyebrow("How we tune", "hd-eyebrow--on-dark")}<h2 class="hd-bench__title">One reference curve. Every unit measured.</h2>
<p>Every Halden product is tuned by ear in our listening room, then measured on the bench against a single reference curve, so a song sounds like the same song on our earbuds, our headphones and our speakers.</p>
<p>Drivers are matched in pairs, and every finished unit is measured before it is packed. If it misses the curve, it does not ship.</p>
<ul class="hd-bench__facts"><li><strong>Tuned by ear</strong><span>in our listening room</span></li><li><strong>Measured</strong><span>against one reference curve</span></li><li><strong>Repairable</strong><span>cushions, cables and tips are sold as spares</span></li></ul>
<a class="btn btn--glass" href="${esc(helpHref(ctx, "about"))}">How we tune${ARROW}</a></div>
<figure class="hd-bench__figure">${BENCH_GRAPH}<figcaption><span class="hd-key hd-key--target">Reference curve</span><span class="hd-key hd-key--band">Tolerance</span><span class="hd-key hd-key--measured">A finished unit, measured</span></figcaption></figure>
</div></section>`;

function listeners(ctx: PageCtx, d: HomeData): Html {
  if (d.quotes.length === 0) return "";
  const count = d.all.reduce((n, p) => n + p.reviewCount, 0);
  const avg = count ? d.all.reduce((s, p) => s + p.rating * p.reviewCount, 0) / count : 0;
  const quote = (q: HomeData["quotes"][number]) => `<figure class="hd-quote">${starsHtml(q.review.rating)}
<blockquote class="hd-quote__text"><p class="hd-quote__title">${esc(q.review.title)}</p><p>${esc(q.review.body)}</p></blockquote>
<figcaption class="hd-quote__by"><a class="hd-quote__product" href="${esc(productHref(ctx, q.product.slug))}"><span class="hd-quote__thumb">${img(ctx, q.product.image, "")}</span><span><span class="hd-quote__author">${esc(q.review.author)}${
    q.review.verified ? " · Verified buyer" : ""
  }</span><span class="hd-quote__name">${esc(q.product.name)}</span></span></a></figcaption></figure>`;
  return `<section class="section hd-reviews" data-section="reviews"><div class="container">
<div class="hd-head"><div class="hd-head__copy">${eyebrow("Reviews")}<h2 class="hd-head__title">What listeners say</h2></div>
<div class="hd-score"><p class="hd-score__avg">${avg.toFixed(1)}</p><div class="hd-score__detail">${starsHtml(avg)}<p>Average of ${count.toLocaleString("en-US")} ratings across the range</p></div></div></div>
<div class="hd-quotes">${d.quotes.map(quote).join("")}</div></div></section>`;
}

function newsletter(ctx: PageCtx, d: HomeData): Html {
  const form = d.subscribed
    ? notice({ tone: "ok", title: "You're on the list.", body: "<p>Look out for the next letter from the bench.</p>" })
    : `<form class="hd-news__form" method="post" action="${esc(href(ctx.prefix, "/newsletter"))}"><input type="hidden" name="next" value="/"><label class="visually-hidden" for="news-email">Email address</label>
<input id="news-email" name="email" type="email" placeholder="Email address" autocomplete="email" required><button class="btn btn--light btn--lg" type="submit">Sign up</button></form><p class="hd-news__note">No spam. Unsubscribe with one click from any email.</p>`;
  return `<section class="section hd-news" data-section="newsletter" id="newsletter"><div class="container hd-news__inner">
<div class="hd-news__copy">${eyebrow("The Halden newsletter", "hd-eyebrow--on-accent")}<h2 class="hd-news__title">Listening notes from the bench</h2>
<p>New releases, how we measure, and the occasional offer, a couple of times a month. New customers get a code for 10% off their first order by email when they sign up.</p></div>
<div class="hd-news__side">${form}</div></div></section>`;
}

/** The home page: the hero and its promises, the collections, the bestsellers, the flagship, what is on sale, how the range is tuned, reviews, the newsletter. */
export function homePage(ctx: PageCtx, d: HomeData): Html {
  return [hero(ctx, d), categories(ctx, d), bestsellers(ctx, d), spotlight(ctx, d), sale(ctx, d), bench(ctx), listeners(ctx, d), newsletter(ctx, d)].join("\n");
}
