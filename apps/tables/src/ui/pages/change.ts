import { tablesRules as rules, type TablesTypes as T } from "@benchme/scenarios";
import type { PaymentMethod } from "@benchme/site-kit";
import { attrs, button, esc, href, icon, notice, panel, priceBreakdown, secureLine, type Html, type PageCtx } from "@benchme/site-ui";
import type { HoldView } from "../../db/tables-repo.js";
import { ASK_TIMES, partyOptions } from "../parts.js";
import { AREA, clock, day, instant, partyLine, tablesLine, usdCents } from "../words.js";
import { holdClock, paymentChoices } from "./flow.js";
import { cancelNow } from "./reservation.js";

/** Changing a reservation: what to move it to, then the new table beside the old one and what happens to the money. */

export interface ChangeAsk {
  date: string;
  time: string;
  partySize: number;
  children: number;
  area: T.AreaKind;
}

const resHref = (ctx: PageCtx, id: string, rest = "") => href(ctx.prefix, `/reservations/${encodeURIComponent(id)}${rest}`);

/** The seating times of a date at a restaurant, or every half hour when it does not open that day (the rules then say so). */
const timesOn = (row: T.Restaurant, date: string): string[] => {
  const times = rules.isDate(date) ? rules.seatingsOn(row, date).map((s) => s.time) : [];
  return times.length ? times : ASK_TIMES;
};

export function changePage(ctx: PageCtx, d: { r: rules.ReservationView; row: T.Restaurant; ask: ChangeAsk; error?: string | undefined }): Html {
  const { r, row, ask } = d;
  const times = timesOn(row, ask.date);
  const closed = rules.isDate(ask.date) ? rules.closedOn(row, ask.date) : null;
  const children = Array.from({ length: Math.max(1, Math.min(8, ask.partySize)) }, (_, i) => `<option${attrs({ value: String(i), selected: i === ask.children })}>${i === 0 ? "No children" : `${i} under 12`}</option>`).join("");
  const menu = row.setMenus.find((m) => m.id === r.menuId);
  const form = `<form class="tt-change" method="get" action="${esc(resHref(ctx, r.id, "/change"))}" data-ui="live-filter">
<div class="tt-change__fields"><label class="field"><span class="field__label">Date</span><input class="field__input" type="date" name="date"${attrs({ value: ask.date, min: ctx.today, max: rules.lastBookableDate(), required: true })}></label>
<div data-live-region="change-times" class="tt-change__time"><label class="field"><span class="field__label">Time</span><select class="field__input field__select" name="time">${times.map((t) => `<option${attrs({ value: t, selected: t === ask.time })}>${t}</option>`).join("")}</select></label>${closed ? `<p class="field__error">${esc(row.name)} is ${esc(closed.reason)}.</p>` : ""}</div>
<label class="field"><span class="field__label">Party</span><select class="field__input field__select" name="partySize">${partyOptions(Math.max(row.policy.maxOnlineParty, ask.partySize), ask.partySize)}</select></label>
<label class="field"><span class="field__label">Children</span><select class="field__input field__select" name="children">${children}</select></label>
<label class="field"><span class="field__label">Seating</span><select class="field__input field__select" name="area">${row.areas.map((a) => `<option${attrs({ value: a.kind, selected: a.kind === ask.area })}>${esc(a.name)}</option>`).join("")}</select></label></div>
${menu ? `<p class="tt-muted">${icon("utensils", "icon icon--sm")} The ${esc(menu.name)} is seated at ${esc(menu.seatings.join(" and "))} on its days, at the ${esc(AREA[menu.area].label.toLowerCase())}.</p>` : ""}
<div class="tt-flow-actions">${button({ label: "See the new table and its price", attrs: { formmethod: "post", formaction: resHref(ctx, r.id, "/change/hold") } })}<button class="btn btn--link tt-nojs" type="submit">Show the times for this date</button><a class="link" href="${esc(resHref(ctx, r.id))}">Keep the reservation as it is</a></div></form>`;
  return `${d.error ? notice({ tone: "error", title: "No table for that", body: `<p>${esc(d.error)}</p><p>Your reservation has not changed. Try another time, date or part of the room.</p>` }) : ""}
${panel({ title: "Now", body: `<p class="tt-line">${icon("calendar")}<span><strong>${esc(day(r.date))} at ${esc(r.time)}</strong> · ${esc(partyLine(r.partySize, r.children))} · ${esc(row.areas.find((a) => a.kind === r.area)?.name ?? AREA[r.area].label)}${r.paid > 0 ? ` · ${esc(usdCents(r.paid))} paid` : ""}</span></p>` })}
${panel({ title: "Move it to", intro: "We hold the new table while you decide, and show what the change does to the money before anything is changed.", body: form })}
${panel({ title: "The restaurant's terms", body: `<p class="tt-muted">${esc(row.houseRules.find((h) => h.topic === "changes")?.text ?? "")}</p>` })}`;
}

/** The new table beside the old, and the money: what the change takes, gives back or keeps. Then confirm (paying, if it asks more). */
export function changeReviewPage(ctx: PageCtx, d: { r: rules.ReservationView; row: T.Restaurant; hold: HoldView; methods: readonly PaymentMethod[]; chosen?: string | undefined; error?: string | undefined }): Html {
  const { r, row, hold: h } = d;
  const c = h.change ?? { due: h.dueNow, paid: r.paid, toPay: h.dueNow, toRefund: 0, kept: 0 };
  const areaName = (k: T.AreaKind) => row.areas.find((a) => a.kind === k)?.name ?? AREA[k].label;
  const side = (label: string, x: { date: string; time: string; until: string; partySize: number; children: number; area: T.AreaKind; tables: readonly number[] }, money: number) =>
    `<div><p class="eyebrow">${esc(label)}</p><p class="tt-compare__what">${esc(day(x.date))} at ${esc(x.time)}</p><p>${esc(partyLine(x.partySize, x.children))} · ${esc(areaName(x.area))}, ${esc(tablesLine(x.tables))}, until ${esc(clock(x.until))}</p><p class="tt-compare__money">${money > 0 ? `${esc(usdCents(money))} held` : "Nothing held"}</p></div>`;
  const lines = [
    { label: "The changed table carries", amount: c.due },
    { label: "Already paid", amount: -c.paid, kind: "discount" as const },
  ];
  const settle = c.toPay > 0 ? `You pay ${usdCents(c.toPay)} now, to the card you choose below.` : c.toRefund > 0 ? `${usdCents(c.toRefund)} comes back to your card.` : c.kept > 0 ? `This is inside the restaurant's free-cancellation time: the ${usdCents(c.kept)} the new table no longer needs is kept, not given back.` : "Nothing is paid and nothing comes back.";
  const money = priceBreakdown({ lines, total: { label: "Difference", amount: c.due - c.paid } });
  const pay = c.toPay > 0 ? panel({ title: "Pay the difference with", body: paymentChoices(d.methods, d.chosen, ctx.today) }) : "";
  const freeUntil = rules.hoursBefore(h.date, h.time, h.cancellation.freeUntilHours);
  return `${d.error ? notice({ tone: "error", title: "The change did not go through", body: `<p>${esc(d.error)}</p><p>Your reservation is as it was. The new table is still held for you.</p>` }) : ""}${holdClock(h.expiresAt)}
${panel({ title: "The change", body: `<div class="tt-compare">${side("Now", r, r.paid)}<span class="tt-compare__arrow" aria-hidden="true">${icon("arrow-right")}</span>${side("After the change", h, c.due)}</div>` })}
${panel({ title: "What happens to the money", body: `${money}<p class="tt-settle">${esc(settle)}</p><p class="tt-muted">After the change, cancelling is free until ${esc(instant(freeUntil))}.</p>` })}
<form class="tt-flow-form" method="post" action="${esc(resHref(ctx, r.id, "/change"))}" novalidate><input type="hidden" name="hold" value="${esc(h.holdId)}">${pay}
<div class="tt-flow-actions">${button({ label: c.toPay > 0 ? `Pay ${usdCents(c.toPay)} and change` : "Confirm the change", size: "lg" })}<a class="link" href="${esc(resHref(ctx, r.id, "/change"))}">Choose something else</a><a class="link" href="${esc(resHref(ctx, r.id))}">Keep it as it is</a></div>${c.toPay > 0 ? secureLine("Card details travel encrypted, and we never show a saved card's number.") : ""}</form>
<p class="tt-muted">Today: ${esc(cancelNow(r))}</p>`;
}
