import type { air } from "@benchme/scenarios";
import type { Charge } from "@benchme/site-kit";
import { button, esc, href, icon, panel, type Html, type PageCtx } from "@benchme/site-ui";
import { FARE_NAME, dayYear, moment, usd, type Places } from "../parts.js";
import { flightCard, passengerTable, tripHref, tripPrice, tripTitle } from "./trip-parts.js";

/** Where a booking lands: the reference large, the flights, who flies, what was paid and with what, and what comes next. */
export function confirmationPage(ctx: PageCtx, d: { trip: air.TripView; places: Places; aircraft: ReadonlyMap<string, string>; charges: readonly Charge[] }): Html {
  const t = d.trip;
  const paidWith = t.payments
    .map((p) => {
      const charge = d.charges.find((c) => c.id === p.chargeId);
      return `${usd(p.amount)} to ${charge?.method.label ?? "your card"}`;
    })
    .join(", ");
  const first = t.itineraries[0];
  const hero = `<section class="tm-done"><div class="container tm-done__inner"><p class="tm-done__mark">${icon("check")}</p><div><p class="eyebrow">Booking confirmed</p><h1 class="tm-done__title">You're going to ${esc(d.places.city(t.destination))}.</h1>
<p class="tm-done__lead">Your booking reference is <span class="tm-ref tm-ref--xl">${esc(t.id)}</span></p><p class="tm-done__sub">${esc(tripTitle(t, d.places))} · ${esc(first ? dayYear(first.date) : "")} · ${esc(FARE_NAME[t.fareFamily])}</p></div></div></section>`;
  const next = `<ol class="tm-next"><li><strong>Check the details.</strong> Names must match each traveller's passport or ID. A spelling mistake of up to three letters can be put right free in My trips.</li>
<li><strong>Changed your mind?</strong> Until ${esc(moment(t.freeCancellationUntil))} you can cancel for a full refund to your card, whatever the fare.</li>
<li><strong>Before you fly.</strong> Seats, bags and extras can be added in My trips until two hours before departure. Booking closes an hour before each flight.</li>
<li><strong>At the airport.</strong> Bring the booking reference and each traveller's ID. Flight times are local; every city keeps the same clock.</li></ol>`;
  const main = `<div class="container tm-done__grid"><div class="tm-done__main"><div class="tm-legs">${t.itineraries.map((it) => flightCard(it, d.places, { aircraft: d.aircraft })).join("")}</div>
${panel({ title: "Passengers", body: passengerTable(t) })}${panel({ title: "What happens next", body: next })}</div>
<aside class="tm-done__side">${panel({ title: "Paid", body: `${tripPrice(t, d.places)}<p class="tm-done__paid">${icon("card", "icon icon--sm")}<span>${esc(paidWith ? `Charged ${paidWith}.` : "Paid with travel credit.")}</span></p>` })}
<div class="tm-done__actions">${button({ label: "Manage this trip", href: tripHref(ctx, t.id), block: true })}${button({ label: "Book another flight", href: href(ctx.prefix, "/"), variant: "secondary", block: true })}</div></aside></div>`;
  return `${hero}${main}`;
}
