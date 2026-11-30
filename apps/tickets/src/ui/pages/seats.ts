import { TICKETS_AGE_RULE_DEFS, TICKETS_TICKET_TYPE_DEFS, TICKETS_TICKET_TYPES, type TicketsAgeRule, type TicketsTicketType } from "@benchme/scenarios";
import { attrs, counter, date, esc, href, icon, money, notice, plural, stepper, type Html, type PageCtx } from "@benchme/site-ui";
import type { SeatMapView } from "../../services/views.js";
import { ACCESS_LABEL, FORMAT_NOTE, KIND_LABEL, ageBadge, eventHref, posterOf, runtime } from "../parts.js";
import { seatLegend, seatMap } from "../seat-map.js";

/** What a buyer has chosen on the seats page so far: kept across a refusal and a sign-in, so nothing is chosen twice. */
export interface SeatChoice {
  how: "pick" | "best" | "auto";
  seats: string[];
  counts: Partial<Record<TicketsTicketType, number>>;
  tier: string;
  wheelchair: number;
  fare: "standard" | "flex";
  extras: Record<string, number>;
}

export const emptyChoice = (): SeatChoice => ({ how: "auto", seats: [], counts: {}, tier: "", wheelchair: 0, fare: "standard", extras: {} });

export interface SeatsData {
  map: SeatMapView;
  event: { id: string; kind: string; genre: string; title: string; tagline?: string; people?: { role: string; name: string }[] };
  member: boolean;
  signedIn: boolean;
  choice: SeatChoice;
  /** The order these seats are to replace, when the buyer is exchanging one. */
  exchange?: { orderId: string; tickets: number; fare: string; counts: Partial<Record<TicketsTicketType, number>> } | undefined;
  error?: { title: string; text: string } | undefined;
}

export const FLOW_STEPS = ["Seats", "Review", "Payment", "Tickets"] as const;
export const flowSteps = (current: number, back?: { seats?: string; review?: string }): Html =>
  stepper({ label: "Buying tickets", current, steps: FLOW_STEPS.map((label, i) => (i === 0 && back?.seats ? { label, href: back.seats } : i === 1 && back?.review ? { label, href: back.review } : { label })) });

/** The age rule in the words a parent needs before choosing tickets. */
function ageNote(rule: string, title: string): Html {
  const def = TICKETS_AGE_RULE_DEFS[rule as TicketsAgeRule];
  if (!def) return "";
  const tone = def.children === "not-sold" ? "warn" : "info";
  return `<div class="tk-agenote tk-agenote--${tone}">${ageBadge(rule)}<p><strong>${esc(title)} is ${esc(def.label)}.</strong> ${esc(def.statement)}</p></div>`;
}

function ticketsStep(d: SeatsData): Html {
  const sold = Object.keys(d.map.tiers[0]?.prices ?? {}) as TicketsTicketType[];
  const types = TICKETS_TICKET_TYPES.filter((t) => sold.includes(t));
  const cheapest = (t: TicketsTicketType) => Math.min(...d.map.tiers.filter((x) => !x.onRequest && x.prices[t] !== undefined).map((x) => ((d.member && x.memberPrices?.[t] !== undefined ? x.memberPrices[t] : x.prices[t]) as number)));
  const counts = d.exchange ? d.exchange.counts : d.choice.counts;
  const rows = types
    .map((t) => {
      const def = TICKETS_TICKET_TYPE_DEFS[t];
      const price = cheapest(t);
      const hint = `${def.whoFor}${Number.isFinite(price) ? ` From ${money(price, { cents: true })}${t === "family" ? " a seat" : ""}.` : ""}`;
      if (t === "family") {
        const v = counts.family ?? 0;
        const opts = [0, 4, 8].map((n) => `<option${attrs({ value: String(n), selected: v === n })}>${n === 0 ? "None" : `${n / 4} bundle${n > 4 ? "s" : ""}, ${n} seats`}</option>`).join("");
        return `<div class="tk-ttype-row"><label class="tk-ttype-row__label" for="f-family">${esc(def.label)}<span class="counter__hint">${esc(hint)}</span></label><select class="field__input field__select tk-ttype-row__select" id="f-family" name="family" data-type="family">${opts}</select></div>`;
      }
      return counter({ label: def.label, name: t, value: counts[t] ?? 0, min: 0, max: d.map.maxTickets, hint });
    })
    .join("");
  const notSold = TICKETS_TICKET_TYPES.filter((t) => !sold.includes(t) && (t === "child" || t === "family"));
  const exchange = d.exchange ? `<p class="tk-note">${icon("refresh", "icon icon--sm")}<span>An exchange keeps the number of tickets: choose ${esc(plural(d.exchange.tickets, "seat"))}. You can change the ticket types.</span></p>` : "";
  return `<section class="tk-step" aria-labelledby="step-tickets"><h2 class="tk-step__title" id="step-tickets"><span class="tk-step__n">1</span>Tickets</h2>${exchange}${ageNote(d.map.showing.ageRule, d.map.showing.title)}
<div class="tk-ttype-list" data-role="counts">${rows}</div><p class="tk-note">${icon("info", "icon icon--sm")}<span>Up to ${d.map.maxTickets} tickets in an order.${notSold.length ? ` ${notSold.map((t) => TICKETS_TICKET_TYPE_DEFS[t].label).join(" and ")} tickets are not sold for this ${d.event.kind === "film" ? "film" : "event"}.` : ""}</span></p></section>`;
}

/** What the map asks of a buyer, by what this room has: pairs only where there are recliners, companions only where there are spaces. */
function introOf(map: SeatsData["map"]): string {
  const has = (code: string) => map.rows.some((r) => r.layout.includes(code));
  const notes = [has("r") ? "Recliners come in pairs." : "", has("c") ? "A companion seat goes with its wheelchair space." : "", has("v") ? "Restricted-view seats are marked with stripes." : ""].filter(Boolean);
  const standing = map.areas.length ? " Standing places are not numbered: ask for them below." : "";
  return `Pick your seats on the map, one for each ticket.${notes.length ? ` ${notes.join(" ")}` : ""}${standing}`;
}

function seatsStep(d: SeatsData, chosen: ReadonlySet<string>): Html {
  const cinema = d.map.showing.format !== "live";
  const tiers = d.map.tiers.map((t) => `<option${attrs({ value: t.tier, selected: d.choice.tier === t.tier, disabled: t.free === 0 })}>${esc(t.name)}${t.onRequest ? " (on request)" : ""}${t.free === 0 ? " (sold out)" : ` · ${t.free} free, up to ${t.largestBlock} together`}</option>`).join("");
  const standing = d.map.areas.length > 0;
  const best = `<div class="tk-best"><div class="tk-best__copy"><h3 class="tk-best__title">${standing ? "Standing, or the best seats together" : "Best available"}</h3><p>${standing ? "Standing places are not numbered: choose the standing tier and we hold that many places. For seats, we find the best ones side by side." : "We find the best seats side by side for your party, near the middle of a good row. We never split a party."}</p></div>
<div class="tk-best__form"><label class="field__label" for="f-tier">Where</label><select class="field__input field__select" id="f-tier" name="tier"><option value="">${standing ? "Anywhere, cheapest first" : "Cheapest tier with room"}</option>${tiers}</select><button class="btn btn--secondary" type="submit" name="how" value="best">${icon("sparkle", "icon icon--sm")}<span>Find the best ${standing ? "places" : "seats"}</span></button></div></div>`;
  const map = `<div class="tk-mapwrap">${seatMap(d.map, { cinema, chosen })}${seatLegend(d.map, { member: d.member })}</div>`;
  return `<section class="tk-step" aria-labelledby="step-seats"><h2 class="tk-step__title" id="step-seats"><span class="tk-step__n">2</span>${standing ? "Places" : "Seats"}</h2>
<p class="tk-step__intro">${esc(introOf(d.map))}</p>${map}
<div class="tk-pick-actions"><button class="btn btn--primary" type="submit" name="how" value="pick">${icon("check", "icon icon--sm")}<span>Hold the seats I picked</span></button><span class="tk-or">or</span></div>${best}</section>`;
}

function accessStep(d: SeatsData): Html {
  const spaces = d.map.wheelchairSpaces;
  const free = spaces.filter((s) => s.status === "access" || s.status === "free").length;
  return `<section class="tk-step tk-step--small" aria-labelledby="step-access"><h2 class="tk-step__title" id="step-access">${icon("accessible", "icon")}<span>Wheelchair users</span></h2>
<p class="tk-step__intro">${spaces.length ? `${plural(free, "wheelchair space")} free here, each with a companion seat beside it. They are kept for wheelchair users and their companions until an hour before the start.` : "This room has no wheelchair spaces."}</p>${spaces.length ? counter({ label: "Wheelchair users in your party", name: "wheelchair", value: d.choice.wheelchair, min: 0, max: Math.max(1, spaces.length) }) : ""}${
    d.map.showing.access.length ? `<p class="tk-note">${icon("info", "icon icon--sm")}<span>This showing is ${esc(d.map.showing.access.map((a) => ACCESS_LABEL[a]?.toLowerCase()).join(" and "))}.</span></p>` : ""
  }</section>`;
}

function fareStep(d: SeatsData, n: number): Html {
  if (d.map.flexSupplement === null || d.exchange) return "";
  const flex = d.map.flexSupplement;
  const card = (value: "standard" | "flex", title: string, lines: string[], aside: string) =>
    `<label class="tk-fare"><input${attrs({ type: "radio", name: "fare", value, checked: d.choice.fare === value })}><span class="tk-fare__body"><span class="tk-fare__title">${esc(title)}</span>${lines.map((l) => `<span class="tk-fare__line">${esc(l)}</span>`).join("")}</span><span class="tk-fare__aside">${esc(aside)}</span></label>`;
  return `<section class="tk-step" aria-labelledby="step-fare"><h2 class="tk-step__title" id="step-fare"><span class="tk-step__n">${n}</span>Your fare</h2><div class="tk-fares">${card("standard", "Standard", ["Exchange up to 2 hours before the start, for a fee.", "Not refundable."], "Included")}${card("flex", "Flexible", ["Exchange up to 2 hours before the start.", "Refund the tickets up to 24 hours before the start."], `+${money(flex, { cents: true })} a ticket`)}</div></section>`;
}

function extrasStep(d: SeatsData, n: number): Html {
  if (d.exchange || d.map.extras.length === 0) return "";
  const rows = d.map.extras
    .map((x) => {
      const q = d.choice.extras[x.code] ?? 0;
      const price = x.per === "ticket" ? `${money(x.price, { cents: true })} a ticket` : x.per === "order" ? `${money(x.price, { cents: true })} an order` : money(x.price, { cents: true });
      const control =
        x.per === "each"
          ? `<span class="tk-extra__qty"><label class="visually-hidden" for="f-extra-${esc(x.code)}">How many: ${esc(x.name)}</label><select class="field__input field__select" id="f-extra-${esc(x.code)}" name="extra_${esc(x.code)}" data-extra="${esc(x.code)}">${[0, 1, 2, 3, 4, 5, 6].map((k) => `<option${attrs({ value: String(k), selected: q === k })}>${k === 0 ? "None" : k}</option>`).join("")}</select></span>`
          : `<span class="tk-extra__qty"><input${attrs({ type: "checkbox", name: `extra_${x.code}`, value: "1", checked: q > 0, "data-extra": x.code, id: `f-extra-${x.code}`, "aria-label": `Add ${x.name}` })}></span>`;
      return `<div class="tk-extra"><span class="tk-extra__icon">${icon(x.code.startsWith("combo") ? "cup" : x.code === "parking" ? "car" : x.code === "programme" ? "receipt" : "shield")}</span><span class="tk-extra__body"><label class="tk-extra__name" for="f-extra-${esc(x.code)}">${esc(x.name)}</label><span class="tk-extra__detail">${esc(x.detail)}</span></span><span class="tk-extra__price">${esc(price)}</span>${control}</div>`;
    })
    .join("");
  return `<section class="tk-step" aria-labelledby="step-extras"><h2 class="tk-step__title" id="step-extras"><span class="tk-step__n">${n}</span>Make a night of it</h2><p class="tk-step__intro">Optional. Nothing here is added unless you choose it.</p><div class="tk-extras">${rows}</div></section>`;
}

/** The summary beside the form: the showing, then what scripts work out as seats are picked; without them, the next page has it all. */
function rail(ctx: PageCtx, d: SeatsData): Html {
  const s = d.map.showing;
  const config = {
    member: d.member,
    tiers: Object.fromEntries(d.map.tiers.map((t) => [t.tier, { name: t.name, prices: d.member && t.memberPrices ? t.memberPrices : t.prices }])),
    fee: d.member ? { perTicket: 0, cap: 0 } : d.map.bookingFee,
    flex: d.map.flexSupplement ?? 0,
    extras: d.map.extras.map((x) => ({ code: x.code, name: x.name, price: x.price, per: x.per })),
    max: d.map.maxTickets,
    exchange: d.exchange ? d.exchange.tickets : 0,
    labels: Object.fromEntries(TICKETS_TICKET_TYPES.map((t) => [t, TICKETS_TICKET_TYPE_DEFS[t].label])),
  };
  return `<aside class="tk-rail" aria-label="Your selection"><div class="tk-rail__card"><div class="tk-rail__show"><span class="tk-rail__poster">${posterOf(ctx, d.event)}</span><div><p class="tk-rail__title">${esc(s.title)}</p><p class="tk-rail__line">${esc(date(s.date, "full"))} · <strong>${esc(s.time)}</strong></p><p class="tk-rail__line">${esc(s.venue.name)} · ${esc(s.screen)}</p></div></div>
<div class="tk-rail__live" data-role="summary" data-config="${esc(JSON.stringify(config))}"><p class="tk-rail__empty">${d.exchange ? `Choose ${esc(plural(d.exchange.tickets, "seat"))} for the exchange.` : "Choose your tickets, then your seats."} Every price is confirmed on the next page, before you pay.</p></div>
<button class="btn btn--primary btn--lg btn--block" type="submit" name="how" value="auto">${icon("lock", "icon icon--sm")}<span>${d.signedIn ? "Hold seats and continue" : "Sign in and hold seats"}</span></button>
<p class="tk-rail__hold">${icon("clock", "icon icon--sm")}<span>Seats are held for ${d.map.holdMinutes} minutes while you pay.</span></p></div></aside>`;
}

export function seatsPage(ctx: PageCtx, d: SeatsData): Html {
  const s = d.map.showing;
  const chosen = new Set(d.choice.seats);
  const action = href(ctx.prefix, `/showtimes/${encodeURIComponent(s.id)}/seats`);
  const steps = [ticketsStep(d), seatsStep(d, chosen), accessStep(d)];
  let n = 3;
  const fare = fareStep(d, n);
  if (fare) n += 1;
  const extras = extrasStep(d, n);
  const head = `<header class="tk-seats__head"><div><p class="tk-eyebrow">${esc(KIND_LABEL[s.kind] ?? s.kind)} · ${esc(s.format === "live" ? `Doors ${s.doorsTime}` : (FORMAT_NOTE[s.format] ?? s.format))}</p><h1 class="tk-seats__title"><a href="${esc(eventHref(ctx, s.eventId))}">${esc(s.title)}</a></h1>
<p class="tk-seats__facts">${ageBadge(s.ageRule)}<span>${esc(date(s.date, "full"))}</span><span><strong>${esc(s.time)}</strong>${s.kind === "film" ? "" : ` · doors ${esc(s.doorsTime)}`}</span><span>${esc(s.venue.name)}, ${esc(s.screen)}</span><span>${esc(runtime(s.runtimeMinutes))}</span>${s.bandLabel !== "Standard" ? `<span class="tk-band">${esc(s.bandLabel)} prices</span>` : ""}</p></div></header>`;
  const error = d.error ? notice({ tone: "error", title: d.error.title, body: `<p>${esc(d.error.text)}</p>` }) : "";
  const exchange = d.exchange ? notice({ tone: "info", title: `Exchanging order ${d.exchange.orderId}`, body: `<p>The seats you hold here replace the ones you have. Your fare (${esc(d.exchange.fare)}) and any extras stay as they are; you see what it costs before you confirm.</p>` }) : "";
  const hidden = d.exchange ? `<input type="hidden" name="exchange" value="${esc(d.exchange.orderId)}">` : "";
  return `<div class="container tk-seats">${flowSteps(0)}${head}${error}${exchange}
<form class="tk-seats__grid" method="post" action="${esc(action)}" data-ui="seat-form">${hidden}<div class="tk-seats__main">${steps.join("")}${fare}${extras}</div>${rail(ctx, d)}</form></div>`;
}
