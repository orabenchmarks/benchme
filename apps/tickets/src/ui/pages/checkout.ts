import { TICKETS_TICKET_TYPE_DEFS, ticketsBandDef, type TicketsEvent, type TicketsTicketType } from "@benchme/scenarios";
import type { PaymentMethod } from "@benchme/site-kit";
import { button, cardFields, choiceCards, date, esc, flowLayout, href, icon, money, notice, panel, plural, priceBreakdown, secureLine, summaryRail, type Choice, type Html, type PageCtx, type PriceLine } from "@benchme/site-ui";
import type { HoldView, OrderView } from "../../services/box-office.js";
import type { PriceList } from "../../services/catalog.js";
import { ticketsOf } from "../e-ticket.js";
import { eventHref, moment, orderHref, posterOf, seatsHref } from "../parts.js";
import { flowSteps } from "./seats.js";

const typeLabel = (t: string) => TICKETS_TICKET_TYPE_DEFS[t as TicketsTicketType]?.label ?? t;
const cap = (s: string) => `${s[0]?.toUpperCase() ?? ""}${s.slice(1)}`;

/** The places of a hold or an order, grouped as a receipt groups them: "2 × Adult, premium", each with its price. */
export function ticketLines(tickets: readonly { type: string; tier: string; price: number }[]): PriceLine[] {
  const groups = new Map<string, { type: string; tier: string; price: number; n: number }>();
  for (const t of tickets) {
    const key = `${t.type}|${t.tier}|${t.price}`;
    const g = groups.get(key);
    if (g) g.n += 1;
    else groups.set(key, { ...t, n: 1 });
  }
  return [...groups.values()].map((g) => ({ label: `${g.n} × ${typeLabel(g.type)}, ${g.tier}`, amount: Math.round(g.price * g.n * 100) / 100, note: `${money(g.price, { cents: true })} each` }));
}

/** A new order's price as lines that add up to its total. */
export function orderLines(o: Pick<HoldView, "tickets" | "flexTotal" | "bookingFee" | "extras" | "member" | "fare">, fee: { perTicket: number; cap: number } | null): PriceLine[] {
  const lines = ticketLines(o.tickets);
  if (o.flexTotal > 0) lines.push({ label: "Flexible fare", amount: o.flexTotal, note: `${money(o.flexTotal / o.tickets.length, { cents: true })} on each ticket` });
  lines.push({ label: "Booking fee", amount: o.bookingFee, kind: "fee", note: o.member ? "None for Reel Club members" : fee ? `${money(fee.perTicket, { cents: true })} a ticket, at most ${money(fee.cap, { cents: true })} an order` : "" });
  for (const e of o.extras) lines.push({ label: `${e.name}${e.quantity > 1 ? ` × ${e.quantity}` : ""}`, amount: e.total, note: e.quantity > 1 ? `${money(e.unitPrice, { cents: true })} each` : "" });
  return lines.map((l) => (l.note === "" ? { label: l.label, amount: l.amount, ...(l.kind ? { kind: l.kind } : {}) } : l));
}

/** An exchange's sums as lines: the new tickets, the old ones counted against them, what is not refunded, the fee. They add up to what is due. */
export function exchangeLines(x: NonNullable<HoldView["exchange"]>): PriceLine[] {
  const lines: PriceLine[] = [
    { label: "New tickets", amount: x.newTickets },
    { label: "Credit for your current tickets", amount: -x.credit, kind: "discount" },
  ];
  if (x.forfeited > 0) lines.push({ label: "Difference not refunded", amount: x.forfeited, note: "The new tickets cost less; the difference is not paid back" });
  lines.push({ label: x.free ? "Exchange fee: a free Reel Club exchange" : "Exchange fee", amount: x.fee, kind: "fee", ...(x.free ? {} : { note: "$2.50 a ticket" }) });
  return lines;
}

export interface CheckoutData {
  hold: HoldView;
  event: TicketsEvent | undefined;
  prices: PriceList | undefined;
}

/** What a member saved on this hold: the member price on each ticket and the booking fee not charged. */
function memberSaving(hold: HoldView, prices: PriceList | undefined): number {
  if (!hold.member || !prices) return 0;
  const usual = hold.tickets.reduce((sum, t) => sum + ((prices.tiers.find((x) => x.tier === t.tier)?.prices[t.type as TicketsTicketType] ?? t.price) - t.price), 0);
  const fee = hold.exchange ? 0 : Math.min(prices.bookingFee.cap, prices.bookingFee.perTicket * hold.tickets.length);
  return Math.round((usual + fee) * 100) / 100;
}

/** The summary beside every step: the showing, the places, the price. */
function rail(ctx: PageCtx, d: CheckoutData, footer?: Html): Html {
  const h = d.hold;
  const band = d.prices && d.prices.band !== "standard" ? ticketsBandDef(d.prices.band) : null;
  const saving = memberSaving(h, d.prices);
  const places = h.seats.length ? h.seats.join(", ") : `${plural(h.tickets.length, "standing place")}`;
  const body = h.exchange
    ? `${priceBreakdown({ lines: exchangeLines(h.exchange), total: { label: "To pay now", amount: h.exchange.due } })}`
    : priceBreakdown({ lines: orderLines(h, d.prices?.bookingFee ?? null), total: { label: "Total", amount: h.total } });
  const notes = [
    band ? `<p class="tk-rail-note">${icon("tag", "icon icon--sm")}<span><strong>${esc(band.label)} prices:</strong> ${esc(band.delta > 0 ? `$${band.delta.toFixed(2)} more on each adult ticket.` : `$${Math.abs(band.delta).toFixed(2)} off each adult ticket.`)} ${esc(band.when)}</span></p>` : "",
    saving > 0 ? `<p class="tk-rail-note tk-rail-note--club">${icon("star", "icon icon--sm")}<span><strong>Reel Club saves you ${esc(money(saving, { cents: true }))}</strong> on this order.</span></p>` : "",
  ].join("");
  const show = `<div class="tk-sumshow">${d.event ? `<span class="tk-sumshow__poster">${posterOf(ctx, d.event)}</span>` : ""}<div><p class="tk-sumshow__title">${esc(h.title)}</p><p class="tk-sumshow__line">${esc(date(h.date, "full"))} · <strong>${esc(h.time)}</strong></p><p class="tk-sumshow__line">${esc(h.venue.name)}, ${esc(h.venue.city)} · ${esc(h.screen)}</p></div></div>`;
  const rows = `<dl class="summary__rows"><div><dt>${h.seats.length ? "Seats" : "Places"}</dt><dd>${esc(places)}</dd></div><div><dt>Fare</dt><dd>${esc(cap(h.fare))}</dd></div></dl>`;
  return summaryRail({ title: h.exchange ? "Your exchange" : "Your tickets", body: `${show}${rows}${body}${notes}`, ...(footer ? { footer } : {}) });
}

/** The hold's clock: the time it runs out, which scripts turn into minutes and seconds left. */
function holdClock(h: HoldView): Html {
  const until = h.expiresAt.slice(11, 16);
  return `<p class="tk-holdclock" data-ui="countdown" data-until="${esc(h.expiresAt)}">${icon("clock", "icon icon--sm")}<span>Your seats are held until <strong data-role="left">${esc(until)} UTC</strong>. After that they go back on sale.</span></p>`;
}

function terms(h: HoldView, live: boolean): Html {
  const rows = [
    { label: "Exchanges", value: `Until ${moment(h.terms.exchangeableUntil)}${h.exchange ? "" : ", for a fee of $2.50 a ticket (free for Reel Club members, twice a month)"}.` },
    { label: "Refunds", value: h.terms.refundableUntil ? `The tickets and extras can be refunded until ${moment(h.terms.refundableUntil)}. The booking fee, the flexible supplement and ticket protection are not refunded.` : live ? "Not refundable, unless we cancel or move the performance." : "Not refundable: a standard fare can only be exchanged." },
    { label: "Your tickets", value: "Sent to your email address and kept under My tickets. Show them at the door on your phone." },
  ];
  return `<dl class="definitions tk-terms">${rows.map((r) => `<div><dt>${esc(r.label)}</dt><dd>${esc(r.value)}</dd></div>`).join("")}</dl>`;
}

export function reviewPage(ctx: PageCtx, d: CheckoutData, o: { changeHref: string }): Html {
  const h = d.hold;
  const live = d.event ? d.event.kind !== "film" : false;
  const places = h.tickets
    .map((t) => `<li class="tk-place"><span class="tk-place__seat">${esc(t.seat ?? "Standing")}</span><span class="tk-place__what">${esc(typeLabel(t.type))} · ${esc(cap(t.tier))}</span><span class="tk-place__price">${esc(money(t.price, { cents: true }))}</span></li>`)
    .join("");
  const exch = h.exchange
    ? panel({
        title: "What the exchange costs",
        body: `<ul class="tk-xsum"><li><span>Credit for order ${esc(h.exchange.orderId)}'s tickets</span><strong>${esc(money(h.exchange.credit, { cents: true }))}</strong></li><li><span>New tickets</span><strong>${esc(money(h.exchange.newTickets, { cents: true }))}</strong></li><li><span>${h.exchange.difference > 0 ? "Difference to pay" : h.exchange.forfeited > 0 ? "Difference not refunded" : "Difference"}</span><strong>${esc(money(h.exchange.difference > 0 ? h.exchange.difference : h.exchange.forfeited, { cents: true }))}</strong></li><li><span>${h.exchange.free ? "Exchange fee (a free Reel Club exchange)" : "Exchange fee, $2.50 a ticket"}</span><strong>${esc(money(h.exchange.fee, { cents: true }))}</strong></li><li class="tk-xsum__due"><span>To pay now</span><strong>${esc(money(h.exchange.due, { cents: true }))}</strong></li></ul><p class="tk-muted">Your fare (${esc(h.fare)}) and extras stay with the order. Once confirmed, the old tickets stop admitting anyone.</p>`,
      })
    : "";
  const main = `${holdClock(h)}${panel({ title: h.seats.length ? "Your seats" : "Your places", aside: `<a class="link" href="${esc(o.changeHref)}">Change</a>`, body: `<ul class="tk-places">${places}</ul>` })}${exch}${panel({ title: "Before you pay", body: terms(h, live) })}
<div class="tk-flow-actions">${button({ label: h.exchange ? "Continue to confirm" : "Continue to payment", href: href(ctx.prefix, `/holds/${encodeURIComponent(h.id)}/pay`), size: "lg", icon: "lock" })}<a class="link" href="${esc(o.changeHref)}">Choose other seats</a></div>`;
  return flowLayout({ stepper: flowSteps(1, { seats: o.changeHref }), title: h.exchange ? "Review your exchange" : "Review your tickets", intro: `${h.title} · ${date(h.date, "full")} at ${h.time}`, main, rail: rail(ctx, d) });
}

/** How a payment is chosen on every page that takes one: the saved cards, then a new one whose fields open under it. */
export function paymentChoices(methods: readonly PaymentMethod[], chosen?: string): Html {
  const pick = chosen ?? methods[0]?.id ?? "new";
  const choices: Choice[] = [
    ...methods.map((m, i) => ({ value: m.id, title: m.label, detail: [`Expires ${String(m.expMonth).padStart(2, "0")}/${m.expYear}`], checked: pick === m.id, ...(i === 0 ? { badge: "Default" } : {}) })),
    // Not `required`: the fields sit under a choice that may not be the chosen one, and the server says what a card typed in lacks.
    { value: "new", title: "Another card", detail: ["Used for this payment only; it is not saved."], checked: pick === "new", reveal: cardFields().replace(/ required(?=[\s>])/g, "") },
  ];
  return choiceCards({ legend: "Pay with", name: "method", choices, hideLegend: true });
}

export function paymentPage(ctx: PageCtx, d: CheckoutData & { methods: readonly PaymentMethod[]; error?: string | undefined; chosen?: string | undefined; reviewHref: string; seatsHref: string }): Html {
  const h = d.hold;
  const due = h.due;
  const free = h.exchange !== null && due === 0;
  const pay = free
    ? panel({ title: "Nothing to pay", body: `<p>This exchange costs nothing more. Confirm it and your new tickets are sent straight away.</p>` })
    : panel({ title: "Pay with", intro: h.exchange ? "The difference and the fee are charged now." : "The whole order is charged now.", body: paymentChoices(d.methods, d.chosen) });
  const label = h.exchange ? (free ? "Confirm the exchange" : `Pay ${money(due, { cents: true })} and exchange`) : `Pay ${money(due, { cents: true })}`;
  const main = `${d.error ? notice({ tone: "error", title: "The payment did not go through", body: `<p>${esc(d.error)}</p><p>Nothing was charged and your seats are still held. Choose another card and try again.</p>` }) : ""}${holdClock(h)}
<form class="tk-pay" method="post" action="${esc(href(ctx.prefix, `/holds/${encodeURIComponent(h.id)}/pay`))}">${pay}
<div class="tk-flow-actions">${button({ label, size: "lg", icon: "lock" })}${secureLine("Card details are sent over an encrypted connection and never shown again.")}</div>
<p class="tk-muted">By paying you accept the <a class="link" href="${esc(href(ctx.prefix, "/help/terms"))}">terms of sale</a> and the exchange and refund terms of this fare.</p></form>`;
  return flowLayout({ stepper: flowSteps(2, { seats: d.seatsHref, review: d.reviewHref }), title: h.exchange ? "Confirm your exchange" : "Payment", intro: `${h.title} · ${date(h.date, "full")} at ${h.time}`, main, rail: rail(ctx, d) });
}

/** A hold that can no longer be bought (used, replaced, run out): said plainly, with the way back to the seats. */
export function notHeldPage(ctx: PageCtx, o: { message: string; seatsHref?: string | undefined }): Html {
  return `<div class="container tk-gone"><p class="tk-eyebrow">Seats not held</p><h1 class="tk-gone__title">Those seats are no longer held for you</h1>${notice({ tone: "warn", body: `<p>${esc(o.message)}</p>` })}<p class="tk-gone__actions">${o.seatsHref ? button({ label: "Choose seats again", href: o.seatsHref, icon: "ticket" }) : ""}${button({ label: "My tickets", href: href(ctx.prefix, "/account/orders"), variant: "secondary" })}</p></div>`;
}

/** The last step: it is bought (or exchanged). The order, the e-tickets, what was paid. */
export function confirmationPage(ctx: PageCtx, d: { order: OrderView; event: TicketsEvent | undefined; exchanged: boolean }): Html {
  const o = d.order;
  const charged = o.payments.length ? o.payments[o.payments.length - 1] : undefined;
  const head = `<section class="tk-confirmed"><div class="tk-confirmed__mark">${icon("check")}</div><div><p class="tk-eyebrow">${d.exchanged ? "Exchange confirmed" : "Order confirmed"} · ${esc(o.id)}</p><h1 class="tk-confirmed__title">${d.exchanged ? "Your new tickets are ready" : "You're going!"}</h1>
<p class="tk-confirmed__text">${esc(o.event.title)}, ${esc(date(o.showing.date, "full"))} at ${esc(o.showing.time)}, ${esc(o.showing.venue.name)}. We have emailed your tickets to <strong>${esc(o.email)}</strong>${charged ? ` and charged ${esc(money(charged.amount, { cents: true }))}` : ""}.</p></div></section>`;
  const lines = orderLines({ ...o, member: o.member }, null);
  const paid = priceBreakdown({ lines, total: { label: "Order total", amount: o.total }, ...(o.paid !== o.total ? { due: { label: "Paid in all, with exchanges", amount: o.paid } } : {}) });
  const main = `${head}<section class="tk-panel-block"><div class="tk-panel-block__head"><h2 class="tk-section-title">Your e-tickets</h2><p class="tk-muted">One for each place. Show them at the door on your phone, or print this page.</p></div>${ticketsOf(o)}</section>
<div class="tk-confirm-grid"><section class="panel"><header class="panel__head"><h2 class="panel__title">What you paid</h2></header><div class="panel__body">${paid}</div></section><section class="panel"><header class="panel__head"><h2 class="panel__title">Good to know</h2></header><div class="panel__body"><ul class="tk-know"><li>${icon("clock", "icon icon--sm")}<span>${o.event.kind === "film" ? `The programme starts at ${esc(o.showing.time)} with about 20 minutes of trailers. The screen opens at ${esc(o.showing.doorsTime)}.` : `Doors open at ${esc(o.showing.doorsTime)}; the performance starts at ${esc(o.showing.time)}.`}</span></li><li>${icon("refresh", "icon icon--sm")}<span>${o.terms.canExchange && o.terms.exchangeableUntil ? `Change of plans? Exchange until ${esc(moment(o.terms.exchangeableUntil))}.` : "These tickets can no longer be exchanged."}</span></li><li>${icon("shield", "icon icon--sm")}<span>${o.terms.refundableUntil ? `Refundable until ${esc(moment(o.terms.refundableUntil))}.` : "Not refundable unless we cancel or move the showing."}</span></li></ul></div></section></div>
<div class="tk-flow-actions">${button({ label: "View this order", href: orderHref(ctx, o.id), icon: "receipt" })}${button({ label: "Find something else", href: href(ctx.prefix, "/whats-on"), variant: "secondary" })}</div>`;
  return `<div class="container flow tk-confirm">${flowSteps(3)}${main}${d.event ? `<p class="tk-muted tk-confirm__more">More about <a class="link" href="${esc(eventHref(ctx, d.event.id))}">${esc(d.event.title)}</a>.</p>` : ""}</div>`;
}

export const seatsAgain = (ctx: PageCtx, showingId: string): string => seatsHref(ctx, showingId);
