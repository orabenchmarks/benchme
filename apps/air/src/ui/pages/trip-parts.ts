import { air } from "@benchme/scenarios";
import { badge, date, esc, href, icon, priceBreakdown, type Html, type PageCtx, type Tone } from "@benchme/site-ui";
import { FARE_NAME, TYPE_NAME, breakdown, day, dayYear, duration, moment, routeBar, segmentList, usd, type Places } from "../parts.js";

/** The pieces the pages about one trip share: its flights, its people, its price, and what cancelling it gives back. */

export const STATE: Readonly<Record<air.TripState, { label: string; tone: Tone }>> = {
  upcoming: { label: "Upcoming", tone: "ok" },
  "in-progress": { label: "Under way", tone: "accent" },
  completed: { label: "Flown", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "error" },
};

export const tripHref = (ctx: PageCtx, id: string, rest = ""): string => href(ctx.prefix, `/trips/${encodeURIComponent(id)}${rest}`);

/** "Velmora to Ostrand", "Velmora to Ostrand and back". */
export const tripTitle = (t: Pick<air.TripView, "origin" | "destination" | "tripType">, places: Places): string => `${places.city(t.origin)} to ${places.city(t.destination)}${t.tripType === "round-trip" ? " and back" : ""}`;

/** "Mon 8 – Fri 12 Mar 2027" or "Mon 8 Mar 2027". */
export function tripDates(t: Pick<air.Trip, "itineraries">): string {
  const first = t.itineraries[0];
  const last = t.itineraries[t.itineraries.length - 1];
  if (!first || !last) return "";
  return first.date === last.date ? dayYear(first.date) : `${day(first.date)} – ${dayYear(last.date)}`;
}

/** What went wrong with a flight, in a line. */
export function disruptionLine(d: air.TripDisruption): string {
  return d.status === "cancelled" ? `${d.flightNumber} on ${date(d.date)} is cancelled: ${d.reason.toLowerCase()}.` : `${d.flightNumber} on ${date(d.date)} is delayed by ${duration(d.delayMinutes)}: ${d.reason.toLowerCase()}.`;
}

/** One direction of a trip as a card: when, the times and places, each flight with its aircraft, and anything wrong with it. */
export function flightCard(it: air.TripItinerary, places: Places, o: { disruptions?: readonly air.TripDisruption[]; aircraft?: ReadonlyMap<string, string>; action?: Html } = {}): Html {
  const wrong = (o.disruptions ?? []).filter((d) => it.segments.some((s) => s.flightNumber === d.flightNumber && s.date === d.date));
  const segments = it.segments.map((s) => ({ ...s, aircraftName: o.aircraft?.get(s.aircraft) ?? s.aircraft }));
  return `<section class="tm-leg${wrong.length ? " tm-leg--disrupted" : ""}"><div class="tm-leg__head"><p><span class="tm-leg__dir">${it.direction === "outbound" ? "Flight out" : "Flight back"}</span>${wrong.map((d) => ` ${badge(d.status === "cancelled" ? "Cancelled" : `Delayed ${duration(d.delayMinutes)}`, "error")}`).join("")}</p><p class="tm-leg__date">${esc(dayYear(it.date))}</p></div>${routeBar(it, places, { size: "lg" })}
<p class="tm-leg__planes">${it.segments.map((s) => `<span class="tm-flightno">${esc(s.flightNumber)}</span>`).join(" · ")} · ${esc([...new Set(segments.map((s) => s.aircraftName))].join(", "))}</p><details><summary>Flight details</summary>${segmentList(segments, places)}</details>${o.action ?? ""}</section>`;
}

/** Who is on the trip: each with their kind, their seat on each flight and their bags. */
export function passengerTable(t: Pick<air.Trip, "passengers" | "itineraries">): Html {
  const flights = t.itineraries.flatMap((it) => it.segments.map((s) => s.flightNumber));
  const rows = t.passengers
    .map((p) => {
      const seats = flights.map((f) => `<span class="tm-pt__seat"><span class="tm-flightno">${esc(f)}</span> ${esc(p.type === "infant" ? "lap" : (p.seats.find((s) => s.flightNumber === f)?.seat ?? "at check-in"))}</span>`).join("");
      const bags = p.type === "infant" ? "None" : p.checkedBags ? `${p.checkedBags} checked` : "Cabin bag only";
      return `<li class="tm-pt__row"><span class="tm-pt__who"><strong>${esc(p.name)}</strong><span>${esc(TYPE_NAME[p.type])}${p.assistance ? " · assistance" : ""}${p.lapOf ? ` · on ${esc(t.passengers.find((x) => x.id === p.lapOf)?.name ?? "a")}'s lap` : ""}</span></span><span class="tm-pt__seats">${seats}</span><span class="tm-pt__bags">${icon("bag", "icon icon--xs")}${esc(bags)}</span></li>`;
    })
    .join("");
  return `<ul class="tm-pt">${rows}</ul>`;
}

/** The trip's price as its lines, what has been paid and how, and what came back. */
export function tripPrice(t: air.TripView, places: Places): Html {
  const paid = t.payments.map((p) => `<li><span>${esc(p.for === "booking" ? "Paid when booked" : "Paid for a change")}</span><span>${esc(usd(p.amount))}</span></li>`);
  if (t.creditApplied > 0) paid.push(`<li><span>Travel credit used</span><span>${esc(usd(t.creditApplied))}</span></li>`);
  const credited = t.changes.filter((c) => c.credited > 0).map((c) => `<li><span>Returned as travel credit on ${esc(moment(c.at).split(",")[0] ?? "")}</span><span>${esc(usd(c.credited))}</span></li>`);
  const refund = t.refund ? `<li class="tm-paid__refund"><span>${esc(t.refund.method === "none" ? "Refunded on cancelling" : t.refund.method === "card" ? "Refunded to the card" : "Returned as travel credit")}</span><span>${esc(usd(t.refund.amount))}</span></li>` : "";
  return `${priceBreakdown({ lines: breakdown(t.priceLines, places), total: { label: "Trip total", amount: t.total } })}<ul class="tm-paid">${paid.join("")}${credited.join("")}${refund}</ul>`;
}

const RULE: Readonly<Record<string, string>> = {
  "within-24h": "It is within 24 hours of booking, so everything comes back to the card that paid, whatever the fare.",
  disruption: "A flight of this trip is cancelled or badly delayed, so everything comes back to the card that paid, whatever the fare.",
  "fare-rules": "After the first 24 hours, the fare's own rules decide what comes back.",
};

/** What cancelling now would give back, as a sentence and its amount. */
export function cancellationWords(t: air.TripView): { title: string; text: string; amount: number | null; allowed: boolean } {
  const c = t.cancellation;
  if (!c.allowed) return { title: "Cannot be cancelled online", text: `${c.message[0]?.toUpperCase() ?? ""}${c.message.slice(1)}.`, amount: null, allowed: false };
  const how = c.method === "card" ? `${usd(c.amount)} back to the card that paid` : c.method === "credit" ? `${usd(c.amount)} as Tallowmere travel credit` : "Nothing comes back";
  const words = air.FARE_FAMILY_INFO.find((f) => f.id === t.fareFamily)?.refunds;
  const fare = c.rule === "fare-rules" && words ? ` ${FARE_NAME[t.fareFamily]}: ${words.toLowerCase()}.` : "";
  return { title: how, text: `${RULE[c.rule] ?? ""}${fare}`, amount: c.amount, allowed: true };
}

/** "Free cancellation until 2 March 2027, 09:00", while it lasts. */
export function freeUntil(t: air.TripView, nowIso: string): string | null {
  return t.status === "confirmed" && t.freeCancellationUntil > nowIso ? `Free cancellation until ${moment(t.freeCancellationUntil)}` : null;
}

