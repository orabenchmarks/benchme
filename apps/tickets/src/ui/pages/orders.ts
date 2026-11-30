import type { TicketsEvent } from "@benchme/scenarios";
import { accountLayout, badge, button, date, emptyState, esc, href, icon, money, notice, panel, plural, priceBreakdown, query, tabs, type Html, type PageCtx } from "@benchme/site-ui";
import type { MembershipView, OrderView } from "../../services/box-office.js";
import type { EventSummary } from "../../services/catalog.js";
import type { ShowtimeView } from "../../services/views.js";
import { ticketsOf } from "../e-ticket.js";
import { FORMAT_LABEL, eventHref, moment, orderHref, posterOf, venueHref } from "../parts.js";
import { showtimePicker } from "./event.js";
import { orderLines } from "./checkout.js";

const NAV = [
  { label: "My tickets", href: "/account/orders", icon: "ticket" },
  { label: "Reel Club", href: "/account/membership", icon: "star" },
  { label: "Account", href: "/account", icon: "user" },
  { label: "Payment methods", href: "/account/payment-methods", icon: "card" },
] as const;

/** An account page's frame: the account's sections down the side, the page beside them. */
export function accountFrame(ctx: PageCtx, o: { title: string; intro?: string; current: string; main: Html; aside?: Html }): Html {
  return accountLayout({ title: o.title, ...(o.intro ? { intro: o.intro } : {}), ...(o.aside ? { aside: o.aside } : {}), nav: NAV.map((n) => ({ ...n, href: href(ctx.prefix, n.href) })), current: href(ctx.prefix, o.current), main: o.main });
}

/** An order's state as a badge: refunded, cancelled or moved by us, or simply confirmed. */
export function orderBadge(o: OrderView): Html {
  if (o.status === "refunded") return badge("Refunded", "neutral");
  if (o.showing.status === "cancelled") return badge("Showing cancelled", "error");
  if (o.showing.change?.kind === "rescheduled") return badge("Moved", "warn");
  if (!o.upcoming) return badge("Past", "neutral");
  return badge("Confirmed", "ok");
}

function orderCard(ctx: PageCtx, o: OrderView, event: TicketsEvent | undefined): Html {
  const places = o.seats.length ? `Seats ${o.seats.join(", ")}` : plural(o.tickets.length, "standing place");
  return `<li class="tk-ocard"><a class="tk-ocard__link" href="${esc(orderHref(ctx, o.id))}"><span class="tk-ocard__poster">${posterOf(ctx, event ?? { id: o.event.id, kind: o.event.kind, title: o.event.title, genre: "" })}</span>
<span class="tk-ocard__body"><span class="tk-ocard__top"><span class="tk-ocard__id">${esc(o.id)}</span>${orderBadge(o)}</span><span class="tk-ocard__title">${esc(o.event.title)}</span><span class="tk-ocard__when">${esc(date(o.showing.date, "full"))} · ${esc(o.showing.time)}</span><span class="tk-ocard__where">${esc(o.showing.venue.name)}, ${esc(o.showing.venue.city)} · ${esc(o.showing.screen)}</span><span class="tk-ocard__seats">${esc(places)} · ${esc(plural(o.tickets.length, "ticket"))}</span></span>
<span class="tk-ocard__aside"><span class="tk-ocard__paid">${esc(money(o.paid, { cents: true }))}</span><span class="tk-ocard__fare">${esc(o.fare === "flex" ? "Flexible" : "Standard")} fare</span>${icon("chevron-right", "icon icon--sm")}</span></a></li>`;
}

export function ordersPage(ctx: PageCtx, d: { when: "upcoming" | "past"; orders: OrderView[]; counts: { upcoming: number; past: number }; events: Map<string, TicketsEvent>; pager: Html }): Html {
  const t = tabs(
    [
      { label: "Upcoming", href: href(ctx.prefix, "/account/orders"), current: d.when === "upcoming", count: d.counts.upcoming },
      { label: "Past and refunded", href: href(ctx.prefix, "/account/orders?when=past"), current: d.when === "past", count: d.counts.past },
    ],
    "Orders",
  );
  const list = d.orders.length
    ? `<ul class="tk-ocards">${d.orders.map((o) => orderCard(ctx, o, d.events.get(o.event.id))).join("")}</ul>${d.pager}`
    : emptyState({ icon: "ticket", title: d.when === "upcoming" ? "Nothing booked yet" : "No past orders", text: d.when === "upcoming" ? "Tickets you buy appear here, with their e-tickets and what you can still change." : "Orders for showings that have been, and refunded orders, appear here.", action: button({ label: "See what's on", href: href(ctx.prefix, "/whats-on") }) });
  return `${t}${list}`;
}

function changeNotice(o: OrderView): Html {
  const c = o.showing.change;
  if (!c || o.status === "refunded") return "";
  if (c.kind === "cancelled") return notice({ tone: "error", title: "We cancelled this showing", body: `<p>${esc(c.reason)} (announced ${esc(date(c.announcedOn))}). Your whole order can be refunded: tickets, fees and extras.</p>` });
  return notice({ tone: "warn", title: `Moved to ${date(o.showing.date, "full")} at ${o.showing.time}`, body: `<p>${esc(c.reason)}${c.from ? ` It was first on ${esc(date(c.from.date, "full"))} at ${esc(c.from.time)}.` : ""} Your tickets are valid for the new date, or the whole order can be refunded before then.</p>` });
}

function whatNow(ctx: PageCtx, o: OrderView): Html {
  if (o.status === "refunded") return `<p>This order was refunded on ${esc(date(o.refund?.on ?? ""))}: ${esc(money(o.refund?.amount ?? 0, { cents: true }))} went back to the card it was paid with.</p>`;
  if (!o.upcoming) return `<p>This showing has been. We hope you enjoyed it.</p>`;
  const rows: string[] = [];
  rows.push(
    o.terms.canExchange
      ? `<li class="tk-can"><span class="tk-can__icon">${icon("refresh")}</span><span class="tk-can__body"><strong>Exchange</strong><span>Another time${o.event.kind === "film" ? " or another film" : " for the same show"}, until ${esc(moment(o.terms.exchangeableUntil ?? ""))}.</span></span>${button({ label: "Exchange", href: orderHref(ctx, o.id, "/exchange"), variant: "secondary", size: "sm" })}</li>`
      : `<li class="tk-can tk-can--no"><span class="tk-can__icon">${icon("refresh")}</span><span class="tk-can__body"><strong>Exchange</strong><span>${o.terms.exchangeableUntil ? `Exchanges closed at ${esc(moment(o.terms.exchangeableUntil))}, two hours before the start.` : "These tickets cannot be exchanged."}</span></span></li>`,
  );
  rows.push(
    o.terms.canRefund
      ? `<li class="tk-can"><span class="tk-can__icon">${icon("shield")}</span><span class="tk-can__body"><strong>Refund</strong><span>${esc(money(o.terms.refundAmount ?? 0, { cents: true }))} back to your card${o.terms.refundableUntil ? `, until ${esc(moment(o.terms.refundableUntil))}` : ""}.</span></span>${button({ label: "Refund", href: orderHref(ctx, o.id, "/refund"), variant: "secondary", size: "sm" })}</li>`
      : `<li class="tk-can tk-can--no"><span class="tk-can__icon">${icon("shield")}</span><span class="tk-can__body"><strong>Refund</strong><span>${o.fare === "flex" && o.terms.refundableUntil ? `Refunds closed at ${esc(moment(o.terms.refundableUntil))}, a day before the start.` : "Not refundable: only flexible tickets, and tickets for a showing we cancel or move, can be refunded."}</span></span></li>`,
  );
  return `<ul class="tk-cans">${rows.join("")}</ul>`;
}

export function orderPage(ctx: PageCtx, d: { order: OrderView; event: TicketsEvent | undefined; flash?: string | undefined }): Html {
  const o = d.order;
  const s = o.showing;
  const show = `<div class="tk-oshow"><span class="tk-oshow__poster">${posterOf(ctx, d.event ?? { id: o.event.id, kind: o.event.kind, title: o.event.title, genre: "" })}</span><div class="tk-oshow__body"><p class="tk-oshow__top">${orderBadge(o)}<span>Placed ${esc(date(o.placedAt.slice(0, 10)))}</span></p><h2 class="tk-oshow__title"><a href="${esc(eventHref(ctx, o.event.id))}">${esc(o.event.title)}</a></h2>
<p class="tk-oshow__line">${icon("calendar", "icon icon--sm")}<span>${esc(date(s.date, "full"))} · <strong>${esc(s.time)}</strong> · doors ${esc(s.doorsTime)}</span></p><p class="tk-oshow__line">${icon("pin", "icon icon--sm")}<span><a href="${esc(venueHref(ctx, s.venue.id))}">${esc(s.venue.name)}</a>, ${esc(s.venue.city)} · ${esc(s.screen)} · ${esc(FORMAT_LABEL[s.format] ?? s.format)}</span></p><p class="tk-oshow__line">${icon("ticket", "icon icon--sm")}<span>${esc(o.seats.length ? `Seats ${o.seats.join(", ")}` : plural(o.tickets.length, "standing place"))} · ${esc(o.fare === "flex" ? "Flexible" : "Standard")} fare</span></p></div></div>`;
  const paid = priceBreakdown({ lines: orderLines(o, null), total: { label: "Order total", amount: o.total } });
  const charges = o.payments.length ? `<ul class="tk-charges">${o.payments.map((p) => `<li><span>${esc(p.kind === "purchase" ? "Paid when bought" : "Paid for an exchange")}</span><strong>${esc(money(p.amount, { cents: true }))}</strong></li>`).join("")}${o.refund ? `<li class="tk-charges__refund"><span>Refunded ${esc(date(o.refund.on))}</span><strong>−${esc(money(o.refund.amount, { cents: true }))}</strong></li>` : ""}</ul>` : "";
  const exchanges = o.exchanges.length ? panel({ title: "Exchanges", body: `<ul class="tk-xlist">${o.exchanges.map((x) => `<li><span>${esc(date(x.on))}: moved to new tickets</span><span>${x.free ? "Free Reel Club exchange" : `Fee ${esc(money(x.fee, { cents: true }))}`}${x.difference > 0 ? ` · difference ${esc(money(x.difference, { cents: true }))}` : ""}</span></li>`).join("")}</ul>` }) : "";
  const main = `${d.flash ? `<p class="notice notice--ok" role="status">${icon("check")}<span class="notice__body">${esc(d.flash)}</span></p>` : ""}${changeNotice(o)}${show}
${panel({ title: "What you can do", body: whatNow(ctx, o) })}
<section class="tk-panel-block"><div class="tk-panel-block__head"><h2 class="tk-section-title">E-tickets</h2><p class="tk-muted">${o.status === "confirmed" && o.upcoming ? "Show them at the door. We sent them to your email too." : "These tickets no longer admit anyone."}</p></div>${ticketsOf(o)}</section>
${panel({ title: "Payment", body: `${paid}${charges}` })}${exchanges}`;
  return accountFrame(ctx, { title: `Order ${o.id}`, intro: `${o.event.title} · ${date(s.date, "full")}`, current: "/account/orders", main });
}

export function exchangePage(ctx: PageCtx, d: { order: OrderView; times: ShowtimeView[]; city: string | undefined; day: string | undefined; films: EventSummary[]; events: Map<string, TicketsEvent>; membership: MembershipView }): Html {
  const o = d.order;
  const m = d.membership;
  const fee = m.member && m.freeExchangesLeft > 0 ? `free: you have ${plural(m.freeExchangesLeft, "free Reel Club exchange")} left this month` : `$2.50 a ticket, ${money(2.5 * o.tickets.length, { cents: true })} for this order`;
  const how = `<ul class="tk-how"><li>${icon("ticket", "icon icon--sm")}<span>You keep <strong>${esc(plural(o.tickets.length, "ticket"))}</strong>, your ${esc(o.fare)} fare and your extras. You choose the seats and ticket types again.</span></li><li>${icon("tag", "icon icon--sm")}<span>The exchange fee is <strong>${esc(fee)}</strong>.</span></li><li>${icon("receipt", "icon icon--sm")}<span>If the new tickets cost more you pay the difference. If they cost less, the difference is not refunded.</span></li><li>${icon("clock", "icon icon--sm")}<span>You see every sum before you confirm. Until then nothing changes.</span></li></ul>`;
  const same = d.times.length
    ? showtimePicker(ctx, { times: d.times, city: d.city, day: d.day, exchange: o.id, link: (q) => href(ctx.prefix, `/orders/${encodeURIComponent(o.id)}/exchange${query({ city: q.city, date: q.date })}`) })
    : `<p class="tk-muted">No other showtimes of ${esc(o.event.title)} are on sale.</p>`;
  const others = o.event.kind === "film" && d.films.length
    ? `<section class="tk-panel-block"><div class="tk-panel-block__head"><h2 class="tk-section-title">Or another film</h2><p class="tk-muted">Film tickets can move to any other film showing.</p></div><ul class="tk-grid tk-grid--6">${d.films
        .map((f) => `<li class="tk-card"><a class="tk-card__link" href="${esc(eventHref(ctx, f.id, { exchange: o.id }))}#showtimes">${posterOf(ctx, d.events.get(f.id) ?? f)}<span class="tk-card__body"><span class="tk-card__title">${esc(f.title)}</span></span></a></li>`)
        .join("")}</ul></section>`
    : "";
  const main = `${panel({ title: "How an exchange works", body: how })}<section class="tk-panel-block"><div class="tk-panel-block__head"><h2 class="tk-section-title">Another time for ${esc(o.event.title)}</h2><p class="tk-muted">Choose a showtime, then your seats.</p></div>${same}</section>${others}`;
  return accountFrame(ctx, { title: "Exchange your tickets", intro: `Order ${o.id} · ${o.event.title}, ${date(o.showing.date, "full")} at ${o.showing.time}`, current: "/account/orders", main });
}

export function refundPage(ctx: PageCtx, d: { order: OrderView; error?: string | undefined }): Html {
  const o = d.order;
  const amount = o.terms.refundAmount ?? 0;
  const keptTotal = Math.round((o.paid - amount) * 100) / 100;
  // What is kept back, line by line, from the order's own figures; whatever else was paid went on exchanges.
  const fees = o.exchanges.reduce((sum, x) => sum + x.fee, 0);
  const lines = [
    { what: "Booking fee", amount: o.bookingFee },
    { what: "Flexible supplement", amount: o.flexTotal },
    ...o.extras.filter((e) => e.code === "protection").map((e) => ({ what: e.name, amount: e.total })),
    { what: "Exchange fees", amount: fees },
  ].filter((l) => l.amount > 0);
  const listed = Math.round(lines.reduce((sum, l) => sum + l.amount, 0) * 100) / 100;
  const keptLines = listed === keptTotal ? lines : [...lines, { what: "Exchange differences", amount: Math.round((keptTotal - listed) * 100) / 100 }].filter((l) => l.amount > 0);
  const why = o.showing.status === "cancelled" ? "We cancelled this showing, so the whole order is refunded." : o.showing.change?.kind === "rescheduled" ? "We moved this showing, so the whole order can be refunded before the new date." : "These are flexible tickets, refundable until a day before the start.";
  const kept = keptTotal > 0
    ? `<div class="tk-kept"><p class="tk-kept__title">Not refunded</p><ul>${keptLines.map((l) => `<li><span>${esc(l.what)}</span><span>${esc(money(l.amount, { cents: true }))}</span></li>`).join("")}<li class="tk-kept__all"><span>Kept in all</span><span>${esc(money(keptTotal, { cents: true }))}</span></li></ul></div>`
    : `<p>Nothing is kept back: everything you paid comes back.</p>`;
  const main = `${d.error ? notice({ tone: "error", title: "That refund could not be made", body: `<p>${esc(d.error)}</p>` }) : ""}${panel({
    title: `Refund ${money(amount, { cents: true })}`,
    body: `<p class="tk-refund-why">${esc(why)}</p><dl class="definitions"><div><dt>You paid</dt><dd>${esc(money(o.paid, { cents: true }))}</dd></div><div><dt>Refunded to your card</dt><dd><strong>${esc(money(amount, { cents: true }))}</strong></dd></div></dl>${kept}<p class="tk-muted">The money goes back to the card the order was paid with. The tickets stop admitting anyone straight away.</p>
<form method="post" action="${esc(orderHref(ctx, o.id, "/refund"))}" class="tk-flow-actions">${button({ label: `Refund ${money(amount, { cents: true })}`, size: "lg" })}<a class="link" href="${esc(orderHref(ctx, o.id))}">Keep my tickets</a></form>`,
  })}`;
  return accountFrame(ctx, { title: "Refund your order", intro: `Order ${o.id} · ${o.event.title}`, current: "/account/orders", main });
}
