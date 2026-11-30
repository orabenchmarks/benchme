import type { air } from "@benchme/scenarios";
import { attrs, esc, href, icon, notice, query, type Html, type PageCtx } from "@benchme/site-ui";
import { day, dayYear, duration, type Places } from "../parts.js";

/** How a flight's state is said and coloured. */
const STATUS: Readonly<Record<air.FlightStatus["status"], { label: string; cls: string }>> = {
  "on-time": { label: "On time", cls: "ok" },
  delayed: { label: "Delayed", cls: "warn" },
  cancelled: { label: "Cancelled", cls: "err" },
  departed: { label: "Departed", cls: "info" },
  arrived: { label: "Landed", cls: "info" },
};

export const statusHref = (ctx: PageCtx, flight: string, date: string): string => href(ctx.prefix, `/status${query({ flight, date })}`);

/** The days a status can be asked for from the page's quick links: yesterday to four days on. */
export const statusDays = (today: string, add: (d: string, n: number) => string): string[] => [-1, 0, 1, 2, 3, 4].map((n) => add(today, n));

function pill(s: air.FlightStatus): Html {
  const st = STATUS[s.status];
  const extra = s.status === "delayed" ? ` by ${duration(s.delayMinutes)}` : "";
  return `<span class="tm-pill tm-pill--${st.cls}">${esc(st.label + extra)}</span>`;
}

/** One flight on one day, as a card: the state large, the times scheduled and expected, the reason, and what a traveller on it can do. */
export function statusCard(ctx: PageCtx, s: air.FlightStatus, places: Places, badDelay: number): Html {
  const changed = s.delayMinutes > 0 && s.status !== "cancelled";
  const time = (scheduled: string, expected: string | null, label: string) =>
    `<div class="tm-sc__time"><span class="tm-sc__label">${esc(label)}</span>${s.status === "cancelled" ? `<s class="tm-sc__big">${esc(scheduled)}</s>` : changed && expected ? `<span class="tm-sc__big tm-sc__big--late">${esc(expected)}</span><s class="tm-sc__was">${esc(scheduled)}</s>` : `<span class="tm-sc__big">${esc(scheduled)}</span>`}</div>`;
  const disrupted = s.status === "cancelled" || s.delayMinutes >= badDelay;
  const help = disrupted
    ? notice({ tone: s.status === "cancelled" ? "error" : "warn", title: "Booked on this flight?", body: `<p>Whatever your fare, you can move free to another flight on the same route, on this day or up to three days later, or cancel for a full refund to your card. Do it in <a class="link" href="${esc(href(ctx.prefix, "/trips"))}">My trips</a>.</p><p><a class="link" href="${esc(href(ctx.prefix, "/help/disruptions"))}">If we cancel or delay your flight</a></p>` })
    : "";
  return `<article class="tm-sc tm-sc--${STATUS[s.status].cls}"><header class="tm-sc__head"><div><p class="tm-sc__flight"><span class="tm-flightno">${esc(s.flightNumber)}</span> · ${esc(dayYear(s.date))}</p><h2 class="tm-sc__route">${esc(places.city(s.origin))} to ${esc(places.city(s.destination))}</h2></div>${pill(s)}</header>
<div class="tm-sc__body"><div class="tm-sc__end">${time(s.scheduledDeparture, s.estimatedDeparture, "Departs")}<p class="tm-sc__airport"><strong>${esc(s.origin)}</strong> ${esc(places.airport(s.origin))}</p></div><div class="tm-sc__mid" aria-hidden="true">${icon("plane", "icon")}</div><div class="tm-sc__end tm-sc__end--arr">${time(s.scheduledArrival, s.estimatedArrival, "Arrives")}<p class="tm-sc__airport"><strong>${esc(s.destination)}</strong> ${esc(places.airport(s.destination))}</p></div></div>
${s.reason ? `<p class="tm-sc__reason">${icon("info", "icon icon--sm")}<span>${esc(s.reason)}</span></p>` : ""}${help}</article>`;
}

/** Flights on a board: each with its time, its number, where it goes, and how it is running. */
export function board(ctx: PageCtx, rows: readonly air.FlightStatus[], places: Places, o: { showFrom?: boolean } = {}): Html {
  if (rows.length === 0) return "";
  return `<table class="tm-board"><thead><tr><th scope="col">Time</th><th scope="col">Flight</th><th scope="col">${o.showFrom ? "Route" : "To"}</th><th scope="col">Expected</th><th scope="col">Status</th></tr></thead><tbody>${rows
    .map((s) => {
      const late = s.delayMinutes > 0 && s.status !== "cancelled";
      return `<tr class="tm-board__row tm-board__row--${STATUS[s.status].cls}"><td class="tm-board__time">${esc(s.scheduledDeparture)}</td><td><a class="tm-flightno" href="${esc(statusHref(ctx, s.flightNumber, s.date))}">${esc(s.flightNumber)}</a></td><td>${esc(o.showFrom ? `${places.city(s.origin)} to ${places.city(s.destination)}` : places.city(s.destination))}</td><td class="tm-board__time">${esc(s.status === "cancelled" ? "–" : late ? (s.estimatedDeparture ?? "") : s.scheduledDeparture)}</td><td>${pill(s)}</td></tr>`;
    })
    .join("")}</tbody></table>`;
}

export interface StatusPageData {
  places: Places;
  today: string;
  days: string[];
  /** The flight asked for, its status, or that it does not run that day. */
  flight?: { number: string; date: string; status: air.FlightStatus | null } | undefined;
  /** A route asked for, and its flights that day. */
  route?: { origin: string; destination: string; date: string; rows: air.FlightStatus[] } | undefined;
  /** With nothing asked: the hub's departures today. */
  departures?: { origin: string; rows: air.FlightStatus[] } | undefined;
  badDelay: number;
  problem?: string | undefined;
}

export function statusPage(ctx: PageCtx, d: StatusPageData): Html {
  const date = d.flight?.date ?? d.route?.date ?? d.today;
  const dayOptions = d.days.map((iso) => `<option${attrs({ value: iso, selected: iso === date })}>${esc(iso === d.today ? `Today, ${day(iso)}` : day(iso))}</option>`).join("");
  const airports = (name: string, value: string | undefined, label: string) => `<label class="tm-sf__field"><span>${esc(label)}</span><select name="${name}" required><option value="">Choose</option>${d.places.airports.map((a) => `<option${attrs({ value: a.code, selected: a.code === value })}>${esc(`${a.city} (${a.code})`)}</option>`).join("")}</select></label>`;
  const forms = `<div class="tm-sforms"><form class="tm-sf" method="get" action="${esc(href(ctx.prefix, "/status"))}"><p class="tm-sf__title">${icon("search", "icon icon--sm")} By flight number</p><div class="tm-sf__row"><label class="tm-sf__field"><span>Flight number</span><input type="text" name="flight" value="${esc(d.flight?.number ?? "")}" placeholder="TM204" autocomplete="off" required></label><label class="tm-sf__field"><span>Date</span><select name="date">${dayOptions}</select></label><button class="btn tm-btn-sun" type="submit">Check</button></div></form>
<form class="tm-sf tm-sf--route" method="get" action="${esc(href(ctx.prefix, "/status"))}"><p class="tm-sf__title">${icon("plane", "icon icon--sm")} By route</p><div class="tm-sf__row">${airports("from", d.route?.origin, "From")}${airports("to", d.route?.destination, "To")}<label class="tm-sf__field"><span>Date</span><select name="date">${dayOptions}</select></label><button class="btn tm-btn-sun" type="submit">Show flights</button></div></form></div>`;
  const quick = (make: (iso: string) => string) => `<nav class="tm-quickdays" aria-label="Other days">${d.days.map((iso) => `<a${attrs({ href: make(iso), "aria-current": iso === date ? "date" : undefined })}>${esc(iso === d.today ? "Today" : day(iso))}</a>`).join("")}</nav>`;
  let result = "";
  if (d.problem) result = notice({ tone: "warn", body: `<p>${esc(d.problem)}</p>` });
  else if (d.flight) {
    const f = d.flight;
    result = f.status
      ? `${quick((iso) => statusHref(ctx, f.number, iso))}${statusCard(ctx, f.status, d.places, d.badDelay)}`
      : `${quick((iso) => statusHref(ctx, f.number, iso))}${notice({ tone: "info", title: `${f.number} does not fly on ${dayYear(f.date)}`, body: `<p>Check the number, or look the flight up by route: every flight between two cities that day is listed.</p>` })}`;
  } else if (d.route) {
    const r = d.route;
    result = `${quick((iso) => href(ctx.prefix, `/status${query({ from: r.origin, to: r.destination, date: iso })}`))}<h2 class="tm-status__h">${esc(`${d.places.city(r.origin)} to ${d.places.city(r.destination)}, ${dayYear(r.date)}`)}</h2>${
      r.rows.length ? board(ctx, r.rows, d.places) : notice({ tone: "info", title: "No flights that day", body: `<p>We do not fly ${esc(d.places.city(r.origin))} to ${esc(d.places.city(r.destination))} on ${esc(dayYear(r.date))}. Most routes without a nonstop connect in Velmora: <a class="link" href="${esc(href(ctx.prefix, "/help/connections"))}">Connections</a>.</p>` })
    }`;
  } else if (d.departures) {
    result = `<h2 class="tm-status__h">Departures from ${esc(d.places.city(d.departures.origin))} today</h2>${board(ctx, d.departures.rows, d.places)}`;
  }
  return `<section class="tm-rhead tm-statushead"><div class="container"><p class="eyebrow">Flight status</p><h1 class="tm-rhead__title">Is it on time?</h1><p class="tm-rhead__facts"><span>Times are local, and the same clock in all six cities</span></p></div></section>
<div class="container tm-status">${d.flight || d.route ? `<div class="tm-status__result">${result}</div>${forms}` : `${forms}<div class="tm-status__result">${result}</div>`}</div>`;
}
