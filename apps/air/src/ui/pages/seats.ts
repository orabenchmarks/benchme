import type { air } from "@benchme/scenarios";
import { attrs, esc, flowLayout, href, icon, notice, panel, type Html, type PageCtx } from "@benchme/site-ui";
import type { SeatMapView } from "../../domain/ports.js";
import { hiddenFields, slotKind, slotLabel, type Draft } from "../draft.js";
import { FARE_NAME, TYPE_NAME, day, type Places } from "../parts.js";
import { bookSteps, mobileTotal, stepHref, tripRail, type Priced } from "./flow.js";
import { initials, seatLegend, seatMap, type Holder } from "./seatmap.js";

/** A flight of the trip, as the seat page's tabs list them. */
export interface TripFlight {
  flightNumber: string;
  date: string;
  origin: string;
  destination: string;
  departs: string;
}

export interface SeatsData {
  places: Places;
  draft: Draft & { fare: air.FareFamilyId };
  preview: Priced & { cabin: air.Cabin };
  flights: TripFlight[];
  /** The flight whose map is shown, and its map (null when it could not be loaded). */
  on: TripFlight;
  map: SeatMapView | null;
  /** The traveller (slot, from 0) the next seat is for. */
  active: number;
  /** Why the last seat asked for was not given. */
  error?: string | undefined;
  /** Why the map could not be shown, with whether asking again may work. */
  mapProblem?: { message: string; retryable: boolean } | undefined;
}

/** The travellers who take a seat: everyone but lap infants. */
export const seatedSlots = (d: Draft): number[] => d.travellers.map((_, i) => i).filter((i) => slotKind(d, i) !== "infant");

const nameOf = (d: Draft, i: number) => d.travellers[i]?.name || slotLabel(d, i);

/** The address of the seat page on a flight, for a traveller, with the draft as it is. */
export const seatsHref = (ctx: PageCtx, d: Draft, on: string, active: number): string => stepHref(ctx, "Seats", d, { on, for: active + 1 });

export function seatsPage(ctx: PageCtx, s: SeatsData): Html {
  const d = s.draft;
  const seated = seatedSlots(d);
  const held = new Map<string, Holder>();
  for (const i of seated) {
    const seat = d.travellers[i]?.seats[s.on.flightNumber];
    if (seat) held.set(seat, { initials: initials(nameOf(d, i)) || String(i + 1), name: nameOf(d, i), active: i === s.active });
  }
  const tabs = s.flights.length > 1 ? `<nav class="tm-flighttabs" aria-label="Flights">${s.flights.map((f) => `<a${attrs({ class: "tm-flighttab", href: seatsHref(ctx, d, f.flightNumber, s.active), "aria-current": f.flightNumber === s.on.flightNumber ? "true" : undefined })}><strong><span class="tm-flightno">${esc(f.flightNumber)}</span> ${esc(s.places.city(f.origin))} to ${esc(s.places.city(f.destination))}</strong><span>${esc(day(f.date))} · ${esc(f.departs)} · ${esc(String(seated.filter((i) => d.travellers[i]?.seats[f.flightNumber]).length))} of ${seated.length} chosen</span></a>`).join("")}</nav>` : "";
  const who = `<div class="tm-who">${seated
    .map((i) => {
      const seat = d.travellers[i]?.seats[s.on.flightNumber];
      const without = { ...d, travellers: d.travellers.map((t, j) => (j === i ? { ...t, seats: Object.fromEntries(Object.entries(t.seats).filter(([f]) => f !== s.on.flightNumber)) } : t)) };
      return `<div class="tm-who__row"><a${attrs({ class: "tm-who__item", href: seatsHref(ctx, d, s.on.flightNumber, i), "aria-current": i === s.active ? "true" : undefined })}><span class="tm-who__dot">${esc(initials(nameOf(d, i)) || String(i + 1))}</span><span class="tm-who__name">${esc(nameOf(d, i))}<span>${esc(TYPE_NAME[slotKind(d, i)])}${i === s.active ? " · choosing now" : ""}</span></span><span class="tm-who__seat${seat ? "" : " is-none"}">${esc(seat ?? "No seat")}</span></a>${seat ? `<a class="tm-who__drop" href="${esc(seatsHref(ctx, without, s.on.flightNumber, i))}">Remove</a>` : ""}</div>`;
    })
    .join("")}</div>`;
  const infants = d.travellers.map((_, i) => i).filter((i) => slotKind(d, i) === "infant");
  const lapNote = infants.length ? `<p class="tm-muted tm-who__lap">${icon("child", "icon icon--sm")} ${esc(infants.map((i) => nameOf(d, i)).join(" and "))} ${infants.length > 1 ? "travel" : "travels"} on a lap, with no seat of their own.</p>` : "";
  const mapBlock = s.map
    ? `<form class="tm-seatmap__form" method="get" action="${esc(href(ctx.prefix, "/book/seats"))}">${hiddenFields(d)}<input type="hidden" name="on" value="${esc(s.on.flightNumber)}"><input type="hidden" name="for" value="${s.active + 1}">${seatMap({ map: s.map, cabin: s.preview.cabin, family: d.fare, held, pickable: true, forName: nameOf(d, s.active) })}</form>`
    : notice({ tone: "warn", title: "The seat map did not load", body: `<p>${esc(s.mapProblem?.message ?? "This flight's seat map is not available.")}</p>${s.mapProblem?.retryable ? `<p><a class="link" href="${esc(seatsHref(ctx, d, s.on.flightNumber, s.active))}">Try again</a></p>` : ""}<p>You can go on without a seat: one is given free at check-in.</p>` });
  const side = `${panel({ title: "Travellers", body: `${who}${lapNote}` })}${s.map ? panel({ title: "Seats on this flight", intro: `${FARE_NAME[d.fare]} fare prices, per seat and flight, before any Tailwind benefit.`, body: seatLegend(s.map, d.fare, s.preview.cabin) }) : ""}`;
  const error = s.error ? notice({ tone: "error", title: "That seat could not be given", body: `<p>${esc(s.error)}</p><p><a class="link" href="${esc(href(ctx.prefix, "/help/seats"))}">Who can sit where</a></p>` }) : "";
  const region = `<div data-live-region="seats" class="tm-seats-region">${error}${tabs}
<section class="tm-seatmap"><div class="tm-seatmap__head"><h2><span class="tm-flightno">${esc(s.on.flightNumber)}</span> · ${esc(s.places.city(s.on.origin))} to ${esc(s.places.city(s.on.destination))}</h2><p>${esc(day(s.on.date))} · ${esc(s.on.departs)}${s.map ? ` · ${esc(s.map.aircraft.name)}` : ""} · choosing for <strong>${esc(nameOf(d, s.active))}</strong></p></div>
<div class="tm-seats"><div>${mapBlock}</div><div class="tm-seats__side">${side}</div></div></section></div>`;
  const next = `<form method="get" action="${esc(href(ctx.prefix, "/book/extras"))}" class="tm-step-actions">${hiddenFields(d)}<button class="btn btn--lg tm-btn-sun" type="submit"><span>Continue to extras</span>${icon("arrow-right", "icon icon--sm")}</button><a class="link" href="${esc(stepHref(ctx, "Passengers", d))}">Back to passengers</a></form>
<p class="tm-muted">Seats are optional. Without one, a seat is given free at check-in${d.fare === "basic" ? "" : ", and on your fare a standard seat chosen now costs nothing"}.</p>`;
  const main = `${mobileTotal(s.preview)}<div data-ui="tm-seatmap">${region}</div>${next}`;
  return `<div class="tm-flow">${flowLayout({ stepper: bookSteps(ctx, "Seats", d), title: "Choose your seats", intro: "Pick a traveller, then a seat. Prices are per seat, per flight.", main, rail: `<div data-live-region="summary">${tripRail(ctx, s.places, s.preview, { named: true })}</div>` })}</div>`;
}
