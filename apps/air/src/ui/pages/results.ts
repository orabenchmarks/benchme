import type { air } from "@benchme/scenarios";
import { appliedFilters, attrs, check, emptyState, esc, href, icon, notice, pager, plural, query, sortBar, type Html, type PageCtx, type PageSlice } from "@benchme/site-ui";
import type { LowestFare } from "../../domain/ports.js";
import { CABIN_NAME, FARE_NAME, day, dayYear, partyLine, price, routeBar, segmentList, type Places } from "../parts.js";
import { ARRIVE_BY, SORTS, TIMES, filtersOn, resultsHref, type ResultsQuery, type TimeOfDay } from "../search-query.js";
import { bookingWidget } from "./widget.js";

export interface ResultsData {
  q: ResultsQuery;
  places: Places;
  aircraft: ReadonlyMap<string, string>;
  /** Which way this page lists: the flights out, or (on a round trip, once the flight out is chosen) the flights back. */
  leg: { direction: air.Direction; origin: string; destination: string; date: string };
  slice: PageSlice<air.FlightOffer>;
  /** How many itineraries the day has before the filters, and how many after. */
  total: number;
  shown: number;
  /** The same day before the page's own filters: what the filter rail counts. */
  unfiltered: readonly air.FlightOffer[];
  strip: readonly LowestFare[];
  /** On a round trip's second step: the flight out that was chosen. */
  outbound: air.FlightOffer | null;
  problem?: string | undefined;
}

/** "2 left at this price" is worth saying when it is this few or fewer. */
const SCARCE = 4;

/** Where choosing a fare on a row leads: the flights back on a round trip's first step, the fare page otherwise. */
function choose(ctx: PageCtx, d: ResultsData, offer: air.FlightOffer, family: air.FareFamilyId): string {
  const { q } = d;
  const party = { adults: q.adults, children: q.children || undefined, infants: q.infants || undefined };
  if (d.leg.direction === "outbound" && q.trip === "return" && q.ret) return resultsHref(ctx, q, { out: offer.itineraryId, fare: family, page: undefined, stops: undefined, time: undefined, arrive: undefined, max: undefined });
  return href(ctx.prefix, `/book/fare${query({ out: d.leg.direction === "return" ? q.out : offer.itineraryId, back: d.leg.direction === "return" ? offer.itineraryId : undefined, fare: family, ...party, cabin: q.cabin === "business" ? "business" : undefined })}`);
}

function fareButton(ctx: PageCtx, d: ResultsData, offer: air.FlightOffer, fare: air.FareOffer, cheapest: boolean): Html {
  const preferred = d.q.fare === fare.fareFamily;
  const scarce = fare.seatsLeftAtPrice > 0 && fare.seatsLeftAtPrice <= SCARCE;
  return `<a${attrs({ class: `tm-farebtn${preferred ? " is-preferred" : ""}${cheapest ? " is-cheapest" : ""}`, href: choose(ctx, d, offer, fare.fareFamily), "data-fare": fare.fareFamily, "data-total": fare.total.toFixed(2), "aria-label": `${FARE_NAME[fare.fareFamily]}, ${fare.total.toFixed(2)} dollars for ${partyLine(d.q)}` })}>
<span class="tm-farebtn__name">${esc(FARE_NAME[fare.fareFamily])}</span>${price(fare.total, "tm-price tm-farebtn__price")}<span class="tm-farebtn__note${scarce ? " is-scarce" : ""}">${scarce ? esc(`${fare.seatsLeftAtPrice} left at this price`) : esc(d.q.adults + d.q.children + d.q.infants > 1 ? "for everyone" : "per person")}</span></a>`;
}

function offerRow(ctx: PageCtx, d: ResultsData, offer: air.FlightOffer, lowestId: string | null): Html {
  const planes = [...new Set(offer.flights.map((f) => d.aircraft.get(f.aircraft) ?? f.aircraft))].join(", ");
  const flights = offer.flights.map((f) => `<span class="tm-flightno">${esc(f.flightNumber)}</span>`).join(`<span class="tm-offer__then" aria-hidden="true">${icon("chevron-right", "icon icon--xs")}</span>`);
  const cheapest = Math.min(...offer.fares.map((f) => f.total));
  return `<article class="tm-offer" data-itinerary="${esc(offer.itineraryId)}">
<div class="tm-offer__main">${offer.itineraryId === lowestId ? `<p class="tm-offer__flag">Lowest price this day</p>` : ""}${routeBar(offer, d.places)}
<div class="tm-offer__meta"><span class="tm-offer__flights">${flights}</span><span>${esc(planes)}</span>${offer.seatsLeft <= 6 ? `<span class="tm-offer__left">${esc(plural(offer.seatsLeft, "seat"))} left</span>` : ""}</div>
<details class="tm-offer__details"><summary>Flight details</summary>${segmentList(offer.flights.map((f) => ({ ...f, aircraftName: d.aircraft.get(f.aircraft) ?? f.aircraft })), d.places)}</details></div>
<div class="tm-offer__fares tm-offer__fares--${offer.fares.length}">${offer.fares.map((f) => fareButton(ctx, d, offer, f, f.total === cheapest && offer.fares.length > 1)).join("")}</div></article>`;
}

/** The days around the one asked for, each with its lowest price: a link to that day's results. */
function dateStrip(ctx: PageCtx, d: ResultsData): Html {
  if (d.strip.length === 0) return "";
  const key = d.leg.direction === "return" ? "return" : "depart";
  const days = d.strip
    .map((s) => {
      const current = s.date === d.leg.date;
      const more: Record<string, string | undefined> = { [key]: s.date, page: undefined };
      // Moving the day out past the day back moves the day back with it.
      if (key === "depart" && d.q.ret && s.date > d.q.ret) more.return = s.date;
      return `<li><a${attrs({ class: `tm-day${current ? " is-current" : ""}${s.from === null ? " is-empty" : ""}`, href: resultsHref(ctx, d.q, more), "aria-current": current ? "date" : undefined })}><span class="tm-day__date">${esc(day(s.date))}</span>${s.from === null ? `<span class="tm-day__none">No flights</span>` : price(s.from, "tm-price tm-day__price")}</a></li>`;
    })
    .join("");
  return `<nav class="tm-days" aria-label="Other days" data-ui="tm-days"><ul>${days}</ul></nav>`;
}

function rail(ctx: PageCtx, d: ResultsData): Html {
  const { q } = d;
  const keep: Record<string, string> = Object.fromEntries(
    Object.entries({ from: q.from, to: q.to, depart: q.depart, return: q.ret, trip: q.trip, adults: String(q.adults), children: q.children ? String(q.children) : undefined, infants: q.infants ? String(q.infants) : undefined, cabin: q.cabin === "business" ? "business" : undefined, sort: q.sort === "price" ? undefined : q.sort, out: q.out, fare: q.fare }).filter((e): e is [string, string] => e[1] !== undefined),
  );
  const hidden = Object.entries(keep).map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join("");
  const n = (test: (o: air.FlightOffer) => boolean) => d.unfiltered.filter(test).length;
  const group = (legend: string, body: Html) => `<fieldset class="filter-group"><legend class="filter-group__legend">${esc(legend)}</legend>${body}</fieldset>`;
  const radio = (name: string, value: string, label: string, checked: boolean, aside?: string) => check({ type: "radio", name, value, label, checked, ...(aside ? { aside } : {}) });
  const nonstops = n((o) => o.stops === 0);
  const stops = group("Stops", `${radio("stops", "", "Any number of stops", q.stops === undefined, String(d.unfiltered.length))}${radio("stops", "0", "Nonstop only", q.stops === "0", String(nonstops))}`);
  const inWindow = (t: TimeOfDay) => (o: air.FlightOffer) => (TIMES[t].after === undefined || o.departs >= TIMES[t].after) && (TIMES[t].before === undefined || o.departs <= TIMES[t].before);
  const times = group("Departure time", `${radio("time", "", "Any time", q.time === undefined)}${(Object.keys(TIMES) as TimeOfDay[]).map((t) => check({ type: "radio", name: "time", value: t, label: TIMES[t].label, detail: TIMES[t].hint, checked: q.time === t, aside: String(n(inWindow(t))) })).join("")}`);
  const arrive = group(`Arrive in ${d.places.city(d.leg.destination)} by`, `<label class="tm-select"><span class="visually-hidden">Arrive by</span><select name="arrive"><option value="">Any time</option>${ARRIVE_BY.map((t) => `<option${attrs({ value: t, selected: q.arrive === t })}>${t}</option>`).join("")}</select></label>`);
  const max = group("Price", `<label class="tm-max"><span>Up to</span><span class="tm-max__field"><span aria-hidden="true">$</span><input${attrs({ type: "number", name: "max", min: 1, step: 1, inputmode: "numeric", value: q.max, placeholder: "Any" })}></span><span>for ${esc(partyLine(q))}</span></label>`);
  const on = filtersOn(q);
  return `<aside class="filters tm-filters" aria-label="Filters" data-ui="filters"><details class="filters__details" open><summary class="filters__summary">${icon("filter", "icon icon--sm")}<span>Filters</span>${on ? `<span class="filters__count">${on}</span>` : ""}</summary>
<form class="filters__form" method="get" action="${esc(href(ctx.prefix, "/flights"))}" data-ui="live-filter">${hidden}${stops}${times}${arrive}${max}
<div class="filters__actions"><button class="btn btn--primary btn--sm" type="submit">Apply filters</button><a class="link" href="${esc(resultsHref(ctx, { ...q, stops: undefined, time: undefined, arrive: undefined, max: undefined }))}">Clear all</a></div></form></details></aside>`;
}

function applied(ctx: PageCtx, q: ResultsQuery): Html {
  const items = [
    q.stops ? { label: "Nonstop only", removeHref: resultsHref(ctx, { ...q, stops: undefined }) } : null,
    q.time ? { label: `${TIMES[q.time].label} departures`, removeHref: resultsHref(ctx, { ...q, time: undefined }) } : null,
    q.arrive ? { label: `Arrive by ${q.arrive}`, removeHref: resultsHref(ctx, { ...q, arrive: undefined }) } : null,
    q.max ? { label: `Up to $${q.max}`, removeHref: resultsHref(ctx, { ...q, max: undefined }) } : null,
  ].filter((x): x is { label: string; removeHref: string } => x !== null);
  return appliedFilters(items);
}

/** The flight out a round trip's second step was chosen with, and the way back to choose another. */
function chosenOut(ctx: PageCtx, d: ResultsData): Html {
  if (!d.outbound) return "";
  const o = d.outbound;
  return `<section class="tm-chosen" aria-label="Your flight out"><div class="tm-chosen__label"><span class="tm-chosen__step">${icon("check", "icon icon--xs")}</span><span><strong>Flight out</strong> ${esc(dayYear(o.date))}${d.q.fare ? ` · ${esc(FARE_NAME[d.q.fare])}` : ""}</span></div>${routeBar(o, d.places, { size: "sm" })}
<a class="tm-chosen__change" href="${esc(resultsHref(ctx, { ...d.q, out: undefined, page: undefined }))}">Change</a></section>`;
}

export function resultsPage(ctx: PageCtx, d: ResultsData): Html {
  const { q, places, leg } = d;
  const back = leg.direction === "return";
  const route = `<p class="tm-rhead__route"><span class="tm-rhead__code">${esc(leg.origin)}</span> ${esc(places.city(leg.origin))} ${icon(q.trip === "return" ? "swap" : "arrow-right", "icon icon--sm")} <span class="tm-rhead__code">${esc(leg.destination)}</span> ${esc(places.city(leg.destination))}</p>`;
  const title = back ? `Choose your flight back to ${places.city(leg.destination)}` : q.trip === "return" ? `Choose your flight out to ${places.city(leg.destination)}` : `Flights to ${places.city(leg.destination)}`;
  const facts = [leg.date ? dayYear(leg.date) : "", partyLine(q), CABIN_NAME[q.cabin], q.trip === "return" ? `Return ${q.ret ? `on ${day(q.ret)}` : ""}`.trim() : "One way"].filter(Boolean);
  const steps =
    q.trip === "return"
      ? `<ol class="tm-legsteps"><li class="${back ? "is-done" : "is-current"}"><span>1</span>Flight out</li><li class="${back ? "is-current" : ""}"><span>2</span>Flight back</li><li><span>3</span>Fare and passengers</li></ol>`
      : "";
  const head = `<section class="tm-rhead"><div class="container"><div class="tm-rhead__top"><div>${route}<h1 class="tm-rhead__title">${esc(title)}</h1><p class="tm-rhead__facts">${facts.map((f) => `<span>${esc(f)}</span>`).join("")}</p></div>${steps}</div>
<details class="tm-modify"><summary class="btn btn--sm tm-modify__btn">${icon("search", "icon icon--sm")}<span>Change search</span></summary><div class="tm-modify__body">${bookingWidget(ctx, places, { ...q, trip: q.trip }, { compact: true, submit: "Search again" })}</div></details></div></section>`;

  if (d.problem) {
    return `${head}<div class="container tm-results tm-results--problem">${notice({ tone: "warn", title: "We could not search that", body: `<p>${esc(d.problem)}</p>` })}<div class="tm-results__widget">${bookingWidget(ctx, places, { ...q, trip: q.trip })}</div></div>`;
  }

  // The day's lowest price is flagged once, on the first itinerary that has it, among all the day's (not only this page's).
  const lowest = Math.min(...d.unfiltered.map((o) => Math.min(...o.fares.map((f) => f.total))));
  const lowestId = d.unfiltered.find((o) => Math.min(...o.fares.map((f) => f.total)) === lowest)?.itineraryId ?? null;
  const list = d.slice.items.length
    ? `<div class="tm-offers">${d.slice.items.map((o) => offerRow(ctx, d, o, lowestId)).join("")}</div>`
    : d.total > 0
      ? emptyState({ icon: "filter", title: "No flights match those filters", text: `${plural(d.total, "flight")} on ${day(leg.date)} would without them.`, action: `<a class="btn btn--secondary" href="${esc(resultsHref(ctx, { ...q, stops: undefined, time: undefined, arrive: undefined, max: undefined }))}">Clear the filters</a>` })
      : emptyState({ icon: "plane", title: `No flights on ${day(leg.date)}`, text: `We do not fly ${places.city(leg.origin)} to ${places.city(leg.destination)} that day with seats left for ${partyLine(q)}. Try one of the days above.` });
  const count = d.total === 0 ? "" : d.shown === d.total ? `${plural(d.total, "flight")} on ${day(leg.date)}` : `${d.shown} of ${plural(d.total, "flight")} on ${day(leg.date)}`;
  const hidden = Object.fromEntries(Object.entries({ from: q.from, to: q.to, depart: q.depart, return: q.ret, trip: q.trip, adults: String(q.adults), children: q.children ? String(q.children) : undefined, infants: q.infants ? String(q.infants) : undefined, cabin: q.cabin === "business" ? "business" : undefined, stops: q.stops, time: q.time, arrive: q.arrive, max: q.max ? String(q.max) : undefined, out: q.out, fare: q.fare }).filter((e): e is [string, string] => e[1] !== undefined));
  const sort = d.total ? sortBar({ action: href(ctx.prefix, "/flights"), count, name: "sort", value: q.sort, options: SORTS, hidden }) : "";
  const note = `<p class="tm-results__note">${icon("info", "icon icon--sm")}<span>Prices are for ${esc(partyLine(q))}, one way, with taxes and airport fees. Bags, seats and extras are added when you book, never before you choose them.${back && d.outbound ? " Flights back that leave before your flight out lands are not shown." : ""}</span></p>`;
  const pages = pager({ page: d.slice.page, pages: d.slice.pages, hrefFor: (n) => resultsHref(ctx, q, { page: n > 1 ? n : undefined }), label: "Result pages" });

  return `${head}<div class="container tm-results">${chosenOut(ctx, d)}${dateStrip(ctx, d)}
<div class="tm-results__grid">${rail(ctx, d)}<div class="tm-results__main" data-live-region="results">${sort}${applied(ctx, q)}${list}${pages}${d.total ? note : ""}</div></div></div>`;
}

/** The results page before anything has been searched for, or with part of the search missing. */
export function searchFirstPage(ctx: PageCtx, places: Places, q: Partial<ResultsQuery>, missing: readonly string[]): Html {
  return `<section class="tm-rhead"><div class="container"><h1 class="tm-rhead__title">Find a flight</h1><p class="tm-rhead__facts"><span>Six cities, every day</span></p></div></section>
<div class="container tm-results tm-results--problem">${missing.length && (q.from || q.to || q.depart) ? notice({ tone: "info", title: "A little more to go on", body: `<p>Tell us ${esc(missing.join(", "))}.</p>` }) : ""}<div class="tm-results__widget">${bookingWidget(ctx, places, q)}</div></div>`;
}

