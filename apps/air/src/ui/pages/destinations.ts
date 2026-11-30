import type { air } from "@benchme/scenarios";
import { attrs, esc, href, icon, picture as img, type Html, type PageCtx } from "@benchme/site-ui";
import { CITY_LINE, cityPhoto } from "../../photos.js";
import { day, flightsHref, picture, price, type Places } from "../parts.js";
import type { CityFare } from "./home.js";

/** Where each city sits on the drawn map: a schematic, Velmora in the middle as the hub it is. */
const AT: Readonly<Record<string, { x: number; y: number; anchor: "start" | "end" | "middle"; dy: number }>> = {
  VLM: { x: 300, y: 200, anchor: "middle", dy: 34 },
  OST: { x: 120, y: 92, anchor: "middle", dy: -18 },
  QLH: { x: 96, y: 300, anchor: "middle", dy: 32 },
  BNM: { x: 300, y: 352, anchor: "middle", dy: 32 },
  TSL: { x: 496, y: 96, anchor: "middle", dy: -18 },
  KRW: { x: 510, y: 300, anchor: "middle", dy: 32 },
};

/** The route map: every pair of cities with a flight between them, the hub's spokes and the direct routes that skip it. */
export function routeMap(places: Places, routes: readonly { a: string; b: string }[], origin: string): Html {
  const lines = routes
    .map(({ a, b }) => {
      const [p, q] = [AT[a], AT[b]];
      if (!p || !q) return "";
      const hub = a === "VLM" || b === "VLM";
      const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 - (hub ? 0 : 36) };
      const lit = a === origin || b === origin;
      return `<path d="M${p.x} ${p.y} Q${mid.x} ${mid.y} ${q.x} ${q.y}" class="tm-map__route${hub ? "" : " tm-map__route--direct"}${lit ? " is-lit" : ""}"/>`;
    })
    .join("");
  const dots = places.airports
    .map((a) => {
      const p = AT[a.code];
      if (!p) return "";
      return `<g class="tm-map__city${a.code === origin ? " is-origin" : ""}${a.hub ? " is-hub" : ""}"><circle cx="${p.x}" cy="${p.y}" r="${a.hub ? 11 : 7}"/><text x="${p.x}" y="${p.y + p.dy}" text-anchor="${p.anchor}"><tspan class="tm-map__name">${esc(a.city)}</tspan><tspan class="tm-map__code" dx="6">${esc(a.code)}</tspan></text></g>`;
    })
    .join("");
  return `<svg class="tm-map" viewBox="0 0 600 400" role="img" aria-label="${esc(`Route map: ${routes.map((r) => `${places.city(r.a)} to ${places.city(r.b)}`).join(", ")}`)}"><defs><pattern id="tm-grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" class="tm-map__gridline"/></pattern></defs><rect width="600" height="400" fill="url(#tm-grid)" class="tm-map__bg"/>${lines}${dots}</svg>`;
}

export interface DestinationsData {
  places: Places;
  origin: air.Airport;
  fares: CityFare[];
  routes: { a: string; b: string }[];
}

export function destinationsPage(ctx: PageCtx, d: DestinationsData): Html {
  const hub = d.places.airports.find((a) => a.hub)?.code ?? "";
  const direct = d.routes.filter((r) => r.a !== hub && r.b !== hub);
  const origins = d.places.airports.map((a) => `<li><a${attrs({ class: "tm-chip", href: href(ctx.prefix, `/destinations?origin=${a.code}`), "aria-current": a.code === d.origin.code ? "true" : undefined })}>${esc(a.city)}</a></li>`).join("");
  const cards = d.fares
    .map((c) => {
      const a = c.airport;
      const link = c.date ? flightsHref(ctx, { from: d.origin.code, to: a.code, depart: c.date, adults: 1, children: 0, infants: 0, cabin: "economy" }) : null;
      const direct = d.routes.some((r) => (r.a === d.origin.code && r.b === a.code) || (r.b === d.origin.code && r.a === a.code));
      return `<article class="tm-city"><div class="tm-city__media">${img(picture(ctx, cityPhoto(a.city)))}<span class="tm-city__code">${esc(a.code)}</span></div><div class="tm-city__body"><p class="tm-city__line">${esc(CITY_LINE[a.city] ?? "")}</p><h2 class="tm-city__name">${esc(a.city)}</h2>
<ul class="tm-city__facts"><li>${icon("plane", "icon icon--sm")}${esc(a.name)}</li><li>${icon(direct ? "arrow-right" : "refresh", "icon icon--sm")}${esc(direct ? `Nonstop from ${d.origin.city}` : `Via Velmora from ${d.origin.city}`)}</li>${a.lounge ? `<li>${icon("armchair", "icon icon--sm")}Tallowmere lounge</li>` : ""}</ul>
<p class="tm-city__foot">${c.from !== null && c.date && link ? `<span>One way from <strong>${price(c.from)}</strong><span class="tm-city__when">on ${esc(day(c.date))}</span></span><a class="btn btn--secondary btn--sm" href="${esc(link)}">See flights</a>` : `<span class="tm-muted">No seats in the next four weeks</span>`}</p></div></article>`;
    })
    .join("");
  return `<section class="tm-rhead"><div class="container"><p class="eyebrow">Destinations</p><h1 class="tm-rhead__title">Six cities, one clock</h1><p class="tm-rhead__facts"><span>Every city to Velmora several times a day, and on from there to the rest</span></p></div></section>
<div class="container tm-dest-page"><div class="tm-mapwrap"><div class="tm-mapwrap__map">${routeMap(d.places, d.routes, d.origin.code)}</div><div class="tm-mapwrap__copy"><h2>Our network</h2><p>Velmora is the hub: every other city has a nonstop to it, and a connection through it to everywhere else, from 45 minutes in one terminal.</p>${direct.length ? `<p>${esc(direct.length === 1 ? "One route skips" : `${["", "One", "Two", "Three", "Four", "Five"][direct.length] ?? direct.length} routes skip`)} the hub: ${esc(direct.map((r) => `${d.places.city(r.a)} and ${d.places.city(r.b)}`).join("; "))}.</p>` : ""}<p class="tm-map__legend"><span class="tm-map__key"></span>Through Velmora <span class="tm-map__key tm-map__key--direct"></span>Direct</p></div></div>
<nav class="tm-origins" aria-label="Flying from"><span>Fares from</span><ul>${origins}</ul></nav><div class="tm-cities">${cards}</div>
<p class="tm-muted">Fares are the lowest one-way price for one adult in the next four weeks, with taxes and airport fees.</p></div>`;
}
