import { air } from "@benchme/scenarios";
import { badge, button, date, esc, href, icon, notice, panel, type Html, type PageCtx } from "@benchme/site-ui";
import type { ChangePreview } from "../../domain/ports.js";
import { FARE_NAME, moment, partyLine, usd, type Places } from "../parts.js";
import { STATE, cancellationWords, disruptionLine, flightCard, freeUntil, passengerTable, tripDates, tripHref, tripPrice, tripTitle } from "./trip-parts.js";

/** What each way of changing the trip would come to now, as the rules priced it (or why it cannot be done). */
export interface TripOptions {
  rebook: Partial<Record<air.Direction, ChangePreview>>;
  bag: ChangePreview | null;
  extras: Partial<Record<air.ExtraId, ChangePreview>>;
}

export interface TripPageData {
  trip: air.TripView;
  places: Places;
  aircraft: ReadonlyMap<string, string>;
  now: string;
  options: TripOptions | null;
  flash?: Html | undefined;
}

const EXTRA_NAME: Readonly<Record<air.ExtraId, string>> = { priority: "Priority boarding", lounge: "Lounge pass", insurance: "Travel insurance" };
const sentence = (m: string) => `${m[0]?.toUpperCase() ?? ""}${m.slice(1)}${/[.!?]$/.test(m) ? "" : "."}`;
/** A rebooking to the flights the trip already has is refused as the same flights only once every other rule has let it through: so that refusal means the direction can be changed. */
const changeable = (p: ChangePreview | undefined): boolean => p !== undefined && !p.ok && p.code === "SAME_ITINERARY";

function action(o: { icon: string; title: string; text: Html; href?: string | undefined; label?: string; off?: boolean }): Html {
  return `<li class="tm-act${o.off ? " tm-act--off" : ""}">${icon(o.icon, "icon tm-act__icon")}<div class="tm-act__body"><p class="tm-act__title">${esc(o.title)}</p><p class="tm-act__text">${o.text}</p></div>${o.href && !o.off ? `<a class="btn btn--secondary btn--sm tm-act__go" href="${esc(o.href)}">${esc(o.label ?? "Change")}</a>` : ""}</li>`;
}

/** What can still be done with the trip, each with what it would cost or give back, or why it cannot be done online. */
function actions(ctx: PageCtx, t: air.TripView, o: TripOptions): Html {
  const info = air.FARE_FAMILY_INFO.find((f) => f.id === t.fareFamily);
  const items: Html[] = [];
  for (const it of t.itineraries) {
    const p = o.rebook[it.direction];
    const disrupted = t.disruptions.some((d) => d.direction === it.direction);
    const ok = changeable(p);
    const why = p && !p.ok && !ok ? sentence(p.message) : "";
    items.push(
      action({
        icon: "calendar",
        title: `Change the flight ${it.direction === "outbound" ? "out" : "back"}`,
        text: ok ? esc(disrupted ? "Free, whatever the fare: your flight is disrupted. Same route, the original day or up to three days later." : `${FARE_NAME[t.fareFamily]}: ${info?.changes.toLowerCase() ?? ""}. The cost is shown for each flight before you choose.`) : esc(why),
        href: tripHref(ctx, t.id, `/change?direction=${it.direction}`),
        label: "Find flights",
        off: !ok,
      }),
    );
  }
  const open = o.bag !== null && (o.bag.ok || !["ALREADY_DEPARTED", "TOO_CLOSE_TO_DEPARTURE", "TRIP_CANCELLED"].includes(o.bag.code));
  const closed = o.bag && !o.bag.ok && !open ? sentence(o.bag.message) : "";
  items.push(action({ icon: "seat", title: "Choose or change seats", text: esc(open ? "See the seat map for each flight. A dearer seat costs the difference; a cheaper one gives nothing back." : closed), href: tripHref(ctx, t.id, "/seats"), label: "Seats", off: !open }));
  const bagText = o.bag?.ok ? `A first extra checked bag for one passenger: ${usd(o.bag.due)} for the trip. Cheaper than at the airport.` : closed || (o.bag && !o.bag.ok ? sentence(o.bag.message) : "");
  const extraText = (Object.keys(EXTRA_NAME) as air.ExtraId[])
    .map((e) => {
      const p = o.extras[e];
      if (!p) return "";
      return p.ok ? `${EXTRA_NAME[e]} ${p.due > 0 ? usd(p.due) : "included"}` : `${EXTRA_NAME[e]}: ${p.code === "EXTRA_ALREADY_ADDED" ? "on the trip" : p.code === "EXTRA_AT_BOOKING_ONLY" ? "sold with a booking only" : p.code === "EXTRA_NOT_AVAILABLE" ? "no lounge on this trip" : "not now"}`;
    })
    .filter(Boolean)
    .join(" · ");
  items.push(action({ icon: "bag", title: "Add bags and extras", text: `${esc(bagText)}${extraText ? `<span class="tm-act__more">${esc(extraText)}</span>` : ""}`, href: tripHref(ctx, t.id, "/bags"), label: "Add", off: !open }));
  items.push(action({ icon: "user", title: "Correct a name", text: esc(open ? "Free, for a spelling mistake of up to three letters. A trip cannot be passed to someone else." : closed), href: tripHref(ctx, t.id, "/name"), label: "Correct", off: !open }));
  const c = cancellationWords(t);
  items.push(action({ icon: "close", title: "Cancel the trip", text: `<strong>${esc(c.title)}</strong>${c.allowed ? `. ${esc(c.text)}` : ` ${esc(c.text)}`}`, href: tripHref(ctx, t.id, "/cancel"), label: "Cancel", off: !c.allowed }));
  return `<ul class="tm-acts">${items.join("")}</ul>`;
}

export function tripPage(ctx: PageCtx, d: TripPageData): Html {
  const t = d.trip;
  const state = STATE[t.state];
  const free = freeUntil(t, d.now);
  const head = `<section class="tm-thead"><div class="container"><nav class="tm-thead__crumbs"><a href="${esc(href(ctx.prefix, "/trips"))}">${icon("chevron-left", "icon icon--xs")} My trips</a></nav>
<div class="tm-thead__row"><div><p class="tm-thead__ref">Booking reference <span class="tm-ref tm-ref--lg">${esc(t.id)}</span></p><h1 class="tm-thead__title">${esc(tripTitle(t, d.places))}</h1><p class="tm-thead__facts"><span>${esc(tripDates(t))}</span><span>${esc(partyLine({ adults: t.passengers.filter((p) => p.type === "adult").length, children: t.passengers.filter((p) => p.type === "child").length, infants: t.passengers.filter((p) => p.type === "infant").length }))}</span><span>${esc(FARE_NAME[t.fareFamily])}</span></p></div>
<div class="tm-thead__state">${badge(state.label, state.tone)}${free ? `<p>${icon("refresh", "icon icon--sm")}<span>${esc(free)}</span></p>` : ""}</div></div></div></section>`;
  const disrupted = t.disruptions.length
    ? notice({
        tone: "error",
        title: t.disruptions.some((x) => x.status === "cancelled") ? "A flight of this trip is cancelled" : "A flight of this trip is badly delayed",
        body: `${t.disruptions.map((x) => `<p>${esc(disruptionLine(x))}</p>`).join("")}<p>Whatever your fare, you can move to another flight on the same route, on the original day or up to three days later, at no cost; or cancel the trip for a full refund to your card.</p><p class="tm-notice-actions">${t.disruptions
          .map((x) => x.direction)
          .filter((x, i, all) => all.indexOf(x) === i)
          .map((dir) => button({ label: `Rebook the flight ${dir === "outbound" ? "out" : "back"} free`, href: tripHref(ctx, t.id, `/change?direction=${dir}`), size: "sm" }))
          .join("")}${button({ label: "Cancel for a full refund", href: tripHref(ctx, t.id, "/cancel"), size: "sm", variant: "secondary" })}<a class="link" href="${esc(href(ctx.prefix, "/help/disruptions"))}">If we cancel or delay your flight</a></p>`,
      })
    : "";
  const cancelled = t.status === "cancelled" && t.refund ? notice({ tone: "info", title: `Cancelled on ${moment(t.cancelledAt ?? t.bookedAt)}`, body: `<p>${esc(t.refund.method === "none" ? "Nothing came back: the fare is not refundable." : t.refund.method === "card" ? `${usd(t.refund.toCard)} went back to the card that paid${t.refund.toCredit ? `, and ${usd(t.refund.toCredit)} as travel credit` : ""}.` : `${usd(t.refund.amount)} came back as Tallowmere travel credit.`)}</p>` }) : "";
  const history = t.changes.length
    ? panel({ title: "Changes made", body: `<ul class="tm-history">${t.changes.map((c) => `<li><span class="tm-history__when">${esc(moment(c.at))}</span><span>${esc(c.kinds.map((k) => ({ rebook: "Flights changed", seats: "Seats chosen", bags: "Bags added", extras: "Extras added", name: "Name corrected" })[k] ?? k).join(", "))}</span><span>${esc(c.charged > 0 ? `${usd(c.charged)} paid` : c.credited > 0 ? `${usd(c.credited)} credited` : "No charge")}</span></li>`).join("")}</ul>` })
    : "";
  const main = `${d.flash ?? ""}${disrupted}${cancelled}<div class="tm-legs">${t.itineraries.map((it) => flightCard(it, d.places, { disruptions: t.disruptions, aircraft: d.aircraft })).join("")}</div>
${panel({ title: "Passengers", body: `${passengerTable(t)}${t.extras.length ? `<p class="tm-review-extras">${t.extras.map((e) => badge(EXTRA_NAME[e], "accent")).join(" ")}</p>` : ""}` })}
${panel({ title: "Price and payments", body: tripPrice(t, d.places) })}${history}`;
  const side = d.options ? panel({ title: "What you can do", intro: `Online until two hours before the flight. Prices are worked out on ${date(d.now.slice(0, 10))}.`, body: actions(ctx, t, d.options) }) : panel({ title: "This trip", body: `<p>${esc(t.state === "completed" ? "This trip has been flown. Its receipt is the price below." : t.state === "cancelled" ? "This trip is cancelled. It cannot be restored; book again from the home page." : "This trip is under way: changes are made at the airport.")}</p><p>${button({ label: "Book a flight", href: href(ctx.prefix, "/"), variant: "secondary", size: "sm" })}</p>` });
  return `${head}<div class="container tm-trip"><div class="tm-trip__main">${main}</div><aside class="tm-trip__side">${side}<p class="tm-trip__phone">${icon("phone", "icon icon--sm")}<span>Pets in the cabin, unaccompanied minors and groups are arranged by phone. <a class="link" href="${esc(href(ctx.prefix, "/help/special-requests"))}">How</a></span></p></aside></div>`;
}
