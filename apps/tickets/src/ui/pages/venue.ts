import type { TicketsEvent, TicketsVenue } from "@benchme/scenarios";
import { breadcrumb, button, date, esc, href, icon, money, plural, type Html, type PageCtx } from "@benchme/site-ui";
import type { ShowtimeView, VenueView } from "../../services/views.js";
import { ageBadge, dayLabel, eventHref, photoPlaces, posterOf, runtime, timeButton, venueHref, venuePhoto } from "../parts.js";

const ROOM: Readonly<Record<string, string>> = { standard: "Standard screen", large: "Vista large-format screen", theatre: "Playhouse: stalls, circle and balcony", hall: "Concert hall with a standing floor" };

export function venuesPage(ctx: PageCtx, venues: readonly VenueView[]): Html {
  const cities = [...new Set(venues.map((v) => v.city))];
  const places = photoPlaces(venues);
  const blocks = cities
    .map((city) => {
      const here = venues.filter((v) => v.city === city);
      return `<section class="tk-vcity" id="${esc(city.toLowerCase())}"><h2 class="tk-vcity__name">${esc(city)}</h2><ul class="tk-venues tk-venues--list">${here
        .map((v) => {
          const photo = venuePhoto(ctx, v, places.get(v.id));
          const seats = v.screens.reduce((n, s) => n + s.seats + s.standing, 0);
          return `<li class="tk-venue"><a class="tk-venue__link" href="${esc(venueHref(ctx, v.id))}"><span class="tk-venue__media"><img src="${esc(photo.src)}" alt="${esc(photo.alt)}" loading="lazy" decoding="async"></span><span class="tk-venue__body"><span class="tk-venue__city">${esc(v.kind === "cinema" ? "Cinema" : "Live venue")} · ${esc(v.neighbourhood)}</span><span class="tk-venue__name">${esc(v.name)}</span><span class="tk-venue__meta">${esc(v.address)}</span><span class="tk-venue__meta">${esc(v.kind === "cinema" ? plural(v.screens.length, "screen") : (ROOM[v.screens[0]?.kind ?? ""] ?? ""))} · ${esc(seats.toLocaleString("en-US"))} places${v.access.stepFree ? " · step-free" : ""}</span></span></a></li>`;
        })
        .join("")}</ul></section>`;
    })
    .join("");
  return `<div class="tk-listing-head"><div class="container"><p class="tk-eyebrow">Twelve cinemas, nine stages</p><h1 class="tk-listing-head__title">Cinemas and venues</h1><nav class="tk-jump" aria-label="Cities"><ul>${cities.map((c) => `<li><a href="#${esc(c.toLowerCase())}">${esc(c)}</a></li>`).join("")}</ul></nav></div></div><div class="container tk-vcities">${blocks}</div>`;
}

export interface VenueData {
  venue: TicketsVenue;
  summary: VenueView | undefined;
  times: ShowtimeView[];
  day: string | undefined;
  days: string[];
  events: Map<string, TicketsEvent>;
}

export function venuePage(ctx: PageCtx, d: VenueData): Html {
  const v = d.venue;
  const photo = venuePhoto(ctx, { id: v.id, kind: v.kind, screens: v.screens });
  const a = v.access;
  const facts = [
    { ok: a.stepFree, label: "Step-free from the street" },
    { ok: a.lift, label: "Lift to every level with seats" },
    { ok: a.accessibleToilets, label: "Accessible toilets" },
    { ok: a.hearingLoop, label: "Hearing loop" },
  ];
  const rooms = (d.summary?.screens ?? []).map((s) => `<li><span class="tk-room__name">${esc(s.name)}</span><span class="tk-room__meta">${esc(ROOM[s.kind] ?? s.kind)} · ${esc(s.seats ? plural(s.seats, "seat") : "")}${s.standing ? `${s.seats ? " and " : ""}${s.standing} standing` : ""}${s.wheelchairSpaces ? ` · ${plural(s.wheelchairSpaces, "wheelchair space")}` : ""}</span></li>`).join("");
  const hero = `<section class="tk-vhero"><img class="tk-vhero__img" src="${esc(photo.src)}" alt="${esc(photo.alt)}" fetchpriority="high"><div class="container tk-vhero__inner">${breadcrumb([{ label: "Cinemas and venues", href: href(ctx.prefix, "/venues") }, { label: v.city, href: href(ctx.prefix, `/venues#${v.city.toLowerCase()}`) }, { label: v.name }])}<p class="tk-eyebrow">${esc(v.kind === "cinema" ? "Cinema" : "Live venue")} · ${esc(v.neighbourhood)}, ${esc(v.city)}</p><h1 class="tk-vhero__title">${esc(v.name)}</h1><p class="tk-vhero__text">${esc(v.about)}</p><p class="tk-vhero__addr">${icon("pin", "icon icon--sm")}<span>${esc(v.address)}, ${esc(v.city)}</span></p></div></section>`;
  const strip = `<nav class="tk-days" aria-label="Day"><ul>${d.days
    .map((x) => `<li><a class="tk-day"${x === d.day ? ' aria-current="date"' : ""} href="${esc(`${venueHref(ctx, v.id)}?date=${x}#on`)}"><span class="tk-day__dow">${esc(dayLabel(x, ctx.today).replace(/ \d.*$/, ""))}</span><span class="tk-day__n">${esc(String(Number(x.slice(8))))}</span><span class="tk-day__m">${esc(date(x, "short").slice(-3))}</span></a></li>`)
    .join("")}</ul></nav>`;
  const byEvent = [...new Set(d.times.map((t) => t.eventId))];
  const on = byEvent
    .map((id) => {
      const at = d.times.filter((t) => t.eventId === id);
      const first = at[0] as ShowtimeView;
      const e = d.events.get(id);
      return `<article class="tk-vrow"><a class="tk-vrow__poster" href="${esc(eventHref(ctx, id))}" tabindex="-1" aria-hidden="true">${posterOf(ctx, e ?? { id, kind: first.kind, title: first.title, genre: "" })}</a><div class="tk-vrow__body"><h3 class="tk-vrow__title"><a href="${esc(eventHref(ctx, id))}">${esc(first.title)}</a></h3><p class="tk-vrow__facts">${ageBadge(first.ageRule)}<span>${esc(runtime(first.runtimeMinutes))}</span></p><div class="tk-times">${at.map((t) => timeButton(ctx, t)).join("")}</div></div></article>`;
    })
    .join("");
  const side = `<aside class="tk-about"><section class="tk-panel"><h2 class="tk-panel__title">Getting in</h2><ul class="tk-access">${facts.map((f) => `<li class="${f.ok ? "is-yes" : "is-no"}">${icon(f.ok ? "check" : "close", "icon icon--sm")}<span>${esc(f.label)}</span></li>`).join("")}</ul><p class="tk-access__notes">${esc(a.notes)}</p><a class="arrow-link" href="${esc(href(ctx.prefix, "/help/accessibility"))}"><span>Accessibility at Orrowen</span>${icon("arrow-right", "icon icon--sm")}</a></section>
<section class="tk-panel"><h2 class="tk-panel__title">${v.kind === "cinema" ? "Screens" : "The house"}</h2><ul class="tk-rooms">${rooms}</ul></section>
<section class="tk-panel"><h2 class="tk-panel__title">Parking</h2><p>${v.parking ? `${esc(v.parking.note)} Add it to an order for ${esc(money(v.parking.price, { cents: true }))}.` : "No parking at the venue."}</p></section></aside>`;
  const main = `<section class="tk-von" id="on"><div class="tk-showtimes__head"><h2 class="tk-section-title">On at ${esc(v.name)}</h2></div>${strip}${on || `<p class="tk-muted">Nothing on this day.</p>`}${button({ label: `Everything on in ${v.city}`, href: href(ctx.prefix, `/whats-on?city=${encodeURIComponent(v.city)}`), variant: "secondary" })}</section>`;
  return `${hero}<div class="container tk-ev-body">${main}${side}</div>`;
}
