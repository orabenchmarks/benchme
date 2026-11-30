import type { tablesRules as rules, TablesTypes as T } from "@benchme/scenarios";
import { accountLayout, badge, button, emptyState, esc, href, icon, notice, pager, picture, plural, tabs, type Html, type PageCtx, type PageSlice } from "@benchme/site-ui";
import type { Photo } from "../photos.js";
import { pic, restaurantHref } from "../parts.js";
import { OCCASION, STATUS, day, partyLine, shortDay, usdCents } from "../words.js";

const NAV = [
  { label: "Your reservations", href: "/reservations", icon: "calendar" },
  { label: "Waitlists and requests", href: "/reservations/waitlist", icon: "clock" },
  { label: "Profile", href: "/account", icon: "user" },
  { label: "Payment methods", href: "/account/payment-methods", icon: "card" },
] as const;

/** An account page's frame: the account's sections down the side, the page beside them. */
export function accountFrame(ctx: PageCtx, o: { title: string; intro?: string; current: string; main: Html }): Html {
  return accountLayout({ title: o.title, ...(o.intro ? { intro: o.intro } : {}), nav: NAV.map((n) => ({ ...n, href: href(ctx.prefix, n.href) })), current: href(ctx.prefix, o.current), main: o.main });
}

export type ReservationsTab = "upcoming" | "past";

function reservationRow(ctx: PageCtx, r: rules.ReservationView, photo: Photo): Html {
  const s = STATUS[r.status];
  const money = r.paid > 0 ? `${usdCents(r.paid)} paid` : r.refunded > 0 ? `${usdCents(r.refunded)} refunded` : r.kept > 0 ? `${usdCents(r.kept)} kept` : "Nothing paid";
  return `<li class="tt-resrow"><a class="tt-resrow__media" href="${esc(href(ctx.prefix, `/reservations/${encodeURIComponent(r.id)}`))}" tabindex="-1" aria-hidden="true">${picture(pic(ctx, photo))}</a>
<div class="tt-resrow__body"><p class="tt-resrow__top">${badge(s.label, s.tone)}<span class="tt-resrow__code">${esc(r.id)}</span></p><h2 class="tt-resrow__name"><a href="${esc(href(ctx.prefix, `/reservations/${encodeURIComponent(r.id)}`))}">${esc(r.restaurantName)}</a></h2>
<p class="tt-resrow__when">${icon("calendar", "icon icon--sm")}<span>${esc(day(r.date))} at ${esc(r.time)} · ${esc(partyLine(r.partySize, r.children))}${r.occasion ? ` · ${esc(OCCASION[r.occasion])}` : ""}</span></p></div>
<div class="tt-resrow__side"><span class="tt-resrow__money">${esc(money)}</span><a class="btn btn--secondary btn--sm" href="${esc(href(ctx.prefix, `/reservations/${encodeURIComponent(r.id)}`))}">${r.status === "confirmed" && r.cancellation ? "Manage" : "View"}</a></div></li>`;
}

export function reservationsPage(ctx: PageCtx, d: { tab: ReservationsTab; counts: Record<ReservationsTab, number>; slice: PageSlice<rules.ReservationView>; photoOf: (r: rules.ReservationView) => Photo; flash?: Html }): Html {
  const nav = tabs(
    [
      { label: "Upcoming", href: href(ctx.prefix, "/reservations"), current: d.tab === "upcoming", count: d.counts.upcoming },
      { label: "Past", href: href(ctx.prefix, "/reservations?show=past"), current: d.tab === "past", count: d.counts.past },
    ],
    "Which reservations",
  );
  const list = d.slice.total === 0
    ? emptyState({ icon: "calendar", title: d.tab === "upcoming" ? "No tables booked yet" : "Nothing in the past yet", text: d.tab === "upcoming" ? "When you book a table it shows here, with everything you can change." : "Reservations you have had, and ones you cancelled, show here.", action: button({ label: "Find a table", href: href(ctx.prefix, "/restaurants") }) })
    : `<ul class="tt-reslist">${d.slice.items.map((r) => reservationRow(ctx, r, d.photoOf(r))).join("")}</ul>${pager({ page: d.slice.page, pages: d.slice.pages, hrefFor: (n) => href(ctx.prefix, `/reservations?${d.tab === "past" ? "show=past&" : ""}page=${n}`), label: "Pages of reservations" })}`;
  return `${d.flash ?? ""}${nav}<p class="tt-muted tt-list-count">${esc(d.slice.total ? (d.slice.pages > 1 ? `${d.slice.from}–${d.slice.to} of ${plural(d.slice.total, "reservation")}` : plural(d.slice.total, "reservation")) : "")}</p>${list}`;
}

/** Places in line, with the way out of each, and the private dining requests sent. */
export function waitlistPage(ctx: PageCtx, d: { entries: PageSlice<rules.WaitlistView>; requests: readonly T.PrivateDiningRequest[]; names: ReadonlyMap<string, string>; flash?: Html }): Html {
  const entries = d.entries.total === 0
    ? `<p class="tt-muted">You are not in line anywhere. When a time you want is full, you can join its waitlist from the restaurant's page.</p>`
    : `<ul class="tt-waitlist">${d.entries.items
        .map((e) => {
          const waiting = e.status === "waiting";
          return `<li class="tt-waitrow"><div class="tt-waitrow__pos${waiting ? "" : " is-out"}" aria-hidden="true">${waiting ? `<span>${e.position ?? "–"}</span><small>in line</small>` : "<span>–</span><small>left</small>"}</div><div class="tt-waitrow__body"><h3><a href="${esc(restaurantHref(ctx, e.restaurantId))}">${esc(e.restaurantName)}</a></h3>
<p>${esc(shortDay(e.date))} at ${esc(e.time)} · ${esc(plural(e.partySize, "guest"))} · ${waiting ? `<strong>${e.position === 1 ? "Next in line" : `Number ${e.position} in line`}</strong>` : "You left this line"}</p><p class="tt-muted">${esc(e.id)} · joined ${esc(day(e.joinedAt.slice(0, 10)))}</p></div>
${waiting ? `<form method="post" action="${esc(href(ctx.prefix, `/waitlist/${encodeURIComponent(e.id)}/leave`))}">${button({ label: "Leave the waitlist", variant: "secondary", size: "sm" })}</form>` : ""}</li>`;
        })
        .join("")}</ul>${pager({ page: d.entries.page, pages: d.entries.pages, hrefFor: (n) => href(ctx.prefix, `/reservations/waitlist?page=${n}`), label: "Pages of places in line" })}`;
  const requests = d.requests.length === 0
    ? `<p class="tt-muted">No private dining requests. For a party over a restaurant's online limit, send one from its booking box.</p>`
    : `<ul class="tt-requests">${d.requests
        .map((p) => `<li class="tt-request"><p class="tt-request__top">${badge("Requested", "highlight")}<span class="tt-resrow__code">${esc(p.id)}</span></p><h3><a href="${esc(restaurantHref(ctx, p.restaurantId))}">${esc(d.names.get(p.restaurantId) ?? p.restaurantId)}</a></h3><p>${esc(day(p.date))} at ${esc(p.time)} · ${esc(plural(p.partySize, "guest"))}${p.occasion ? ` · ${esc(OCCASION[p.occasion])}` : ""}</p>${p.note ? `<p class="tt-muted">“${esc(p.note)}”</p>` : ""}<p class="tt-muted">A request, not a booking: the restaurant answers it itself.</p></li>`)
        .join("")}</ul>`;
  return `${d.flash ?? ""}<section class="tt-acc-section" aria-labelledby="wl-title"><h2 id="wl-title" class="tt-acc-section__title">Waitlists</h2>${entries}</section>
<section class="tt-acc-section" id="requests" aria-labelledby="pd-title"><h2 id="pd-title" class="tt-acc-section__title">Private dining requests</h2>${requests}</section>`;
}

export const okNotice = (title: string, body: string): Html => notice({ tone: "ok", title, body: `<p>${esc(body)}</p>` });
