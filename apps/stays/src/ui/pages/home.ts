import { cityProfile, type StaysEvent } from "@benchme/scenarios";
import { button, dateRange, esc, href, icon, money, picture as img, plural, score, sectionHead, tile, type Html, type PageCtx } from "@benchme/site-ui";
import { scoreWord } from "@benchme/scenarios";
import { HERO, LOUNGE, cityPhoto, leadPhoto, type Place } from "../../photos.js";
import type { CityView, StayBrief } from "../../service/stays.js";
import { KIND_LABEL, picture, searchHref, stayHref, staySearchBar } from "../parts.js";

export interface HomeData {
  cities: CityView[];
  picks: StayBrief[];
  places: Map<string, Place>;
  events: StaysEvent[];
  subscribed: boolean;
}

const PROMISES: readonly { icon: string; title: string; text: string }[] = [
  { icon: "shield", title: "Free cancellation", text: "on most flexible rates" },
  { icon: "receipt", title: "The whole price", text: "taxes and fees shown before you pay" },
  { icon: "key", title: "Member rates", text: "up to 12% off at participating stays" },
  { icon: "star", title: "Reviews from guests", text: "who booked and stayed" },
];

const COLLECTIONS: readonly { label: string; params: Record<string, string> }[] = [
  { label: "With a pool", params: { amenities: "pool" } },
  { label: "Apartments with a kitchen", params: { kinds: "apartment" } },
  { label: "Guesthouses", params: { kinds: "guesthouse" } },
  { label: "Step-free rooms", params: { stepFree: "1" } },
  { label: "Breakfast included", params: { breakfast: "1" } },
  { label: "Rated 9 and up", params: { minScore: "9" } },
];

function pickCard(ctx: PageCtx, p: StayBrief, place: Place | undefined): Html {
  const photo = picture(ctx, leadPhoto(p, place ?? { cityIndex: 0, placeInCity: 0 }));
  return `<a class="ls-pick" href="${esc(stayHref(ctx, p.id))}"><span class="ls-pick__media">${img(photo)}</span>
<span class="ls-pick__body"><span class="ls-pick__where">${esc(KIND_LABEL[p.kind])} · ${esc(p.neighbourhood)}, ${esc(p.city)}</span><span class="ls-pick__name">${esc(p.name)}</span>
<span class="ls-pick__foot">${score({ value: p.reviewScore, word: scoreWord(p.reviewScore), count: p.reviewCount, size: "sm" })}<span class="ls-pick__price">from <strong>${esc(money(p.fromNightly))}</strong> a night</span></span></span></a>`;
}

function eventRow(ctx: PageCtx, e: StaysEvent): Html {
  // The night after the event's last night is the morning to leave on.
  const out = new Date(`${e.to}T00:00:00Z`);
  out.setUTCDate(out.getUTCDate() + 1);
  const link = searchHref(ctx, { city: e.city, checkIn: e.from, checkOut: out.toISOString().slice(0, 10), adults: 2 });
  return `<li class="ls-event"><span class="ls-event__when">${esc(dateRange(e.from, e.to))}</span><span class="ls-event__what"><span class="ls-event__name">${esc(e.name)}</span><span class="ls-event__city">${esc(e.city)}</span></span><a class="arrow-link" href="${esc(link)}"><span>Stays for these dates</span>${icon("arrow-right", "icon icon--sm")}</a></li>`;
}

export function homePage(ctx: PageCtx, d: HomeData): Html {
  const cityNames = d.cities.map((c) => c.city);
  const hero = `<section class="ls-hero" data-section="hero"><div class="ls-hero__media">${img(picture(ctx, HERO), { eager: true, sizes: "100vw" })}</div>
<div class="container ls-hero__inner"><div class="ls-hero__copy"><p class="eyebrow">Six cities · ${d.cities.reduce((n, c) => n + c.stays, 0)} places to stay</p>
<h1 class="ls-hero__title">Small hotels, <em>well chosen.</em></h1>
<p class="ls-hero__text">Townhouses, apartments and guesthouses we have slept in ourselves. The price you see is the price you pay.</p></div>
<div class="ls-hero__search">${staySearchBar(ctx, cityNames, {}, { submit: "Find a stay" })}</div></div></section>`;

  const promises = `<section class="ls-promises" aria-label="Why book here"><div class="container"><ul>${PROMISES.map((p) => `<li>${icon(p.icon)}<span><strong>${esc(p.title)}</strong> ${esc(p.text)}</span></li>`).join("")}</ul></div></section>`;

  const destinations = `<section class="section" id="destinations" data-section="destinations"><div class="container">${sectionHead({ eyebrow: "Destinations", title: "Where to next", intro: "Six cities, a few good addresses in each.", link: { label: "All destinations", href: href(ctx.prefix, "/destinations") } })}
<div class="tiles ls-cities">${d.cities
    .map((c) => tile({ href: searchHref(ctx, { city: c.city }), image: picture(ctx, cityPhoto(c.city)), title: c.city, text: cityProfile(c.city).line, meta: `${plural(c.stays, "stay")} · from ${money(c.fromNightly)} a night` }))
    .join("")}</div></div></section>`;

  const picks = `<section class="section section--alt" data-section="picks"><div class="container">${sectionHead({ eyebrow: "Editors' picks", title: "Places we would go back to", intro: "The best-reviewed address in each of four cities, by guests who booked here.", link: { label: "See all stays", href: searchHref(ctx, { sort: "rating" }) } })}
<div class="ls-picks">${d.picks.map((p) => pickCard(ctx, p, d.places.get(p.id))).join("")}</div></div></section>`;

  const events = d.events.length
    ? `<section class="section" data-section="events"><div class="container ls-events">${sectionHead({ eyebrow: "What's on", title: "Worth travelling for", intro: "Rooms go early and cost more while a city has something on. Book ahead." })}<ul class="ls-events__list">${d.events.slice(0, 5).map((e) => eventRow(ctx, e)).join("")}</ul></div></section>`
    : "";

  const member = `<section class="ls-member" data-section="member"><div class="container ls-member__inner"><div class="ls-member__media">${img(picture(ctx, LOUNGE))}</div>
<div class="ls-member__copy"><p class="eyebrow">Larchmere members</p><h2 class="ls-member__title">Sign in, pay less.</h2>
<p>Members get a lower room rate at participating stays, as much as 12% off, shown on every price as soon as you sign in. It costs nothing to join.</p>
<div class="ls-member__actions">${ctx.user ? button({ label: "Find a member rate", href: searchHref(ctx, { sort: "price-low" }), variant: "light" }) : `${button({ label: "Join free", href: href(ctx.prefix, "/signup"), variant: "light" })}${button({ label: "How member rates work", href: href(ctx.prefix, "/help/member-rates"), variant: "ghost" })}`}</div></div></div></section>`;

  const collections = `<section class="section" data-section="collections"><div class="container">${sectionHead({ eyebrow: "Browse", title: "Find the kind of place you like" })}
<ul class="ls-collections">${COLLECTIONS.map((c) => `<li><a href="${esc(searchHref(ctx, c.params))}">${esc(c.label)}${icon("arrow-right", "icon icon--sm")}</a></li>`).join("")}</ul>${
    d.subscribed ? `<p class="notice notice--ok ls-subscribed" role="status" id="subscribed">${icon("check")}<span class="notice__body">Thank you. The next letter is on its way at the start of the month.</span></p>` : ""
  }</div></section>`;

  return `${hero}${promises}${destinations}${picks}${events}${member}${collections}`;
}

/** The destinations page: each city with what it is like and a way in. */
export function destinationsPage(ctx: PageCtx, cities: CityView[]): Html {
  const rows = cities
    .map((c) => {
      const about = cityProfile(c.city);
      return `<article class="ls-destination"><a class="ls-destination__media" href="${esc(searchHref(ctx, { city: c.city }))}">${img(picture(ctx, cityPhoto(c.city)))}</a>
<div class="ls-destination__body"><p class="eyebrow">${esc(about.line)}</p><h2 class="ls-destination__name">${esc(c.city)}</h2><p>${esc(about.about)}</p>
<p class="ls-destination__hoods">${c.neighbourhoods.map((n) => `<a href="${esc(searchHref(ctx, { city: c.city, neighbourhoods: n }))}">${esc(n)}</a>`).join(" · ")}</p>
<p class="ls-destination__foot"><span>${plural(c.stays, "stay")} · from ${esc(money(c.fromNightly))} a night${c.taxPerAdultPerNight > 0 ? ` · city tax ${esc(money(c.taxPerAdultPerNight, { cents: true }))} per adult per night` : " · no city tax"}</span>${button({ label: `Stays in ${c.city}`, href: searchHref(ctx, { city: c.city }), variant: "secondary", size: "sm" })}</p></div></article>`;
    })
    .join("");
  return `<div class="container ls-page-head"><p class="eyebrow">Destinations</p><h1>Six cities, a few good addresses in each</h1><p>We would rather list eight places we know than eight hundred we do not.</p></div><div class="container ls-destinations">${rows}</div>`;
}
