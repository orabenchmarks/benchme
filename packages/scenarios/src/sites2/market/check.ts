import { MARKET_TODAY } from "./dates.js";
import { marketFits } from "./search.js";
import { MARKET_CATEGORIES, type MarketRows } from "./types.js";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const cents = (n: number): boolean => Number.isFinite(n) && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;
/** Shop prices end in .00, .95 or .99. */
const shopPrice = (n: number): boolean => [0, 95, 99].includes(Math.round(n * 100) % 100);
const oneSentence = (s: string): boolean => /[.!?]$/.test(s.trim()) && !/[.!?]\s+[A-Z0-9]/.test(s.trim());
/** Words no page or tool of the store may show: a store does not say what it is not. */
const BANNED = /\b(fictional|fictitious|benchmark|demo store|test store)\b/i;

function duplicates<T>(xs: readonly T[]): T[] {
  const seen = new Set<T>();
  const dup = new Set<T>();
  for (const x of xs) (seen.has(x) ? dup : seen).add(x);
  return [...dup];
}

/**
 * What keeps the catalogue from reading as one shop's: each problem a plain sentence, so an author can fix a row
 * without reading this file. Empty for rows the store may serve. Nothing here knows a journey.
 */
export function marketCatalogProblems(rows: MarketRows, today: string = MARKET_TODAY): string[] {
  const out: string[] = [];
  const say = (what: string) => out.push(what);
  const ids = new Set(rows.products.map((p) => p.id));
  for (const id of duplicates(rows.products.map((p) => p.id))) say(`product id ${id} is used twice`);
  for (const slug of duplicates(rows.products.map((p) => p.slug))) say(`slug ${slug} is used twice`);
  for (const name of duplicates(rows.products.map((p) => p.name))) say(`two products are called ${name}`);
  for (const id of duplicates(rows.variants.map((v) => v.id))) say(`variant id ${id} is used twice`);

  for (const p of rows.products) {
    const at = (what: string) => say(`${p.id}: ${what}`);
    const variants = rows.variants.filter((v) => v.productId === p.id);
    if (!SLUG.test(p.slug)) at(`its slug "${p.slug}" is not lower-case words joined by hyphens`);
    if (!(MARKET_CATEGORIES as readonly string[]).includes(p.category)) at(`its category "${p.category}" is none of the store's`);
    if (!cents(p.price) || p.price <= 0 || !shopPrice(p.price)) at(`its price ${p.price} is not a shop price (ending .00, .95 or .99)`);
    if (p.compareAtPrice !== null && p.compareAtPrice <= p.price) at(`its regular price ${p.compareAtPrice} is not more than its sale price ${p.price}`);
    if (p.finalSale && p.compareAtPrice === null) at("it is on clearance at its regular price");
    if (!oneSentence(p.summary)) at("its summary is not one sentence");
    if (p.description.length < 60) at("its description is too short to describe it");
    if (BANNED.test(`${p.name} ${p.summary} ${p.description} ${p.details.join(" ")}`)) at("its copy says what a shop would not");
    if (p.details.length < 2) at("it lists fewer than two details");
    if (p.specs.noiseCancelling !== p.details.includes("Active noise cancelling")) at('"Active noise cancelling" is in its details exactly when its specs say so, and here they disagree');
    if (p.specs.wireless !== p.specs.codecs.length > 0) at("a wireless product names its codecs and a wired one names none");
    if (!/^img\/[a-z0-9-]+\.jpg$/.test(p.image)) at(`its image "${p.image}" is not a photograph under img/`);
    if (p.warrantyMonths !== 12 && p.warrantyMonths !== 24) at(`its warranty of ${p.warrantyMonths} months is neither 12 nor 24`);
    if (p.limitPerCustomer !== null && (!Number.isInteger(p.limitPerCustomer) || p.limitPerCustomer < 1)) at("its per-customer limit is not a whole number of units");
    if (p.releasedOn > today) at(`it is released on ${p.releasedOn}, after today`);
    if (variants.length === 0) at("it has no variant to buy");
    if (!variants.some((v) => v.stock > 0 || v.backOrderShipsOn !== null)) at("it cannot be ordered in any variant");
    if (duplicates(variants.map((v) => `${v.colour}/${v.size}`)).length > 0) at("two of its variants are the same colour and size");
    for (const v of variants) {
      if (!cents(v.price) || v.price < p.price) at(`variant ${v.id} costs ${v.price}, less than the product's ${p.price}`);
      if (!Number.isInteger(v.stock) || v.stock < 0) at(`variant ${v.id} has ${v.stock} in stock`);
      if (v.backOrderShipsOn !== null && (v.stock > 0 || v.backOrderShipsOn <= today)) at(`variant ${v.id} is on back-order with stock on hand, or for a day that is not after today`);
    }
    if (p.rating < 1 || p.rating > 5 || p.reviewCount !== p.ratingCounts.reduce((a, b) => a + b, 0)) at("its rating is not the average of as many ratings as it says it has");
    if ((p.category === "accessories") !== p.fits.length > 0) at("an accessory names the models it fits, and nothing else does");
    for (const id of p.fits) if (!ids.has(id) || id === p.id) at(`it says it fits ${id}, which is not another product`);
    if ((p.category === "bundles") !== p.includes.length > 0) at("a bundle says what is in it, and nothing else does");
    if (p.includes.length > 0) {
      const parts = p.includes.map((i) => rows.products.find((x) => x.id === i.productId));
      if (parts.some((x) => !x)) at("it includes a product the store does not sell");
      const apart = parts.reduce((sum, x, i) => sum + (x?.compareAtPrice ?? x?.price ?? 0) * (p.includes[i]?.qty ?? 1), 0);
      if ((p.compareAtPrice ?? p.price) >= apart) at(`it costs ${p.compareAtPrice ?? p.price} and its parts cost ${apart} apart: a bundle is cheaper than its parts`);
      // What comes with a bundle fits what it comes with.
      const main = parts[0];
      for (const part of parts.slice(1)) if (part && main && part.category === "accessories" && !marketFits(part, main.id)) at(`it includes ${part.name}, which does not fit ${main.name}`);
    }
    const reviews = rows.reviews.filter((r) => r.productId === p.id);
    if (reviews.length < 3) at(`it shows ${reviews.length} reviews; a product page shows at least three`);
    if (duplicates(reviews.map((r) => r.author)).length > 0) at("one reviewer reviewed it twice");
  }

  for (const r of rows.reviews) {
    if (!ids.has(r.productId)) say(`review ${r.id} is of ${r.productId}, which is not a product`);
    if (r.date >= today) say(`review ${r.id} is dated ${r.date}, not before today`);
    if (BANNED.test(`${r.title} ${r.body}`)) say(`review ${r.id} says what a customer would not`);
  }
  for (const policy of rows.policies) if (BANNED.test(`${policy.title} ${policy.summary} ${policy.body}`)) say(`the ${policy.topic} page says what a shop would not`);
  if (duplicates(rows.promos.map((p) => p.code)).length > 0) say("two promo codes are the same code");
  for (const promo of rows.promos) if (promo.validFrom > promo.validTo || promo.value < 0 || promo.minSpend < 0) say(`promo ${promo.code} has dates or amounts that make no offer`);
  return out;
}
