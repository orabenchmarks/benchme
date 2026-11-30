import { TablesTypes as T, type tablesRules as rules } from "@benchme/scenarios";
import { button, esc, href, icon, picture, plural, sectionHead, type Html, type PageCtx } from "@benchme/site-ui";
import type { Collection } from "../collections.js";
import { HERO, PhotoPicker, cityPhoto, cuisinePhoto, editorial, type PhotoBook } from "../photos.js";
import { pic, restaurantCard, searchHref, tableSearch, type Looking, type Place } from "../parts.js";
import { CUISINE, day } from "../words.js";

export interface HomeRow {
  collection: Collection;
  cards: { card: rules.RestaurantCard; note: string }[];
  looking: Looking;
}

export interface HomeData {
  places: Place[];
  photos: PhotoBook;
  rows: HomeRow[];
  total: number;
  subscribed: boolean;
  /** The signed-in diner's next table, and how many more they have. */
  next: rules.ReservationView | null;
  more: number;
}

/** Searches people make often, as links: a way in for someone who has not decided. */
const POPULAR: readonly { label: string; params: Record<string, string> }[] = [
  { label: "Terraces in Quillhaven", params: { city: "Quillhaven", areas: "terrace" } },
  { label: "Italian in Velmora", params: { city: "Velmora", cuisine: "italian" } },
  { label: "Vegan menus in Tessalind", params: { city: "Tessalind", dietary: "vegan-menu" } },
  { label: "Chef's counters", params: { areas: "counter" } },
  { label: "Step-free in Ostrand", params: { city: "Ostrand", features: "step-free" } },
];

function nextTable(ctx: PageCtx, r: rules.ReservationView, more: number): Html {
  return `<section class="tt-next-table" aria-label="Your next table"><div class="container tt-next-table__inner">${icon("calendar")}<p><span class="tt-next-table__label">Your next table</span><strong>${esc(r.restaurantName)}</strong>, ${esc(day(r.date))} at ${esc(r.time)} · ${esc(plural(r.partySize, "guest"))}${more ? ` · and ${plural(more, "more reservation")}` : ""}</p><a class="arrow-link" href="${esc(href(ctx.prefix, `/reservations/${encodeURIComponent(r.id)}`))}"><span>View or change</span>${icon("arrow-right", "icon icon--sm")}</a></div></section>`;
}

const PROMISES: readonly { icon: string; title: string; text: string }[] = [
  { icon: "receipt", title: "No booking fee", text: "booking a table here is free" },
  { icon: "card", title: "Deposits up front", text: "what a restaurant asks is shown before you pay" },
  { icon: "clock", title: "Held while you decide", text: "your table is kept for five minutes" },
  { icon: "calendar", title: "Change or cancel online", text: "in your reservations, any time" },
];

function cityTiles(ctx: PageCtx, places: readonly Place[]): Html {
  return `<ul class="tt-cities">${places
    .map((p) => {
      const photo = pic(ctx, cityPhoto(p.city));
      return `<li><a class="tt-city" href="${esc(searchHref(ctx, { city: p.city }))}"><span class="tt-city__media">${picture(photo)}</span><span class="tt-city__body"><span class="tt-city__name">${esc(p.city)}</span><span class="tt-city__meta">${plural(p.count, "restaurant")} · ${esc(p.neighbourhoods.slice(0, 3).join(", "))}${p.neighbourhoods.length > 3 ? " and more" : ""}</span></span></a></li>`;
    })
    .join("")}</ul>`;
}

function cuisineTiles(ctx: PageCtx): Html {
  return `<ul class="tt-cuisines">${T.CUISINES.map((c) => `<li><a class="tt-cuisine" href="${esc(searchHref(ctx, { cuisine: c }))}"><span class="tt-cuisine__media">${picture(pic(ctx, cuisinePhoto(c)))}</span><span class="tt-cuisine__name">${esc(CUISINE[c])}</span></a></li>`).join("")}</ul>`;
}

function row(ctx: PageCtx, r: HomeRow, photos: PhotoBook, picker: PhotoPicker, alt: boolean): Html {
  if (r.cards.length === 0) return "";
  const cards = r.cards
    .slice(0, 4)
    .map(({ card, note }) => restaurantCard(ctx, card, { photo: picker.take(photos.candidates(card.id, card.cuisine)), looking: r.looking, variant: "tile", note: note || undefined }))
    .join("");
  return `<section class="section${alt ? " section--alt" : ""} tt-row" data-section="${esc(r.collection.slug)}"><div class="container">${sectionHead({ eyebrow: r.collection.eyebrow, title: r.collection.title, intro: r.collection.intro(ctx.today), link: { label: `See all ${r.cards.length}`, href: href(ctx.prefix, `/collections/${r.collection.slug}`) } })}<div class="tt-tiles">${cards}</div></div></section>`;
}

/** The home page: the search over a photograph, the cities, the cuisines, the guide's collections and a piece from the guide. */
export function homePage(ctx: PageCtx, d: HomeData): Html {
  const picker = new PhotoPicker();
  picker.mark(HERO, ...d.places.map((p) => cityPhoto(p.city)), ...T.CUISINES.map(cuisinePhoto), editorial(0), editorial(2));
  const hero = `<section class="tt-hero" data-section="hero"><div class="tt-hero__media">${picture(pic(ctx, HERO), { eager: true, sizes: "100vw" })}</div>
<div class="container tt-hero__inner"><div class="tt-hero__copy"><p class="eyebrow">${plural(d.total, "restaurant")} · six cities</p>
<h1 class="tt-hero__title">Good tables, <em>kept for you.</em></h1>
<p class="tt-hero__text">Where to eat in six cities, and a table when you get there. See what is free tonight or two months out, hold it while you decide, book it in a minute.</p></div></div>
<div class="container tt-hero__search">${tableSearch(ctx, d.places, {})}<p class="tt-popular"><span>Popular:</span>${POPULAR.map((p) => `<a href="${esc(searchHref(ctx, p.params))}">${esc(p.label)}</a>`).join("")}</p></div></section>${d.next ? nextTable(ctx, d.next, d.more) : ""}`;

  const promises = `<section class="tt-promises" aria-label="Booking with us"><div class="container"><ul>${PROMISES.map((p) => `<li>${icon(p.icon)}<span><strong>${esc(p.title)}</strong> ${esc(p.text)}</span></li>`).join("")}</ul></div></section>`;

  const cities = `<section class="section" data-section="cities"><div class="container">${sectionHead({ eyebrow: "The cities", title: "Six cities, a short list in each", intro: "We list the places we would send a friend to, neighbourhood by neighbourhood.", link: { label: "All restaurants", href: searchHref(ctx, {}) } })}${cityTiles(ctx, d.places)}</div></section>`;

  const cuisines = `<section class="section section--alt" data-section="cuisines"><div class="container">${sectionHead({ eyebrow: "By the plate", title: "What do you feel like?" })}${cuisineTiles(ctx)}</div></section>`;

  const [tonight, ...rest] = d.rows;
  const story = `<section class="tt-story" data-section="guide"><div class="container tt-story__inner"><figure class="tt-story__media">${picture(pic(ctx, editorial(0)))}</figure>
<div class="tt-story__copy"><p class="eyebrow">From the guide</p><h2 class="tt-story__title">What a deposit is for, and when you get it back</h2>
<p>Some restaurants hold a table on a deposit: for a big party, a Friday at eight, a seat at the chef's counter. It comes off your bill on the night, and it comes back in full if you cancel in time. Each restaurant sets its own terms, and we show them before you pay.</p>
<div class="tt-story__links">${button({ label: "How deposits work", href: href(ctx.prefix, "/help/deposits"), variant: "light" })}${button({ label: "Cancelling and changing", href: href(ctx.prefix, "/help/cancellations-and-changes"), variant: "ghost" })}</div></div>
<aside class="tt-story__aside"><figure>${picture(pic(ctx, editorial(2)))}</figure><p class="eyebrow">Eight or more?</p><p class="tt-story__aside-title">Booking for a crowd</p><p>Each restaurant books parties online up to its own limit. Beyond it, many take a private dining request.</p><a class="arrow-link" href="${esc(href(ctx.prefix, "/help/large-parties"))}"><span>Larger parties</span>${icon("arrow-right", "icon icon--sm")}</a></aside></div></section>`;

  const subscribed = d.subscribed ? `<div class="container"><p class="notice notice--ok" role="status" id="subscribed">${icon("check")}<span class="notice__body">Thank you. The next letter arrives at the start of the month.</span></p></div>` : "";
  return `${hero}${promises}${subscribed}${tonight ? row(ctx, tonight, d.photos, picker, false) : ""}${cities}${rest[0] ? row(ctx, rest[0], d.photos, picker, true) : ""}${story}${cuisines}${rest
    .slice(1)
    .map((r, i) => row(ctx, r, d.photos, picker, i % 2 === 1))
    .join("")}`;
}
