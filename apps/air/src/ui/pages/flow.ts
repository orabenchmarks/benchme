import type { air } from "@benchme/scenarios";
import { esc, href, icon, priceBreakdown, stepper, type Html, type PageCtx } from "@benchme/site-ui";
import { draftQuery, type Draft } from "../draft.js";
import { FARE_NAME, TYPE_NAME, breakdown, day, moment, routeBar, usd, type Places } from "../parts.js";

/** The steps of a booking, after the results: what the stepper across the top of each step shows. */
export const BOOK_STEPS = ["Fare", "Passengers", "Seats", "Extras", "Review", "Payment"] as const;
export type BookStep = (typeof BOOK_STEPS)[number];
const PATH: Readonly<Record<BookStep, string>> = { Fare: "/book/fare", Passengers: "/book/passengers", Seats: "/book/seats", Extras: "/book/extras", Review: "/book/review", Payment: "/book/pay" };

/** The address of a step for a draft. */
export const stepHref = (ctx: PageCtx, step: BookStep, d: Draft, more: Record<string, string | number | undefined> = {}): string => href(ctx.prefix, `${PATH[step]}${draftQuery(d, more)}`);

/** The steps across the top, the ones already done linked back (the payment step has no draft to link back with). */
export function bookSteps(ctx: PageCtx, current: BookStep, d: Draft | null): Html {
  const at = BOOK_STEPS.indexOf(current);
  return stepper({ label: "Booking steps", current: at, steps: BOOK_STEPS.map((label, i) => (d && i < at && label !== "Payment" ? { label, href: stepHref(ctx, label, d) } : { label })) });
}

/** What the rail shows of a trip: the priced draft, a quote or a booking alike. */
export type Priced = Pick<air.TripDraft, "fareFamily" | "itineraries" | "passengers" | "priceLines" | "total" | "creditApplied" | "due" | "extras"> & { expiresAt?: string };

const DIRECTION: Readonly<Record<air.Direction, string>> = { outbound: "Out", return: "Back" };

/** On a phone the summary sits under the step: this line at the top says the total, and leads down to it. */
export function mobileTotal(p: Pick<Priced, "total" | "due" | "creditApplied">): Html {
  return `<a class="tm-mtotal" href="#trip-summary"><span>${p.creditApplied > 0 ? "To pay" : "Trip total"}</span><strong>${esc(usd(p.creditApplied > 0 ? p.due : p.total))}</strong><span class="tm-mtotal__more">Price details ${icon("chevron-down", "icon icon--xs")}</span></a>`;
}

/** One direction, small: its day, its times and places, its flights. */
export function railLeg(it: air.TripItinerary, places: Places): Html {
  return `<div class="tm-rail-leg"><p class="tm-rail-leg__head"><span>${esc(DIRECTION[it.direction])} · ${esc(day(it.date))}</span><span>${it.segments.map((s) => `<span class="tm-flightno">${esc(s.flightNumber)}</span>`).join(" ")}</span></p>${routeBar(it, places, { size: "sm" })}</div>`;
}

/**
 * The summary beside every step: the flights, who travels (once named), and the price as the rules' own lines,
 * grouped per flight and adding up to the total. `named` is false while the travellers are still slots: their
 * names are then left out, and the price is the one for the party as counted.
 */
export function tripRail(ctx: PageCtx, places: Places, p: Priced, o: { named: boolean; title?: string; footer?: Html }): Html {
  const seatsOf = (pax: air.TripPassenger) => pax.seats.map((s) => `${s.seat}`).join(", ");
  const people = o.named
    ? `<ul class="tm-rail-pax">${p.passengers.map((pax) => `<li><span>${esc(pax.name)}</span><span>${esc(TYPE_NAME[pax.type])}${pax.seats.length ? ` · ${esc(seatsOf(pax))}` : ""}</span></li>`).join("")}</ul>`
    : "";
  const lines = breakdown(p.priceLines, places);
  const due = p.creditApplied > 0 ? { due: { label: `To pay after ${usd(p.creditApplied)} travel credit`, amount: p.due } } : {};
  const price = priceBreakdown({ lines, total: { label: "Total", amount: p.total }, ...due, footnote: "US dollars. Taxes and airport fees are included above." });
  const held = p.expiresAt ? `<p class="tm-rail-hold">${icon("clock", "icon icon--sm")}<span>This price is held until ${esc(moment(p.expiresAt).slice(-5))} UTC.</span></p>` : "";
  return `<aside class="summary tm-rail" id="trip-summary" aria-label="Your trip"><h2 class="summary__title">${esc(o.title ?? "Your trip")}</h2><div class="tm-rail-route">${p.itineraries.map((it) => railLeg(it, places)).join("")}</div>
<p class="tm-rail-fare"><span class="badge badge--accent">${esc(FARE_NAME[p.fareFamily])}</span></p>${people}<div class="summary__body">${price}</div>${held || o.footer ? `<div class="summary__footer">${held}${o.footer ?? ""}</div>` : ""}</aside>`;
}
