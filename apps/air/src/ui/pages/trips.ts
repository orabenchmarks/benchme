import type { air } from "@benchme/scenarios";
import { badge, button, emptyState, esc, href, icon, notice, pager, picture as img, plural, tabs, type Html, type PageCtx, type PageSlice } from "@benchme/site-ui";
import { cityPhoto } from "../../photos.js";
import { FARE_NAME, day, duration, partyLine, picture, type Places } from "../parts.js";
import { STATE, disruptionLine, tripDates, tripHref, tripTitle } from "./trip-parts.js";

export type TripsTab = "upcoming" | "past" | "cancelled";
export const TRIPS_TABS: readonly TripsTab[] = ["upcoming", "past", "cancelled"];
const TAB_LABEL: Readonly<Record<TripsTab, string>> = { upcoming: "Upcoming", past: "Past", cancelled: "Cancelled" };

/** Which tab a trip belongs on. */
export const tabOf = (t: air.TripView): TripsTab => (t.state === "cancelled" ? "cancelled" : t.state === "completed" ? "past" : "upcoming");

function tripCard(ctx: PageCtx, t: air.TripView, places: Places): Html {
  const counts = { adults: t.passengers.filter((p) => p.type === "adult").length, children: t.passengers.filter((p) => p.type === "child").length, infants: t.passengers.filter((p) => p.type === "infant").length };
  const legs = t.itineraries
    .map((it) => `<li class="tm-tc__leg"><span class="tm-tc__day">${esc(day(it.date))}</span><span class="tm-tc__times"><b>${esc(it.departs)}</b> ${esc(it.origin)} ${icon("arrow-right", "icon icon--xs")} <b>${esc(it.arrives)}</b> ${esc(it.destination)}</span><span class="tm-tc__meta">${it.segments.map((s) => `<span class="tm-flightno">${esc(s.flightNumber)}</span>`).join(" ")} · ${esc(it.stops ? `${plural(it.stops, "stop")}` : "Nonstop")} · ${esc(duration(it.durationMinutes))}</span></li>`)
    .join("");
  const state = STATE[t.state];
  const trouble = t.disruptions.length ? `<p class="tm-tc__alert">${icon("alert", "icon icon--sm")}<span>${esc(disruptionLine(t.disruptions[0] as air.TripDisruption))} Rebook free or cancel for a full refund.</span></p>` : "";
  return `<article class="tm-tc${t.disruptions.length ? " tm-tc--alert" : ""}" data-trip="${esc(t.id)}"><a class="tm-tc__media" href="${esc(tripHref(ctx, t.id))}" tabindex="-1" aria-hidden="true">${img(picture(ctx, cityPhoto(places.city(t.destination))))}</a>
<div class="tm-tc__body"><div class="tm-tc__head"><div><p class="tm-tc__ref">Booking <span class="tm-ref">${esc(t.id)}</span></p><h2 class="tm-tc__title"><a href="${esc(tripHref(ctx, t.id))}">${esc(tripTitle(t, places))}</a></h2><p class="tm-tc__dates">${esc(tripDates(t))} · ${esc(partyLine(counts))} · ${esc(FARE_NAME[t.fareFamily])}</p></div>${badge(state.label, state.tone)}</div>
${trouble}<ul class="tm-tc__legs">${legs}</ul><p class="tm-tc__foot"><a class="arrow-link" href="${esc(tripHref(ctx, t.id))}"><span>${t.state === "upcoming" ? "Manage this trip" : "View this trip"}</span>${icon("arrow-right", "icon icon--sm")}</a></p></div></article>`;
}

export function tripsPage(ctx: PageCtx, d: { tab: TripsTab; counts: Record<TripsTab, number>; slice: PageSlice<air.TripView>; places: Places; flash?: string | undefined }): Html {
  const nav = tabs(
    TRIPS_TABS.map((t) => ({ label: TAB_LABEL[t], href: href(ctx.prefix, `/trips${t === "upcoming" ? "" : `?show=${t}`}`), current: t === d.tab, count: d.counts[t] })),
    "Trips",
  );
  const list = d.slice.items.length
    ? `<div class="tm-tcs">${d.slice.items.map((t) => tripCard(ctx, t, d.places)).join("")}</div>`
    : emptyState({
        icon: "ticket",
        title: d.tab === "upcoming" ? "No trips coming up" : d.tab === "past" ? "No past trips yet" : "No cancelled trips",
        text: d.tab === "upcoming" ? "Trips you book on this account are kept here, ready to change, add to or cancel." : "Trips show here once they have been flown or cancelled.",
        ...(d.tab === "upcoming" ? { action: button({ label: "Book a flight", href: href(ctx.prefix, "/") }) } : {}),
      });
  const pages = pager({ page: d.slice.page, pages: d.slice.pages, hrefFor: (n) => href(ctx.prefix, `/trips?${d.tab === "upcoming" ? "" : `show=${d.tab}&`}page=${n}`), label: "Trip pages" });
  return `${d.flash ? notice({ tone: "ok", body: `<p>${esc(d.flash)}</p>` }) : ""}${nav}${list}${pages}
<p class="tm-muted tm-trips__help">${icon("info", "icon icon--sm")}<span>Booked by phone, or for someone else? A trip shows here only when it was booked on this account. <a class="link" href="${esc(href(ctx.prefix, "/help/special-requests"))}">What we arrange by phone</a></span></p>`;
}
