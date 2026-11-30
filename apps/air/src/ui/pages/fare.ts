import type { air } from "@benchme/scenarios";
import { attrs, esc, flowLayout, href, icon, notice, panel, plural, type Html, type PageCtx } from "@benchme/site-ui";
import { FARE_NAME, dayYear, partyLine, price, routeBar, segmentList, usd, type Places } from "../parts.js";
import { bookSteps } from "./flow.js";

export interface FareData {
  places: Places;
  /** The flights out and, on a round trip, back: each read in full for the party. */
  legs: air.ItineraryDetail[];
  party: air.PartyCounts;
  cabin: air.Cabin;
  /** The fare chosen on the results page, if one was. */
  preferred: air.FareFamilyId | undefined;
  /** Where the visitor came from: the results for the flights out. */
  back: string;
  problem?: string | undefined;
}

/** One fare family across the whole trip: its price for the party on every flight, and what it includes. */
export interface FareTotal {
  family: air.FareFamilyId;
  name: string;
  total: number;
  perAdult: number;
  seatsLeftAtPrice: number;
  available: boolean;
  words: Pick<air.ItineraryDetail["fares"][number], "checkedBags" | "seats" | "changes" | "refunds">;
}

/** The fare families of the cabin, each summed over the trip's directions. */
export function fareTotals(legs: readonly air.ItineraryDetail[], cabin: air.Cabin): FareTotal[] {
  const first = legs[0];
  if (!first) return [];
  return first.fares
    .filter((f) => f.cabin === cabin)
    .map((f) => {
      const each = legs.map((leg) => leg.fares.find((x) => x.fareFamily === f.fareFamily));
      const cents = (pick: (x: air.ItineraryDetail["fares"][number]) => number) => each.reduce((sum, x) => sum + Math.round((x ? pick(x) : 0) * 100), 0) / 100;
      return {
        family: f.fareFamily,
        name: f.name,
        total: cents((x) => x.total),
        perAdult: cents((x) => x.perAdult),
        seatsLeftAtPrice: Math.min(...each.map((x) => x?.seatsLeftAtPrice ?? 0)),
        available: legs.every((leg) => leg.bookable) && each.every((x) => x?.available === true),
        words: { checkedBags: f.checkedBags, seats: f.seats, changes: f.changes, refunds: f.refunds },
      };
    });
}

function legCard(leg: air.ItineraryDetail, direction: air.Direction, places: Places): Html {
  const planes = [...new Set(leg.flights.map((f) => f.aircraftName))].join(", ");
  return `<section class="tm-leg"><div class="tm-leg__head"><p><span class="tm-leg__dir">${direction === "outbound" ? "Flight out" : "Flight back"}</span></p><p class="tm-leg__date">${esc(dayYear(leg.date))}</p></div>${routeBar(leg, places, { size: "lg" })}
<p class="tm-leg__planes">${leg.flights.map((f) => `<span class="tm-flightno">${esc(f.flightNumber)}</span>`).join(" · ")} · ${esc(planes)}</p><details><summary>Flight details</summary>${segmentList(leg.flights, places)}</details></section>`;
}

const SCARCE = 4;

function fareChoice(f: FareTotal, checked: boolean, party: air.PartyCounts, featured: boolean, onSale: boolean): Html {
  const row = (name: string, text: string, yes: boolean) => `<li class="${yes ? "is-yes" : "is-no"}">${icon(yes ? "check" : "minus", "icon icon--sm")}<span><strong>${esc(name)}</strong>${esc(text)}</span></li>`;
  const people = party.adults + party.children + party.infants;
  const scarce = f.available && f.seatsLeftAtPrice > 0 && f.seatsLeftAtPrice <= SCARCE;
  return `<label class="tm-choice${f.available ? "" : " tm-choice--off"}" data-fare="${esc(f.family)}">${featured ? `<span class="tm-choice__flag">Most chosen</span>` : ""}<input${attrs({ type: "radio", name: "fare", value: f.family, checked, disabled: !f.available, required: true })}>
<span class="tm-choice__name">${esc(f.name)}<span class="tm-choice__tick">${icon("check", "icon icon--xs")}</span></span>
<span class="tm-choice__price">${f.available ? `${price(f.total)}<span class="tm-choice__per">${esc(people > 1 ? `for ${partyLine(party)}` : "for 1 adult")}, taxes and fees included</span>${scarce ? `<span class="tm-choice__scarce">${esc(`${f.seatsLeftAtPrice} left at this price`)}</span>` : ""}` : `<span class="tm-choice__per">${onSale ? "Not enough seats left at this fare" : "No longer on sale"}</span>`}</span>
<ul class="tm-fare__list">${row("Checked bags", f.words.checkedBags === 0 ? "None included" : `${f.words.checkedBags} included`, f.words.checkedBags > 0)}${row("Seats", f.words.seats, f.family !== "basic")}${row("Changes", f.words.changes, f.family !== "basic")}${row("Refunds", f.words.refunds, f.family === "flex" || f.family === "business")}</ul></label>`;
}

/** The fare page: the flights, the fare families side by side priced for the whole trip, and the rules behind them. */
export function farePage(ctx: PageCtx, d: FareData): Html {
  const totals = fareTotals(d.legs, d.cabin);
  const open = totals.filter((t) => t.available);
  const pick = (d.preferred && open.some((t) => t.family === d.preferred) ? d.preferred : open.find((t) => t.family === "standard")?.family) ?? open[0]?.family;
  const out = d.legs[0];
  const back = d.legs[1];
  const hidden = Object.entries({ out: out?.itineraryId, back: back?.itineraryId, adults: d.party.adults, children: d.party.children || undefined, infants: d.party.infants || undefined })
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(String(v))}">`)
    .join("");
  const bags = out?.checkedBagFees ?? [];
  const extras = out?.extras ?? [];
  const rules = `<ul class="tm-rules">
<li>${icon("refresh", "icon icon--sm")}<span><strong>24 hours to change your mind.</strong> Any fare can be cancelled for a full refund until 24 hours after you book. <a href="${esc(href(ctx.prefix, "/help/changes-and-refunds"))}">Changes and refunds</a></span></li>
<li>${icon("bag", "icon icon--sm")}<span><strong>Checked bags added now</strong> cost ${esc(bags.map((b, i) => `${usd(b)} for the ${["first", "second", "third"][i] ?? "next"}`).join(", "))}, per passenger each way; more after booking. <a href="${esc(href(ctx.prefix, "/help/baggage"))}">Baggage</a></span></li>
<li>${icon("seat", "icon icon--sm")}<span><strong>Seats</strong> are chosen after the passengers, on a seat map. Without one, a seat is given free at check-in. <a href="${esc(href(ctx.prefix, "/help/seats"))}">Seats</a></span></li>
<li>${icon("sparkle", "icon icon--sm")}<span><strong>Extras</strong> on this trip: ${esc(extras.map((e) => `${e.name.toLowerCase()} ${usd(e.price)} per ${e.per}`).join("; "))}. <a href="${esc(href(ctx.prefix, "/help/extras"))}">Extras</a></span></li>
<li>${icon("info", "icon icon--sm")}<span>The full rules of each fare are on <a href="${esc(href(ctx.prefix, "/help/fare-rules"))}">Fares and what they include</a>.</span></li></ul>`;
  const unbookable = d.legs.some((l) => !l.bookable);
  const main = `${d.problem ? notice({ tone: "error", title: "That fare could not be chosen", body: `<p>${esc(d.problem)}</p>` }) : ""}${unbookable ? notice({ tone: "warn", title: "This flight can no longer be booked", body: `<p>Booking closes an hour before departure, and a cancelled flight is not sold. <a class="link" href="${esc(d.back)}">Choose another flight</a></p>` }) : ""}
<div class="tm-legs">${out ? legCard(out, "outbound", d.places) : ""}${back ? legCard(back, "return", d.places) : ""}</div>
<form method="get" action="${esc(href(ctx.prefix, "/book/passengers"))}" class="tm-fareform">${hidden}
${panel({ title: "Choose your fare", intro: `Prices for ${partyLine(d.party)}${back ? ", there and back" : ""}, with taxes and fees. One fare for the whole trip.`, body: `<div class="tm-choose" style="--n:${Math.max(1, totals.length)}">${totals.map((t) => fareChoice(t, t.family === pick, d.party, totals.length > 1 && t.family === "standard", !unbookable)).join("")}</div>` })}
${panel({ title: "Good to know", body: rules })}
<div class="tm-step-actions"><button class="btn btn--lg tm-btn-sun" type="submit"${open.length ? "" : " disabled"}><span>Continue to passengers</span>${icon("arrow-right", "icon icon--sm")}</button><a class="link" href="${esc(d.back)}">Back to the flights</a></div></form>`;
  const cheapest = open.length ? Math.min(...open.map((t) => t.total)) : 0;
  const rail = `<aside class="summary tm-rail" aria-label="Your trip"><h2 class="summary__title">Your trip</h2><div class="tm-rail-route">${d.legs.map((l, i) => `<div class="tm-rail-leg"><p class="tm-rail-leg__head"><span>${i === 0 ? "Out" : "Back"} · ${esc(dayYear(l.date))}</span></p>${routeBar(l, d.places, { size: "sm" })}</div>`).join("")}</div>
<dl class="summary__rows"><div><dt>Travellers</dt><dd>${esc(partyLine(d.party))}</dd></div><div><dt>Cabin</dt><dd>${esc(d.cabin === "business" ? "Business" : "Economy")}</dd></div><div><dt>Flights</dt><dd>${esc(plural(d.legs.reduce((n, l) => n + l.flights.length, 0), "flight"))}</dd></div></dl>
${open.length ? `<p class="tm-rail-from">From ${price(cheapest)}<span>with ${esc(FARE_NAME[open.find((t) => t.total === cheapest)?.family ?? "basic"])}, taxes and fees included</span></p>` : ""}</aside>`;
  return `<div class="tm-flow">${flowLayout({ stepper: bookSteps(ctx, "Fare", null), title: "Choose your fare", intro: `${d.places.city(out?.origin ?? "")} to ${d.places.city(out?.destination ?? "")}${back ? " and back" : ""} · ${partyLine(d.party)}`, main, rail })}</div>`;
}
