import type { TicketsEvent } from "@benchme/scenarios";
import { button, date, esc, href, icon, money, plural, sectionHead, type Html, type PageCtx } from "@benchme/site-ui";
import type { EventSummary } from "../../services/catalog.js";
import type { VenueView } from "../../services/views.js";
import { KIND_LABEL, ageBadge, artHref, dayLabel, dotted, eventHref, languageLine, listingHref, photoPlaces, posterOf, runtime, venueHref, venuePhoto } from "../parts.js";

export interface HomeData {
  slides: { summary: EventSummary; event: TicketsEvent }[];
  cities: { city: string; cinemas: number; live: number }[];
  films: EventSummary[];
  live: EventSummary[];
  events: Map<string, TicketsEvent>;
  picks: { label: string; text: string; count: number; href: string; icon: string }[];
  venues: VenueView[];
  monthName: string;
  subscribed: boolean;
}

function slide(ctx: PageCtx, s: HomeData["slides"][number], i: number, n: number): Html {
  const e = s.event;
  const where = s.summary.cities.length > 1 ? `${s.summary.cities.length} cities` : s.summary.cities[0];
  const eyebrow = e.kind === "film" ? "Now showing" : `${KIND_LABEL[e.kind]} · ${s.summary.showings} ${s.summary.showings === 1 ? "night" : "nights"}`;
  return `<article class="tk-slide${i === 0 ? " is-active" : ""}" id="slide-${i + 1}" aria-roledescription="slide" aria-label="${i + 1} of ${n}: ${esc(e.title)}"${i === 0 ? "" : ' data-later'}>
<img class="tk-slide__art" src="${esc(artHref(ctx, e, "backdrop"))}" alt="" width="1600" height="900"${i === 0 ? ' fetchpriority="high"' : ' loading="lazy"'}>
<div class="container tk-slide__inner"><div class="tk-slide__copy"><p class="tk-eyebrow">${esc(eyebrow)}</p>
<h2 class="tk-slide__title"><a href="${esc(eventHref(ctx, e.id))}">${esc(e.title)}</a></h2><p class="tk-slide__tagline">${esc(e.tagline)}</p>
<p class="tk-slide__facts">${ageBadge(e.ageRule)}<span>${esc(dotted([e.genre[0]?.toUpperCase() + e.genre.slice(1), runtime(e.runtimeMinutes), e.kind === "film" ? languageLine(e) : null]))}</span></p>
<p class="tk-slide__when">${icon("calendar", "icon icon--sm")}<span>${s.summary.next ? `Next: ${esc(/^To/.test(dayLabel(s.summary.next.date, ctx.today)) ? dayLabel(s.summary.next.date, ctx.today).toLowerCase() : dayLabel(s.summary.next.date, ctx.today))} at ${esc(s.summary.next.time)} in ${esc(s.summary.next.city)}` : "On now"} · ${esc(String(where))}${s.summary.fromPrice !== null ? ` · from ${esc(money(s.summary.fromPrice, { cents: true }))}` : ""}</span></p>
<div class="tk-slide__actions">${button({ label: "Get tickets", href: eventHref(ctx, e.id), size: "lg", icon: "ticket" })}${button({ label: e.kind === "film" ? "All films" : "All live shows", href: listingHref(ctx, { kind: e.kind === "film" ? "film" : "live" }), variant: "ghost", size: "lg" })}</div></div>
<a class="tk-slide__poster" href="${esc(eventHref(ctx, e.id))}" tabindex="-1" aria-hidden="true">${posterOf(ctx, e, { eager: i === 0 })}</a></div></article>`;
}

function hero(ctx: PageCtx, d: HomeData): Html {
  const n = d.slides.length;
  const dots = d.slides.map((s, i) => `<li><a class="tk-dot${i === 0 ? " is-active" : ""}" href="#slide-${i + 1}" data-slide="${i}"><span class="tk-dot__n">0${i + 1}</span><span class="tk-dot__t">${esc(s.event.title)}</span></a></li>`).join("");
  return `<section class="tk-hero" data-ui="carousel" aria-roledescription="carousel" aria-label="Featured this week" data-section="hero"><h1 class="visually-hidden">Orrowen: films, concerts, theatre and comedy in six cities</h1>
<div class="tk-hero__track">${d.slides.map((s, i) => slide(ctx, s, i, n)).join("")}</div>
<div class="container tk-hero__nav"><ol class="tk-dots">${dots}</ol></div></section>`;
}

function cityBar(ctx: PageCtx, d: HomeData): Html {
  const pills = d.cities.map((c) => `<li><a class="tk-city" href="${esc(listingHref(ctx, { city: c.city }))}"><span class="tk-city__name">${esc(c.city)}</span><span class="tk-city__meta">${esc(dotted([c.cinemas ? plural(c.cinemas, "cinema") : "", c.live ? plural(c.live, "stage") : ""]))}</span></a></li>`).join("");
  return `<section class="tk-cities" aria-label="Choose your city"><div class="container tk-cities__inner"><p class="tk-cities__label">${icon("pin", "icon icon--sm")}<span>What's on in</span></p><ul class="tk-cities__list">${pills}</ul></div></section>`;
}

function filmCard(ctx: PageCtx, s: EventSummary, e: TicketsEvent | undefined): Html {
  return `<li class="tk-card"><a class="tk-card__link" href="${esc(eventHref(ctx, s.id))}">${posterOf(ctx, e ?? s)}<span class="tk-card__body"><span class="tk-card__title">${esc(s.title)}</span>
<span class="tk-card__meta">${ageBadge(s.ageRule)}<span>${esc(dotted([runtime(s.runtimeMinutes), s.formats.includes("large") ? "Vista" : s.formats.includes("3d") ? "3D" : null]))}</span></span></span></a></li>`;
}

function liveCard(ctx: PageCtx, s: EventSummary, e: TicketsEvent | undefined): Html {
  const performer = e?.people.find((p) => p.role === "Performer" || p.role === "Company")?.name;
  return `<li class="tk-live"><a class="tk-live__link" href="${esc(eventHref(ctx, s.id))}"><span class="tk-live__poster">${posterOf(ctx, e ?? s)}</span><span class="tk-live__body"><span class="tk-live__kind">${esc(KIND_LABEL[s.kind] ?? s.kind)} · ${esc(s.genre)}</span>
<span class="tk-live__title">${esc(s.title)}</span>${performer && !s.title.includes(performer) ? `<span class="tk-live__who">${esc(performer)}</span>` : ""}
<span class="tk-live__when">${s.next ? `${esc(date(s.next.date, "short"))} · ${esc(s.next.time)} · ${esc(s.next.city)}` : ""}</span><span class="tk-live__foot"><span>${esc(plural(s.showings, "night"))}${s.cities.length > 1 ? ` in ${s.cities.length} cities` : ""}</span>${s.fromPrice !== null ? `<span class="tk-live__price">from <strong>${esc(money(s.fromPrice, { cents: true }))}</strong></span>` : ""}</span></span></a></li>`;
}

function venueCard(ctx: PageCtx, v: VenueView, nth: number): Html {
  const photo = venuePhoto(ctx, v, nth);
  const seats = v.screens.reduce((n, s) => n + s.seats + s.standing, 0);
  const rooms = v.kind === "cinema" ? `${plural(v.screens.length, "screen")}${v.screens.some((s) => s.kind === "large") ? " · Vista" : ""}` : v.screens[0]?.kind === "hall" ? "Concert hall · standing floor" : "Playhouse · stalls, circle, balcony";
  return `<li class="tk-venue"><a class="tk-venue__link" href="${esc(venueHref(ctx, v.id))}"><span class="tk-venue__media"><img src="${esc(photo.src)}" alt="${esc(photo.alt)}" loading="lazy" decoding="async"></span><span class="tk-venue__body"><span class="tk-venue__city">${esc(v.city)}</span><span class="tk-venue__name">${esc(v.name)}</span><span class="tk-venue__meta">${esc(dotted([rooms, `${seats.toLocaleString("en-US")} places`]))}</span></span></a></li>`;
}

export function homePage(ctx: PageCtx, d: HomeData): Html {
  const picks = `<section class="section tk-picks" data-section="quick-picks"><div class="container">${sectionHead({ eyebrow: "Plan a night", title: "When are you free?" })}<ul class="tk-picks__list">${d.picks
    .map((p) => `<li><a class="tk-pick" href="${esc(p.href)}">${icon(p.icon)}<span class="tk-pick__label">${esc(p.label)}</span><span class="tk-pick__text">${esc(p.text)}</span><span class="tk-pick__count">${esc(plural(p.count, "event"))}</span></a></li>`)
    .join("")}</ul></div></section>`;
  const films = `<section class="section tk-now" data-section="now-showing"><div class="container">${sectionHead({ eyebrow: "In cinemas", title: "Now showing", intro: "Forty films across twelve cinemas, in 2D, 3D and on the Vista large-format screen.", link: { label: "All films", href: listingHref(ctx, { kind: "film" }) } })}
<ul class="tk-grid">${d.films.map((s) => filmCard(ctx, s, d.events.get(s.id))).join("")}</ul></div></section>`;
  const live = `<section class="section section--alt tk-livesec" data-section="live"><div class="container">${sectionHead({ eyebrow: `On stage in ${d.monthName}`, title: "Live this month", intro: "Concerts, theatre, comedy and shows for families, in nine halls and playhouses.", link: { label: "All live shows", href: listingHref(ctx, { kind: "live" }) } })}
<ul class="tk-lives">${d.live.map((s) => liveCard(ctx, s, d.events.get(s.id))).join("")}</ul></div></section>`;
  const venues = `<section class="section tk-venues-sec" data-section="venues"><div class="container">${sectionHead({ eyebrow: "Where to go", title: "Cinemas and venues", intro: "A flagship in every city, with a neighbourhood screen and a stage or two besides.", link: { label: "All 21 venues", href: href(ctx.prefix, "/venues") } })}
<ul class="tk-venues">${d.venues.map((v) => venueCard(ctx, v, photoPlaces(d.venues).get(v.id) ?? 0)).join("")}</ul></div></section>`;
  const club = `<section class="tk-club" data-section="reel-club"><div class="container tk-club__inner"><div class="tk-club__copy"><p class="tk-eyebrow">Orrowen Reel Club</p><h2 class="tk-club__title">See more.<br>Pay less to book.</h2>
<p class="tk-club__text">One membership for every Orrowen cinema and stage, $9.99 a month.</p>
<ul class="tk-club__list"><li>${icon("check", "icon icon--sm")}<span><strong>No booking fees</strong> on films or live events</span></li><li>${icon("check", "icon icon--sm")}<span><strong>Two free exchanges</strong> in every membership month</span></li><li>${icon("check", "icon icon--sm")}<span><strong>Member prices</strong> on selected screenings, shown beside the usual one</span></li></ul>
<div class="tk-club__actions">${button({ label: "How Reel Club works", href: href(ctx.prefix, "/reel-club"), variant: "light" })}${ctx.user ? button({ label: "Your membership", href: href(ctx.prefix, "/account/membership"), variant: "ghost" }) : ""}</div></div>
<div class="tk-club__card" aria-hidden="true"><span class="tk-club__chip">REEL CLUB</span><span class="tk-club__name">${esc(ctx.user?.name ?? "Your name here")}</span><span class="tk-club__no">MEMBER · 0427 1193</span></div></div></section>`;
  const thanks = d.subscribed ? `<div class="container"><p class="notice notice--ok tk-subscribed" role="status" id="subscribed">${icon("check")}<span class="notice__body">You're on the list. The next Friday reel is on its way.</span></p></div>` : "";
  return `${hero(ctx, d)}${cityBar(ctx, d)}${thanks}${films}${picks}${live}${venues}${club}`;
}
