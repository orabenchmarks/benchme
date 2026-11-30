import type { air } from "@benchme/scenarios";
import { attrs, button, esc, icon, notice, panel, priceBreakdown, query, type Html, type PageCtx } from "@benchme/site-ui";
import type { ChangePreview, SeatMapView } from "../../domain/ports.js";
import { TYPE_NAME, breakdown, day, type Places } from "../parts.js";
import { changeFrame } from "./change.js";
import { initials, seatLegend, seatMap, type Holder } from "./seatmap.js";
import type { TripFlight } from "./seats.js";
import { tripHref } from "./trip-parts.js";

/**
 * Seats on a trip already booked. The seats asked for so far ride in the address (`s-<passenger>-<flight>`), each one
 * held to the rules as it is picked (a priced change, nothing kept), until "See the price" asks for the change's quote.
 */
export type Pending = Record<string, string>;
export const pendingKey = (passengerId: string, flight: string) => `s-${passengerId}-${flight}`;

export function pendingOf(values: Record<string, string | string[] | undefined>): Pending {
  const out: Pending = {};
  for (const [k, v] of Object.entries(values)) {
    const seat = (Array.isArray(v) ? v[0] : v)?.trim().toUpperCase();
    if (/^s-p\d+-[A-Z0-9]+$/i.test(k) && seat && /^\d{1,2}[A-Z]$/.test(seat)) out[k.toLowerCase().replace(/-([a-z0-9]+)$/, (_m, f: string) => `-${f.toUpperCase()}`)] = seat;
  }
  return out;
}

/** The pending seats as the change the rules price. */
export function seatsRequest(p: Pending): air.TripChangeRequest["seats"] {
  return Object.entries(p).map(([k, seat]) => {
    const [, passengerId, flightNumber] = /^s-(p\d+)-(.+)$/.exec(k) as RegExpExecArray;
    return { passengerId: passengerId as string, flightNumber: flightNumber as string, seat };
  });
}

export interface TripSeatsData {
  trip: air.TripView;
  places: Places;
  flights: TripFlight[];
  on: TripFlight;
  map: SeatMapView | null;
  mapProblem?: string | undefined;
  active: string;
  pending: Pending;
  /** What the pending seats would cost, as the rules priced them. */
  price: ChangePreview | null;
  error?: string | undefined;
}

export function tripSeatsPage(ctx: PageCtx, d: TripSeatsData): Html {
  const t = d.trip;
  const seated = t.passengers.filter((p) => p.type !== "infant");
  const seatOf = (p: air.TripPassenger, flight: string) => d.pending[pendingKey(p.id, flight)] ?? p.seats.find((s) => s.flightNumber === flight)?.seat;
  const here = (more: Record<string, string>) => tripHref(ctx, t.id, `/seats${query({ ...d.pending, on: d.on.flightNumber, ...more })}`);
  const held = new Map<string, Holder>();
  for (const p of seated) {
    const seat = seatOf(p, d.on.flightNumber);
    if (seat) held.set(seat, { initials: initials(p.name), name: p.name, active: p.id === d.active });
  }
  const tabs = d.flights.length > 1 ? `<nav class="tm-flighttabs" aria-label="Flights">${d.flights.map((f) => `<a${attrs({ class: "tm-flighttab", href: tripHref(ctx, t.id, `/seats${query({ ...d.pending, on: f.flightNumber, for: d.active })}`), "aria-current": f.flightNumber === d.on.flightNumber ? "true" : undefined })}><strong><span class="tm-flightno">${esc(f.flightNumber)}</span> ${esc(d.places.city(f.origin))} to ${esc(d.places.city(f.destination))}</strong><span>${esc(day(f.date))} · ${esc(f.departs)}</span></a>`).join("")}</nav>` : "";
  const who = `<div class="tm-who">${seated
    .map((p) => {
      const seat = seatOf(p, d.on.flightNumber);
      const changed = d.pending[pendingKey(p.id, d.on.flightNumber)] !== undefined;
      return `<a${attrs({ class: "tm-who__item", href: here({ for: p.id }), "aria-current": p.id === d.active ? "true" : undefined })}><span class="tm-who__dot">${esc(initials(p.name))}</span><span class="tm-who__name">${esc(p.name)}<span>${esc(TYPE_NAME[p.type])}${changed ? " · new seat" : ""}</span></span><span class="tm-who__seat${seat ? "" : " is-none"}">${esc(seat ?? "No seat")}</span></a>`;
    })
    .join("")}</div>`;
  const hidden = Object.entries(d.pending).map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join("");
  const map = d.map
    ? `<form method="get" action="${esc(tripHref(ctx, t.id, "/seats"))}">${hidden}<input type="hidden" name="on" value="${esc(d.on.flightNumber)}"><input type="hidden" name="for" value="${esc(d.active)}">${seatMap({ map: d.map, cabin: t.cabin, family: t.fareFamily, held, pickable: true, forName: seated.find((p) => p.id === d.active)?.name })}</form>`
    : notice({ tone: "warn", title: "The seat map did not load", body: `<p>${esc(d.mapProblem ?? "Try again in a moment.")}</p><p><a class="link" href="${esc(here({ for: d.active }))}">Try again</a></p>` });
  const price = d.price?.ok ? priceBreakdown({ lines: breakdown(d.price.priceLines, d.places), total: { label: "To pay", amount: d.price.due } }) : `<p class="tm-muted">Pick a seat to see what it costs.</p>`;
  const confirm = Object.keys(d.pending).length
    ? `<form method="post" action="${esc(tripHref(ctx, t.id, "/change"))}" class="tm-stack"><input type="hidden" name="kind" value="seats">${hidden}${button({ label: "Keep these seats", block: true, attrs: { class: "btn btn--primary btn--block tm-btn-sun" } })}</form><p><a class="link" href="${esc(tripHref(ctx, t.id, `/seats?on=${d.on.flightNumber}`))}">Start again</a></p>`
    : "";
  const side = `${panel({ title: "Travellers", body: who })}${panel({ title: "New seats", body: `${price}${confirm}` })}${d.map ? panel({ title: "Seats on this flight", body: seatLegend(d.map, t.fareFamily, t.cabin) }) : ""}`;
  const error = d.error ? notice({ tone: "error", title: "That seat could not be given", body: `<p>${esc(d.error)}</p>` }) : "";
  const main = `<div data-ui="tm-seatmap"><div data-live-region="seats">${error}${tabs}<section class="tm-seatmap"><div class="tm-seatmap__head"><h2><span class="tm-flightno">${esc(d.on.flightNumber)}</span> · ${esc(d.places.city(d.on.origin))} to ${esc(d.places.city(d.on.destination))}</h2><p>${esc(day(d.on.date))} · ${esc(d.on.departs)}${d.map ? ` · ${esc(d.map.aircraft.name)}` : ""}</p></div>
<div class="tm-seats"><div>${map}</div><div class="tm-seats__side">${side}</div></div></section></div></div><p class="tm-muted">${icon("info", "icon icon--xs")} A dearer seat costs the difference; moving to a cheaper one gives nothing back. Nothing changes until you confirm the price.</p>`;
  return changeFrame(ctx, t, d.places, { title: "Choose or change seats", intro: "Pick a traveller, then a seat. You see the price before anything changes.", main });
}
