import { tablesRules as rules, type TablesTypes as T } from "@benchme/scenarios";
import { breadcrumb, esc, gallery, href, icon, sectionHead, type Html, type PageCtx } from "@benchme/site-ui";
import { PhotoPicker, type PhotoBook } from "../photos.js";
import { pic, restaurantCard, searchHref } from "../parts.js";
import { CUISINE, priceBand, rating, sentence } from "../words.js";
import { bookingBox, type BookState } from "./restaurant-book.js";
import { aboutBlock, hoursBlock, menuBlock, policyBlock, seatingBlock, setMenusBlock } from "./restaurant-info.js";

export interface RestaurantData {
  /** The restaurant as every door shows it (its read is recorded). */
  view: rules.RestaurantView;
  /** The same restaurant as it is kept: the structured policy the page states in plain words. */
  row: T.Restaurant;
  menu: T.MenuItem[];
  suits?: T.DishSuits | undefined;
  book: BookState;
  photos: PhotoBook;
  nearby: rules.RestaurantCard[];
}

function todayLine(row: T.Restaurant, today: string): string {
  const closed = rules.closedOn(row, today);
  if (closed) return `Closed today: ${closed.reason.replace(/^closed /, "")}`;
  const sittings = rules.servicesOn(row, today);
  return `Open today${sittings.map((s) => `, ${s.name} ${s.hours.opens}–${s.hours.lastSeating}`).join("")}`;
}

/** A restaurant's own page: its pictures, what it is, its menu and rooms and rules, and the box that books it. */
export function restaurantPage(ctx: PageCtx, d: RestaurantData): Html {
  const { view, row } = d;
  const shots = d.photos.gallery(view.id);
  const picker = new PhotoPicker();
  picker.mark(...shots);
  const crumbs = breadcrumb([{ label: "Restaurants", href: searchHref(ctx, {}) }, { label: view.city, href: searchHref(ctx, { city: view.city }) }, { label: view.neighbourhood, href: searchHref(ctx, { city: view.city, neighbourhood: view.neighbourhood }) }, { label: view.name }]);
  const head = `<header class="tt-rest__head"><div><p class="eyebrow">${esc(CUISINE[view.cuisine])} · ${esc(view.neighbourhood)}, ${esc(view.city)}</p><h1 class="tt-rest__name">${esc(view.name)}</h1>
<p class="tt-rest__meta">${rating(view.rating, view.reviews)}<span class="tt-dot" aria-hidden="true">·</span>${priceBand(view.priceBand)}<span class="tt-dot" aria-hidden="true">·</span><span>about $${view.typicalSpend} a head</span></p><p class="tt-rest__address">${icon("pin", "icon icon--sm")}<span>${esc(view.address)}</span></p></div>
<p class="tt-rest__today">${icon("clock", "icon icon--sm")}<span>${esc(sentence(todayLine(row, ctx.today)))}</span></p></header>`;
  const nav = `<nav class="tt-rest__nav" aria-label="On this page"><ul>${[["about", "About"], ["menu", "Menu"], ...(view.setMenus.length ? [["set-menus", "Set menus"]] : []), ["hours", "Hours"], ["seating", "Seating"], ["good-to-know", "Good to know"], ["book", "Book"]].map(([id, label]) => `<li><a href="#${id}">${label}</a></li>`).join("")}</ul></nav>`;
  const main = [aboutBlock(view, row), menuBlock(ctx, view, d.menu, d.suits, d.book.asking), setMenusBlock(ctx, view, d.book.asking), hoursBlock(view, ctx.today), seatingBlock(view, row, ctx.today), policyBlock(view, row)].join("");
  const nearby = d.nearby.length
    ? `<section class="section section--alt" data-section="nearby"><div class="container">${sectionHead({ eyebrow: "Nearby", title: `More in ${view.neighbourhood === d.nearby[0]?.neighbourhood ? view.neighbourhood : view.city}`, link: { label: `All of ${view.city}`, href: searchHref(ctx, { city: view.city }) } })}<div class="tt-tiles">${d.nearby
        .slice(0, 4)
        .map((c) => restaurantCard(ctx, c, { photo: picker.take(d.photos.candidates(c.id, c.cuisine)), looking: { ...d.book.asking, time: undefined }, variant: "tile" }))
        .join("")}</div></div></section>`
    : "";
  return `<div class="container tt-rest">${crumbs}${head}${gallery({ images: shots.map((s) => pic(ctx, s)), label: `Photographs of ${view.name}` })}${nav}
<div class="tt-rest__grid"><div class="tt-rest__main">${main}</div><aside class="tt-rest__aside">${bookingBox(ctx, row, d.book)}</aside></div></div>${nearby}
<p class="visually-hidden"><a href="${esc(href(ctx.prefix, "/restaurants"))}">Back to all restaurants</a></p>`;
}
