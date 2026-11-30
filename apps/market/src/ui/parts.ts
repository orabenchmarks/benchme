import type { MarketAvailability, MarketOrderLine, MarketProduct, MarketProductSummary, MarketSpecs, MarketVariant } from "@benchme/scenarios";
import { assetHref, attrs, date, esc, href, icon, money, type Html, type PageCtx, type Picture } from "@benchme/site-ui";
import type { Shelf } from "../db/catalog-repo.js";

/** The words, links and small assemblies the store's pages share. Every value from a row is escaped on its way in. */

export const picture = (ctx: PageCtx, rel: string, alt: string): Picture => ({ src: assetHref(ctx, rel), alt });
export const img = (ctx: PageCtx, rel: string, alt: string, cls = "", eager = false): Html =>
  `<img${attrs({ class: cls || undefined, src: assetHref(ctx, rel), alt, loading: eager ? "eager" : "lazy", decoding: "async" })}>`;

export const productHref = (ctx: PageCtx, slug: string, variantId?: string): string => href(ctx.prefix, `/products/${encodeURIComponent(slug)}${variantId ? `?variant=${encodeURIComponent(variantId)}` : ""}`);
export const collectionHref = (ctx: PageCtx, slug: string): string => href(ctx.prefix, `/collections/${encodeURIComponent(slug)}`);
export const helpHref = (ctx: PageCtx, topic: string): string => href(ctx.prefix, `/help/${encodeURIComponent(topic)}`);

/** A price as a shelf label prints it ("$329", "$262.99"); a sum of money in a breakdown always shows its cents. */
export const price = (amount: number): string => money(amount);
export const sum = (amount: number): string => money(amount, { cents: true });

/** The price of something, with the regular price struck through while it is on sale. */
export function priceHtml(p: { price: number; compareAtPrice: number | null }, cls = "hd-price"): Html {
  const was = p.compareAtPrice !== null && p.compareAtPrice > p.price ? ` <s class="hd-price__was"><span class="visually-hidden">Regular price </span>${esc(price(p.compareAtPrice))}</s>` : "";
  return `<span class="${cls}${was ? " hd-price--sale" : ""}"><span class="hd-price__now">${esc(price(p.price))}</span>${was}</span>`;
}

/** Five stars filled as far as the rating goes, with the words for a screen reader. */
export function starsHtml(rating: number, cls = "hd-stars"): Html {
  const r = Math.max(0, Math.min(5, rating));
  return `<span class="${cls}" role="img" aria-label="Rated ${r.toFixed(1)} out of 5" style="--rating:${r.toFixed(1)}">★★★★★</span>`;
}

const KIND: Readonly<Record<string, string>> = {
  "over-ear": "Over-ear",
  "on-ear": "On-ear",
  "true-wireless": "True wireless",
  neckband: "Neckband",
  "open-ear": "Open-ear",
  wired: "In-ear",
  portable: "Portable",
  bedside: "Bedside",
  desktop: "Desktop",
  soundbar: "Soundbar",
  bookshelf: "Bookshelf",
  subwoofer: "Subwoofer",
  case: "Case",
  cable: "Audio cable",
  "charging-cable": "Charging cable",
  charger: "Charger",
  "ear-cushions": "Ear cushions",
  "ear-tips": "Ear tips",
  microphone: "Microphone",
  adapter: "Adapter",
  stand: "Stand",
  bundle: "Bundle",
};
export const kindLabel = (kind: string): string => KIND[kind] ?? `${kind[0]?.toUpperCase() ?? ""}${kind.slice(1).replace(/-/g, " ")}`;

export const CATEGORY_LABEL: Readonly<Record<string, string>> = { headphones: "Headphones", earbuds: "Earbuds", speakers: "Speakers", accessories: "Accessories", bundles: "Bundles" };

/** What kind of thing it is: "Over-ear · Wireless", "True wireless", "Portable · Waterproof", "Ear cushions". */
export function typeLine(p: Pick<MarketProduct, "kind" | "category" | "specs">): string {
  const parts = [kindLabel(p.kind)];
  if (p.category === "headphones" || p.category === "earbuds") {
    if (!p.specs.wireless) parts.push("Wired");
    else if (p.kind !== "true-wireless") parts.push("Wireless");
  }
  if (p.category === "speakers" && p.specs.waterRating) parts.push("Waterproof");
  return parts.join(" · ");
}

const grams = (g: number): string => (g >= 1000 ? `${(g / 1000).toFixed(1).replace(/\.0$/, "")} kg` : `${g} g`);

/** The facts a listener compares first, as short chips: noise cancelling, battery, water, weight. */
export function specChips(s: MarketSpecs, max = 3): string[] {
  const chips: string[] = [];
  if (s.noiseCancelling) chips.push("Noise cancelling");
  if (s.batteryHours !== null) chips.push(`${s.batteryHours} h battery`);
  if (s.waterRating) chips.push(s.waterRating);
  if (s.weightGrams !== null) chips.push(grams(s.weightGrams));
  if (s.multipoint) chips.push("Multipoint");
  return chips.slice(0, max);
}
export const chipList = (chips: readonly string[], cls = "chips hd-chips", label?: string): Html => (chips.length ? `<ul${attrs({ class: cls, "aria-label": label })}>${chips.map((c) => `<li class="chip">${esc(c)}</li>`).join("")}</ul>` : "");

/** The colours the range comes in, as the swatches show them. A colour not listed shows the neutral dot. */
const SWATCH: Readonly<Record<string, string>> = {
  Black: "#16171a",
  Stone: "#cbc4b6",
  "Midnight Blue": "#1f2b4d",
  "Chalk White": "#f3f1ea",
  Coral: "#ef6f5a",
  Forest: "#2f5a43",
  Sand: "#d9c6a3",
  Sage: "#a7b796",
  Silver: "#c9ccd1",
  Walnut: "#7a5232",
  Graphite: "#4a4d53",
  Volt: "#d4f046",
  Seafoam: "#9ed8c6",
  Blush: "#f1b6bf",
  "Sky Blue": "#9cc7ef",
  White: "#f7f7f4",
  Slate: "#6b7889",
  "Lagoon Blue": "#2ba6d6",
  Pearl: "#ece8df",
  "Signal Red": "#d42a2f",
  "Black Ash": "#2c2a27",
  Grey: "#9a9da3",
};
export const swatchStyle = (colour: string): string => `--swatch:${SWATCH[colour] ?? "#d0d3d9"}`;
export const colourDots = (colours: readonly string[]): Html =>
  colours.length > 1
    ? `<span class="hd-dots"><span class="visually-hidden">Comes in ${colours.length} colours: ${esc(colours.join(", "))}</span>${colours
        .slice(0, 5)
        .map((c) => `<span class="hd-dot" style="${swatchStyle(c)}" title="${esc(c)}" aria-hidden="true"></span>`)
        .join("")}${colours.length > 5 ? `<span class="hd-dots__more" aria-hidden="true">+${colours.length - 5}</span>` : ""}</span>`
    : "";

const STOCK: Readonly<Record<MarketAvailability, { label: string; tone: string }>> = {
  "in-stock": { label: "In stock", tone: "ok" },
  low: { label: "Low stock", tone: "warn" },
  "back-order": { label: "Back-order", tone: "info" },
  out: { label: "Out of stock", tone: "out" },
};
export const stockLabel = (a: MarketAvailability): string => STOCK[a].label;
/** A variant's stock in the words of the stock page: how many are left when few are, the day a back-order ships. */
export function stockWords(v: Pick<MarketVariant, "stock" | "backOrderShipsOn"> & { availability: MarketAvailability }): string {
  if (v.availability === "low") return `Low stock: ${v.stock} left`;
  if (v.availability === "back-order" && v.backOrderShipsOn) return `Back-order: ships ${date(v.backOrderShipsOn)}`;
  return STOCK[v.availability].label;
}
export const stockNote = (a: MarketAvailability, words = STOCK[a].label, cls = ""): Html => `<span class="hd-stock hd-stock--${STOCK[a].tone}${cls ? ` ${cls}` : ""}" data-availability="${a}">${esc(words)}</span>`;

const BADGE_CLASS: Readonly<Record<string, string>> = { Bestseller: "bestseller", New: "new", Sale: "sale", Clearance: "clearance" };
export const badgesHtml = (p: Pick<MarketProductSummary, "badges" | "price" | "compareAtPrice">, cls = "hd-badges"): Html => {
  if (p.badges.length === 0) return "";
  const off = p.compareAtPrice !== null && p.compareAtPrice > p.price ? Math.round((1 - p.price / p.compareAtPrice) * 100) : 0;
  return `<span class="${cls}">${p.badges.map((b) => `<span class="hd-badge hd-badge--${BADGE_CLASS[b] ?? "plain"}">${esc(b === "Sale" && off > 0 ? `Sale −${off}%` : b)}</span>`).join("")}</span>`;
};

/**
 * How a card frames a photograph that several products share (a family photographed once): the first of them, in the
 * shelf's order, shows it whole and each after it a closer frame of its own (`hd-frame-1` to `-4` in the stylesheet),
 * so a row of the family is not one picture repeated. 0 for a photograph of one product, or with no shelf to ask.
 */
export function frameOf(s: Pick<MarketProductSummary, "id" | "image">, shelf?: Shelf): number {
  const sharing = shelf ? shelf.products.filter((p) => p.image === s.image) : [];
  const at = sharing.findIndex((p) => p.id === s.id);
  return at <= 0 ? 0 : ((at - 1) % 4) + 1;
}

/** A product as a list shows it: its photograph on a grey well, what it is, its rating, its key specs, its price, its colours, its stock. */
export function productCard(ctx: PageCtx, s: MarketProductSummary, shelf?: Shelf): Html {
  const full = shelf?.products.find((p) => p.id === s.id);
  const frame = frameOf(s, shelf);
  return `<article class="hd-card" data-product-id="${esc(s.id)}" data-price="${s.price}"><a class="hd-card__link" href="${esc(productHref(ctx, s.slug))}">
<div class="hd-card__media${frame ? ` hd-frame-${frame}` : ""}">${img(ctx, s.image, s.name)}${badgesHtml(s)}</div>
<div class="hd-card__body"><p class="hd-card__type">${esc(full ? typeLine(full) : kindLabel(s.kind))}</p><h3 class="hd-card__title">${esc(s.name)}</h3>
<p class="hd-card__rating">${starsHtml(s.rating)}<span class="hd-card__count">${s.rating.toFixed(1)} (${s.reviewCount})</span></p>
${full ? chipList(specChips(full.specs)) : ""}
<div class="hd-card__foot"><p class="hd-card__price">${priceHtml(s)}</p>${colourDots(s.colours)}</div>
<p class="hd-card__stock">${stockNote(s.availability)}${s.finalSale ? '<span class="hd-card__final">Final sale</span>' : ""}</p></div></a></article>`;
}

export const productGrid = (ctx: PageCtx, items: readonly MarketProductSummary[], shelf?: Shelf, cls = ""): Html => `<div class="hd-grid${cls ? ` ${cls}` : ""}">${items.map((s) => productCard(ctx, s, shelf)).join("")}</div>`;

/** A right arrow for "go" links (decorative). */
export const ARROW = icon("arrow-right", "icon icon--sm hd-arrow");
export const eyebrow = (words: string, cls = ""): Html => `<p class="hd-eyebrow${cls ? ` ${cls}` : ""}">${esc(words)}</p>`;

/** A section heading: an eyebrow, the title, and a "see all" link on the right. `intro` is plain words. */
export function sectionHead(o: { kicker?: string; title: string; intro?: string; link?: { label: string; href: string }; level?: 1 | 2 }): Html {
  const h = `h${o.level ?? 2}`;
  return `<div class="hd-head"><div class="hd-head__copy">${o.kicker ? eyebrow(o.kicker) : ""}<${h} class="hd-head__title">${esc(o.title)}</${h}>${o.intro ? `<p class="hd-head__intro">${esc(o.intro)}</p>` : ""}</div>${
    o.link ? `<a class="hd-arrow-link" href="${esc(o.link.href)}">${esc(o.link.label)}${ARROW}</a>` : ""
  }</div>`;
}

/** "Black", "3 m", "Black · 1.2 m": which one of a product a line is. */
export const variantWords = (v: { colour: string | null; size: string | null }): string => [v.colour, v.size].filter(Boolean).join(" · ");

/** A line of a basket, a quote or an order, small: its photograph, its name (a link when given one), which one, how many, what it comes to. */
export function lineRow(ctx: PageCtx, l: Pick<MarketOrderLine, "name" | "colour" | "size" | "qty" | "lineTotal">, o: { image?: string | undefined; note?: string | undefined; href?: string | undefined } = {}): Html {
  const name = o.href ? `<a class="hd-line__name" href="${esc(o.href)}">${esc(l.name)}</a>` : `<span class="hd-line__name">${esc(l.name)}</span>`;
  return `<li class="hd-line"><span class="hd-line__media">${o.image ? img(ctx, o.image, "") : ""}</span><span class="hd-line__text">${name}<span class="hd-line__meta">${esc([variantWords(l), `Qty ${l.qty}`].filter(Boolean).join(" · "))}</span>${
    o.note ? `<span class="hd-line__note">${esc(o.note)}</span>` : ""
  }</span><span class="hd-line__total">${esc(sum(l.lineTotal))}</span></li>`;
}

export interface TotalsLine {
  label: string;
  amount: number;
  note?: string;
  kind?: "discount" | "payment";
  /** Printed in place of the amount: "Free", "Calculated at the next step". */
  words?: string;
}

/**
 * Money as lines that add up: the lines, the total they come to, then what pays for it (a gift card, store credit)
 * and what is left for the card. Like the kit's price breakdown, it refuses to print figures that do not add up, so
 * no page of the store can show a total its own lines contradict.
 */
export function totals(o: { lines: readonly TotalsLine[]; total?: { label: string; amount: number }; payments?: readonly TotalsLine[]; due?: { label: string; amount: number }; footnote?: string }): Html {
  const cents = (n: number) => Math.round(n * 100);
  const lineSum = o.lines.reduce((s, l) => s + cents(l.amount), 0);
  if (o.total && lineSum !== cents(o.total.amount)) throw new Error(`totals do not add up: lines come to ${lineSum / 100}, total says ${o.total.amount}`);
  const paid = (o.payments ?? []).reduce((s, l) => s + cents(l.amount), 0);
  if (o.total && o.due && cents(o.total.amount) + paid !== cents(o.due.amount)) throw new Error(`totals do not add up: ${o.total.amount} less payments is not ${o.due.amount}`);
  const row = (l: TotalsLine) =>
    `<div class="price-line${l.kind === "discount" || l.kind === "payment" ? " price-line--discount" : ""}"><dt>${esc(l.label)}${l.note ? `<span class="price-line__note">${esc(l.note)}</span>` : ""}</dt><dd>${esc(l.words ?? sum(l.amount))}</dd></div>`;
  return `<dl class="price hd-totals">${o.lines.map(row).join("")}${o.total ? `<div class="price-line price-line--total"><dt>${esc(o.total.label)}</dt><dd data-total="${o.total.amount.toFixed(2)}">${esc(sum(o.total.amount))}</dd></div>` : ""}${(o.payments ?? []).map(row).join("")}${
    o.due ? `<div class="price-line price-line--due"><dt>${esc(o.due.label)}</dt><dd data-due="${o.due.amount.toFixed(2)}">${esc(sum(o.due.amount))}</dd></div>` : ""
  }</dl>${o.footnote ? `<p class="price__footnote">${esc(o.footnote)}</p>` : ""}`;
}

/** An address on one or two lines, as a label prints it. */
export const addressLines = (a: { recipient: string; line1: string; city: string; postcode: string }): string[] => [a.recipient, a.line1, `${a.city} ${a.postcode}`];
export const ADDRESS_KIND: Readonly<Record<string, string>> = { home: "Home", work: "Workplace", locker: "Parcel locker" };

/** A hidden field of a form. */
export const hidden = (name: string, value: string): Html => `<input type="hidden" name="${esc(name)}" value="${esc(value)}">`;
