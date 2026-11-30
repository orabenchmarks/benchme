import { air } from "@benchme/scenarios";
import type { PaymentMethod } from "@benchme/site-kit";
import { attrs, button, emptyState, esc, field, href, icon, notice, panel, priceBreakdown, secureLine, type Html, type PageCtx } from "@benchme/site-ui";
import type { ChangePreview, ChangeQuote } from "../../domain/ports.js";
import { paymentChoices } from "../payment.js";
import { EXTRA_ICON, FARE_NAME, TYPE_NAME, breakdown, day, dayYear, moment, routeBar, usd, type Places } from "../parts.js";
import { lastBookable } from "./widget.js";
import { cancellationWords, flightCard, tripHref, tripTitle } from "./trip-parts.js";

/** The pages that change a trip: other flights, bags and extras, a name, the confirmation of any of them, and cancelling. */

const sentence = (m: string) => `${m[0]?.toUpperCase() ?? ""}${m.slice(1)}${/[.!?]$/.test(m) ? "" : "."}`;
const errorNotice = (title: string, error: string | undefined, page: string, label: string, ctx: PageCtx) => (error ? notice({ tone: "error", title, body: `<p>${esc(error)}</p><p><a class="link" href="${esc(href(ctx.prefix, `/help/${page}`))}">${esc(label)}</a></p>` }) : "");

/** A trip page's frame: the way back to the trip, the title, the page. */
export function changeFrame(ctx: PageCtx, t: air.TripView, places: Places, o: { title: string; intro?: string; main: Html; side?: Html }): Html {
  return `<div class="container tm-change"><nav class="tm-thead__crumbs tm-change__crumbs"><a href="${esc(tripHref(ctx, t.id))}">${icon("chevron-left", "icon icon--xs")} Booking <span class="tm-ref">${esc(t.id)}</span> · ${esc(tripTitle(t, places))}</a></nav>
<header class="tm-change__head"><h1>${esc(o.title)}</h1>${o.intro ? `<p>${esc(o.intro)}</p>` : ""}</header><div class="tm-change__grid"><div class="tm-change__main">${o.main}</div>${o.side ? `<aside class="tm-change__side">${o.side}</aside>` : ""}</div></div>`;
}

/** What moving to one option costs, in words, from the change's own price. */
function costOf(p: ChangePreview): { text: string; tone: "free" | "pay" | "credit" | "off"; detail: string } {
  if (!p.ok) return { text: "Not available", tone: "off", detail: sentence(p.message) };
  const fee = p.priceLines.filter((l) => l.code === "change-fee").reduce((s, l) => s + l.amount, 0);
  const difference = p.priceLines.filter((l) => l.code === "fare-difference").reduce((s, l) => s + l.amount, 0);
  const parts = [fee > 0 ? `${usd(fee)} change fee` : "", difference > 0 ? `${usd(difference)} fare difference` : ""].filter(Boolean).join(" + ");
  if (p.due > 0) return { text: `${usd(p.due)} to pay`, tone: "pay", detail: parts };
  if (p.credit > 0) return { text: `${usd(p.credit)} back`, tone: "credit", detail: "as Tallowmere travel credit" };
  return { text: "No charge", tone: "free", detail: fee === 0 && difference === 0 ? "" : parts };
}

export interface ChangeSearchData {
  trip: air.TripView;
  places: Places;
  aircraft: ReadonlyMap<string, string>;
  direction: air.Direction;
  date: string;
  today: string;
  /** The flights of that day, each with what moving to it would cost. */
  options: { offer: air.FlightOffer; preview: ChangePreview }[];
  error?: string | undefined;
}

export function changeSearchPage(ctx: PageCtx, d: ChangeSearchData): Html {
  const t = d.trip;
  const current = t.itineraries.find((it) => it.direction === d.direction) as air.TripItinerary;
  const disrupted = t.disruptions.filter((x) => x.direction === d.direction);
  const dayHref = (iso: string) => tripHref(ctx, t.id, `/change?direction=${d.direction}&date=${iso}`);
  const days = [-3, -2, -1, 0, 1, 2, 3].map((n) => air.addDays(d.date, n)).filter((iso) => iso >= d.today && iso <= lastBookable(d.today));
  const strip = `<nav class="tm-days tm-days--plain" aria-label="Other days" data-ui="tm-days"><ul>${days.map((iso) => `<li><a${attrs({ class: `tm-day${iso === d.date ? " is-current" : ""}`, href: dayHref(iso), "aria-current": iso === d.date ? "date" : undefined })}><span class="tm-day__date">${esc(day(iso))}</span>${iso === current.date ? `<span class="tm-day__none">your day</span>` : `<span class="tm-day__none">&nbsp;</span>`}</a></li>`).join("")}</ul></nav>`;
  const rows = d.options
    .filter((o) => o.offer.itineraryId !== current.itineraryId)
    .map(({ offer, preview }) => {
      const c = costOf(preview);
      return `<article class="tm-offer tm-offer--change" data-itinerary="${esc(offer.itineraryId)}"><div class="tm-offer__main">${routeBar(offer, d.places)}<div class="tm-offer__meta"><span class="tm-offer__flights">${offer.flights.map((f) => `<span class="tm-flightno">${esc(f.flightNumber)}</span>`).join(" ")}</span><span>${esc([...new Set(offer.flights.map((f) => d.aircraft.get(f.aircraft) ?? f.aircraft))].join(", "))}</span></div></div>
<form class="tm-pick" method="post" action="${esc(tripHref(ctx, t.id, "/change"))}"><input type="hidden" name="kind" value="rebook"><input type="hidden" name="direction" value="${esc(d.direction)}"><input type="hidden" name="itineraryId" value="${esc(offer.itineraryId)}"><input type="hidden" name="date" value="${esc(d.date)}">
<p class="tm-pick__cost tm-pick__cost--${c.tone}">${esc(c.text)}</p>${c.detail ? `<p class="tm-pick__detail">${esc(c.detail)}</p>` : ""}${preview.ok ? button({ label: "Choose this flight", size: "sm" }) : ""}</form></article>`;
    })
    .join("");
  const main = `${errorNotice("That change could not be priced", d.error, "changes-and-refunds", "Changes and refunds", ctx)}${
    disrupted.length ? notice({ tone: "info", title: "Free for this trip", body: `<p>${esc(disrupted.map((x) => `${x.flightNumber} on ${day(x.date)} is ${x.status === "cancelled" ? "cancelled" : "badly delayed"}.`).join(" "))} Any flight on the same route from ${esc(day(disrupted[0]?.date ?? current.date))} to ${esc(day(air.addDays(disrupted[0]?.date ?? current.date, 3)))} costs nothing, whatever the fare.</p>` }) : ""
  }
<section class="tm-change__now"><p class="tm-leg__dir">Now booked</p>${routeBar(current, d.places, { size: "sm" })}<p class="tm-muted">${esc(dayYear(current.date))} · ${current.segments.map((s) => s.flightNumber).join(", ")}</p></section>
${strip}<form class="tm-change__date" method="get" action="${esc(tripHref(ctx, t.id, "/change"))}"><input type="hidden" name="direction" value="${esc(d.direction)}">${field({ label: "Another day", name: "date", type: "date", value: d.date, min: d.today, max: lastBookable(d.today), required: true })}${button({ label: "Show flights", variant: "secondary" })}</form>
<h2 class="tm-change__h">${esc(`${d.places.city(current.origin)} to ${d.places.city(current.destination)}, ${dayYear(d.date)}`)}</h2>
${rows ? `<div class="tm-offers">${rows}</div>` : emptyState({ icon: "plane", title: `No other flights on ${day(d.date)}`, text: "Try another day: the route and the cabin stay the same." })}
<p class="tm-muted">${icon("info", "icon icon--xs")} A change keeps the route and the cabin. Seats on the flights you leave are let go; bags and extras move with you. Nothing changes until you confirm on the next page.</p>`;
  return changeFrame(ctx, t, d.places, { title: `Change your flight ${d.direction === "outbound" ? "out" : "back"}`, intro: `${FARE_NAME[t.fareFamily]} fare: ${air.FARE_FAMILY_INFO.find((f) => f.id === t.fareFamily)?.changes.toLowerCase() ?? ""}.`, main });
}

export interface ChangeConfirmData {
  trip: air.TripView;
  places: Places;
  aircraft: ReadonlyMap<string, string>;
  quote: ChangeQuote;
  methods: readonly PaymentMethod[];
  error?: string | undefined;
  chosen?: string | undefined;
}

const KIND_WORDS: Readonly<Record<string, string>> = { rebook: "other flights", seats: "seats", bags: "more checked bags", extras: "extras", name: "a name corrected" };

/** The change, priced and held: what it costs or gives back, the trip as it would be, and how to pay. */
export function changeConfirmPage(ctx: PageCtx, d: ChangeConfirmData): Html {
  const q = d.quote;
  // The direction the change moves, if it moves one: where to look for another flight when this one is gone.
  const moved = q.after.itineraries.find((it) => !d.trip.itineraries.some((x) => x.itineraryId === it.itineraryId));
  const lines = breakdown(q.priceLines, d.places);
  const net = Math.round((q.due - q.credit) * 100) / 100;
  const price = lines.length ? priceBreakdown({ lines, total: { label: net < 0 ? "Comes back to you" : "To pay for this change", amount: net } }) : `<p class="tm-big-free">${icon("check", "icon")}<span>This change costs nothing.</span></p>`;
  const pay = q.due > 0 ? panel({ title: "Pay with", body: paymentChoices(d.methods, d.chosen) }) : "";
  const after = q.after;
  const again = d.error && moved ? `<p class="tm-notice-actions">${button({ label: "Choose another flight", href: tripHref(ctx, d.trip.id, `/change?direction=${moved.direction}&date=${moved.date}`), size: "sm" })}</p>` : "";
  const main = `${d.error ? notice({ tone: "error", title: "The change was not made", body: `<p>${esc(d.error)}</p><p>Nothing was charged and the trip is as it was.</p>${again}` }) : ""}
${panel({ title: "The change", intro: `You are asking for ${q.kinds.map((k) => KIND_WORDS[k] ?? k).join(", ")}.`, body: `${price}${q.credit > 0 ? `<p class="tm-muted">${esc(usd(q.credit))} comes back as Tallowmere travel credit, to spend on another booking.</p>` : ""}` })}
${panel({ title: "Your trip after the change", body: `<div class="tm-legs">${after.itineraries.map((it) => flightCard(it, d.places, { aircraft: d.aircraft })).join("")}</div><ul class="tm-pt tm-pt--plain">${after.passengers.map((p) => `<li class="tm-pt__row"><span class="tm-pt__who"><strong>${esc(p.name)}</strong><span>${esc(TYPE_NAME[p.type])}</span></span><span class="tm-pt__seats">${esc(p.type === "infant" ? "On a lap" : p.seats.length ? p.seats.map((s) => `${s.seat} on ${s.flightNumber}`).join(", ") : "Seats at check-in")}</span><span class="tm-pt__bags">${icon("bag", "icon icon--xs")}${esc(p.type === "infant" ? "None" : `${p.checkedBags} checked`)}</span></li>`).join("")}</ul><p class="tm-muted">Trip total after the change: <strong>${esc(usd(after.total))}</strong></p>` })}
<form class="tm-pay" method="post" action="${esc(tripHref(ctx, d.trip.id, "/change/confirm"))}"><input type="hidden" name="quote" value="${esc(q.quoteId)}">${pay}
<div class="tm-step-actions">${button({ label: q.due > 0 ? `Pay ${usd(q.due)} and change` : "Confirm the change", size: "lg", icon: q.due > 0 ? "lock" : "check", attrs: { class: "btn btn--primary btn--lg tm-btn-sun" } })}<a class="link" href="${esc(tripHref(ctx, d.trip.id))}">Keep the trip as it is</a></div>
${q.due > 0 ? secureLine("Card details travel over an encrypted connection.") : ""}<p class="tm-held">${icon("clock", "icon icon--sm")}<span>This price is held until ${esc(moment(q.expiresAt).slice(-5))} UTC.</span></p></form>`;
  return changeFrame(ctx, d.trip, d.places, { title: "Confirm the change", intro: "Nothing has changed yet.", main });
}

export interface BagsData {
  trip: air.TripView;
  places: Places;
  /** For each passenger with a seat: what 1, 2 and 3 more bags would come to. */
  bags: { passenger: air.TripPassenger; more: ChangePreview[] }[];
  extras: Partial<Record<air.ExtraId, ChangePreview>>;
  error?: string | undefined;
}

const EXTRA_NAME: Readonly<Record<air.ExtraId, string>> = { priority: "Priority boarding", lounge: "Lounge pass", insurance: "Travel insurance" };

export function bagsPage(ctx: PageCtx, d: BagsData): Html {
  const t = d.trip;
  const rows = d.bags
    .map(({ passenger: p, more }) => {
      const options = [`<option value="0">No more bags</option>`, ...more.map((m, i) => `<option${attrs({ value: String(i + 1), disabled: !m.ok })}>${esc(`${i + 1} more · ${m.ok ? `+${usd(m.due)}` : "not possible"}`)}</option>`)].join("");
      return `<div class="tm-bag"><label class="tm-bag__who" for="f-bags-${esc(p.id)}">${esc(p.name)}<span>${esc(`${p.checkedBags} checked now, ${TYPE_NAME[p.type].toLowerCase()}`)}</span></label><select id="f-bags-${esc(p.id)}" name="bags-${esc(p.id)}">${options}</select></div>`;
    })
    .join("");
  const extras = (Object.keys(EXTRA_NAME) as air.ExtraId[])
    .map((e) => {
      const p = d.extras[e];
      if (!p) return "";
      const off = !p.ok || p.due === 0;
      const aside = p.ok ? (p.due > 0 ? `+${usd(p.due)}` : "Included") : p.code === "EXTRA_ALREADY_ADDED" ? "Added" : "Not available";
      const detail = p.ok ? (p.due > 0 ? "For everyone with a seat, on each flight still to come." : "Your fare already includes it.") : sentence(p.message);
      return `<div class="tm-extra-row">${icon(EXTRA_ICON[e], "icon tm-extra-row__icon")}<label class="check tm-extra${off ? " check--disabled" : ""}"><input${attrs({ type: "checkbox", name: "extras", value: e, disabled: off })}><span class="check__body"><span class="check__label">${esc(EXTRA_NAME[e])}</span><span class="check__detail">${esc(detail)}</span></span><span class="check__aside">${esc(aside)}</span></label></div>`;
    })
    .join("");
  const main = `${errorNotice("That could not be added", d.error, "baggage", "Baggage", ctx)}<form method="post" action="${esc(tripHref(ctx, t.id, "/change"))}" class="tm-stack"><input type="hidden" name="kind" value="bags">
${panel({ title: "Checked bags", intro: "Added after booking, a bag costs more than it did at booking. Prices are for the trip, on each flight still to come.", body: `<div class="tm-bags">${rows}</div>` })}
${panel({ title: "Extras", intro: "For everyone on the trip. Nothing is added unless you tick it.", body: `<div class="tm-extras">${extras}</div>` })}
<div class="tm-step-actions">${button({ label: "See the price", size: "lg", attrs: { class: "btn btn--primary btn--lg tm-btn-sun" } })}<a class="link" href="${esc(tripHref(ctx, t.id))}">Back to the trip</a></div><p class="tm-muted">No bag, seat or extra can be taken off a trip once added. <a class="link" href="${esc(href(ctx.prefix, "/help/baggage"))}">Baggage</a></p></form>`;
  return changeFrame(ctx, t, d.places, { title: "Add bags and extras", intro: "You see the price, and pay, on the next page.", main });
}

export function namePage(ctx: PageCtx, d: { trip: air.TripView; places: Places; error?: string | undefined; passengerId?: string | undefined; name?: string | undefined }): Html {
  const t = d.trip;
  const forms = t.passengers
    .map((p) => `<form method="post" action="${esc(tripHref(ctx, t.id, "/change"))}" class="tm-name"><input type="hidden" name="kind" value="name"><input type="hidden" name="passengerId" value="${esc(p.id)}">
<p class="tm-name__now"><strong>${esc(p.name)}</strong><span>${esc(TYPE_NAME[p.type])}</span></p>${field({ label: "Correct spelling", name: "name", value: d.passengerId === p.id ? d.name : p.name, required: true, autocomplete: "off" })}${button({ label: "Correct", variant: "secondary" })}</form>`)
    .join("");
  const main = `${errorNotice("That name could not be corrected", d.error, "changes-and-refunds", "Names on a trip", ctx)}${panel({ title: "Passengers", intro: "Correct a spelling mistake of up to three letters, free. A trip cannot be passed to someone else: that is a new booking.", body: `<div class="tm-names">${forms}</div>` })}`;
  return changeFrame(ctx, t, d.places, { title: "Correct a name", intro: "Names must match the passport or ID each traveller flies with.", main });
}

export function cancelPage(ctx: PageCtx, d: { trip: air.TripView; places: Places; aircraft: ReadonlyMap<string, string>; error?: string | undefined }): Html {
  const t = d.trip;
  const c = cancellationWords(t);
  const box = c.allowed
    ? `<div class="tm-refund"><p class="tm-refund__label">If you cancel now</p><p class="tm-refund__amount">${esc(c.title)}</p><p>${esc(c.text)}</p></div>
<form method="post" action="${esc(tripHref(ctx, t.id, "/cancel"))}" class="tm-step-actions">${button({ label: "Cancel this trip", size: "lg", attrs: { class: "btn btn--primary btn--lg tm-btn-danger" } })}<a class="link" href="${esc(tripHref(ctx, t.id))}">Keep the trip</a></form><p class="tm-muted">A cancelled trip cannot be restored. Everyone on it is cancelled, on every flight.</p>`
    : notice({ tone: "warn", title: c.title, body: `<p>${esc(c.text)}</p>` });
  const main = `${errorNotice("The trip was not cancelled", d.error, "changes-and-refunds", "Changes and refunds", ctx)}${panel({ title: "What comes back", body: box })}<div class="tm-legs">${t.itineraries.map((it) => flightCard(it, d.places, { disruptions: t.disruptions, aircraft: d.aircraft })).join("")}</div>`;
  return changeFrame(ctx, t, d.places, { title: "Cancel your trip", intro: `${tripTitle(t, d.places)} · ${FARE_NAME[t.fareFamily]} · booked ${moment(t.bookedAt)}`, main });
}
