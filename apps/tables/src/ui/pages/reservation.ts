import { tablesRules, type tablesRules as rules, type TablesTypes as T } from "@benchme/scenarios";
import { attrs, badge, button, definitions, esc, flowLayout, href, icon, notice, panel, picture, type Html, type PageCtx } from "@benchme/site-ui";
import type { Photo } from "../photos.js";
import { pic, restaurantHref } from "../parts.js";
import { OCCASION, STATUS, day, instant, partyLine, usdCents } from "../words.js";
import { flowSteps, tableRail, tableRows, type Table } from "./flow.js";

/** One reservation: what it is, what was paid, what cancelling now would do, and the ways to change or cancel it. */

export const tableOfReservation = (r: rules.ReservationView): Table => ({ restaurantId: r.restaurantId, restaurantName: r.restaurantName, date: r.date, time: r.time, until: r.until, partySize: r.partySize, children: r.children, area: r.area, tables: r.tables, menuId: r.menuId, pairing: r.pairing });
const resHref = (ctx: PageCtx, r: Pick<rules.ReservationView, "id">, rest = "") => href(ctx.prefix, `/reservations/${encodeURIComponent(r.id)}${rest}`);
export const standing = (r: rules.ReservationView): boolean => r.status === "confirmed" && r.cancellation !== null;

/** What a reservation paid, as the lines of a booking: its menu line by line, or its deposit; one line where those no longer add up to what is held. */
export function reservationMoney(r: rules.ReservationView, row: T.Restaurant): { deposit: rules.Deposit | null; prepaid: rules.Prepaid | null; dueNow: number } {
  const menu = row.setMenus.find((m) => m.id === r.menuId);
  const prepaid = menu && r.prepaid > 0 ? tablesRules.prepaidFor(row, menu, r.partySize, r.pairing) : null;
  const deposit = !menu && r.deposit > 0 && r.depositReason ? { perPerson: Math.round((r.deposit / r.partySize) * 100) / 100, total: r.deposit, reason: r.depositReason } : null;
  const total = prepaid?.total ?? deposit?.total ?? 0;
  return Math.abs(total - r.paid) < 0.005 ? { deposit, prepaid, dueNow: r.paid } : { deposit: null, prepaid: null, dueNow: r.paid };
}

/** What the money did, in lines: paid, given back, kept. */
function moneyRows(r: rules.ReservationView): { label: string; value: string }[] {
  const what = r.prepaid > 0 ? "Menu paid in advance" : r.deposit > 0 ? "Deposit" : "Paid in advance";
  return [
    { label: what, value: r.prepaid > 0 ? usdCents(r.prepaid) : r.deposit > 0 ? `${usdCents(r.deposit)}${r.depositReason ? "" : ""}` : "Nothing" },
    { label: "Held by the restaurant now", value: usdCents(r.paid) },
    ...(r.refunded > 0 ? [{ label: "Given back to your card", value: usdCents(r.refunded) }] : []),
    ...(r.kept > 0 ? [{ label: "Kept on cancelling", value: usdCents(r.kept) }] : []),
  ];
}

/** What cancelling now would do, said plainly. */
export function cancelNow(r: rules.ReservationView): string {
  const c = r.cancellation;
  if (!c) return "";
  if (r.paid <= 0) return `Nothing has been paid, so cancelling costs nothing. Cancelling is free until ${instant(c.freeUntil)}.`;
  return c.insideWindow ? `Free cancellation ended on ${instant(c.freeUntil)}. If you cancel now, the restaurant keeps the ${usdCents(c.kept)} paid.` : `Cancel before ${instant(c.freeUntil)} and the ${usdCents(c.refund)} paid comes back to your card in full. After that it is kept.`;
}

function head(ctx: PageCtx, r: rules.ReservationView, photo: Photo): Html {
  const s = STATUS[r.status];
  return `<div class="tt-res__head"><a class="tt-res__media" href="${esc(restaurantHref(ctx, r.restaurantId))}">${picture(pic(ctx, photo))}</a><div><p class="tt-res__status">${badge(s.label, s.tone)}<span class="tt-res__code">Reservation ${esc(r.id)}</span></p>
<h2 class="tt-res__name"><a href="${esc(restaurantHref(ctx, r.restaurantId))}">${esc(r.restaurantName)}</a></h2><p class="tt-res__when">${icon("calendar", "icon icon--sm")}<span>${esc(day(r.date))} at ${esc(r.time)} · ${esc(partyLine(r.partySize, r.children))}</span></p></div></div>`;
}

export function reservationPage(ctx: PageCtx, d: { r: rules.ReservationView; row: T.Restaurant; photo: Photo; flash?: Html; error?: string | undefined }): Html {
  const r = d.r;
  const actions = standing(r)
    ? `<div class="tt-manage">${button({ label: "Change the table", href: resHref(ctx, r, "/change"), icon: "refresh" })}${button({ label: "Cancel the reservation", href: resHref(ctx, r, "/cancel"), variant: "secondary" })}</div>`
    : "";
  const cancel = r.cancellation ? panel({ title: "If you cancel now", body: `<p class="tt-cancel-now${r.cancellation.insideWindow && r.paid > 0 ? " is-kept" : ""}">${icon(r.cancellation.insideWindow && r.paid > 0 ? "alert" : "check")}<span>${esc(cancelNow(r))}</span></p>` }) : "";
  const occasion = standing(r)
    ? panel({
        title: "For the restaurant",
        intro: "Change these at any time: they do not move the table.",
        body: `<form class="tt-details-form" method="post" action="${esc(resHref(ctx, r, "/details"))}"><label class="field"><span class="field__label">The occasion</span><select class="field__input field__select" name="occasion"><option value="">Nothing in particular</option>${Object.entries(OCCASION).map(([value, label]) => `<option${attrs({ value, selected: r.occasion === value })}>${esc(label)}</option>`).join("")}</select></label>
<label class="field"><span class="field__label">A note for the restaurant</span><textarea class="field__input tt-textarea" name="note" maxlength="300" rows="3">${esc(r.note)}</textarea></label>${button({ label: "Save", variant: "secondary", size: "sm" })}</form>`,
      })
    : panel({ title: "For the restaurant", body: definitions([{ label: "Occasion", value: r.occasion ? OCCASION[r.occasion] : "None given" }, { label: "Note", value: r.note || "None" }]) });
  return `${d.flash ?? ""}${d.error ? notice({ tone: "error", title: "That did not go through", body: `<p>${esc(d.error)}</p>` }) : ""}${head(ctx, r, d.photo)}${actions}
<div class="tt-res__grid"><div>${panel({ title: "The table", body: definitions([...tableRows(d.row, tableOfReservation(r)), { label: "In the name of", value: r.guestName }, { label: "Booked", value: day(r.bookedAt.slice(0, 10)) }, ...(r.cancelledAt ? [{ label: "Cancelled", value: day(r.cancelledAt.slice(0, 10)) }] : [])]) })}${occasion}</div>
<div>${panel({ title: "Payment", body: definitions(moneyRows(r)) })}${cancel}${panel({ title: "The house rules", body: `<p class="tt-muted">${esc(d.row.houseRules.find((h) => h.topic === "cancellation")?.text ?? "")}</p><p class="tt-muted">${esc(d.row.houseRules.find((h) => h.topic === "changes")?.text ?? "")}</p><p><a class="link" href="${esc(restaurantHref(ctx, r.restaurantId, undefined, "#good-to-know"))}">All of ${esc(r.restaurantName)}'s house rules</a></p>` })}</div></div>`;
}

/** The last step of the booking flow: it is booked. */
export function confirmationPage(ctx: PageCtx, d: { r: rules.ReservationView; row: T.Restaurant; photo: Photo; paidWith: string | null }): Html {
  const r = d.r;
  const paid = r.paid > 0;
  const main = `<section class="tt-confirmed"><p class="tt-confirmed__mark">${icon("check")}</p><div><p class="eyebrow">Reservation confirmed</p><h2 class="tt-confirmed__title">You have a table at ${esc(r.restaurantName)}.</h2>
<p>Your reservation number is <strong class="tt-code">${esc(r.id)}</strong>.${paid ? ` We have charged ${esc(usdCents(r.paid))}${d.paidWith ? ` to ${esc(d.paidWith)}` : ""}.` : " Nothing was charged: you pay the restaurant on the night."}</p></div></section>
${panel({ title: "What happens next", body: `<ol class="tt-next"><li><strong>Arrive at ${esc(r.time)} on ${esc(day(r.date))}.</strong> The table is booked in the name of ${esc(r.guestName)}.</li><li><strong>Plans changed?</strong> ${esc(cancelNow(r))}</li><li><strong>Need something else?</strong> Change the time, the party or the seating from your reservation, subject to what is free.</li></ol>` })}
<div class="tt-flow-actions">${button({ label: "View the reservation", href: resHref(ctx, r) })}${button({ label: "Find another table", href: href(ctx.prefix, "/restaurants"), variant: "secondary" })}</div>`;
  return flowLayout({ stepper: flowSteps(paid, paid ? 2 : 1), title: "It's booked", intro: `${r.restaurantName} · ${day(r.date)} at ${r.time}`, main, rail: tableRail(ctx, d.row, d.photo, tableOfReservation(r), reservationMoney(r, d.row), { title: "Your reservation", dueLabel: "Paid", footer: `<p>${icon("info", "icon icon--sm")} ${esc(cancelNow(r))}</p>` }) });
}

export function cancelPage(ctx: PageCtx, d: { r: rules.ReservationView; row: T.Restaurant; photo: Photo; error?: string | undefined }): Html {
  const r = d.r;
  const c = r.cancellation;
  const outcome = c
    ? definitions([{ label: "Paid", value: usdCents(r.paid) }, { label: "Comes back to your card", value: usdCents(c.refund) }, { label: "Kept by the restaurant", value: usdCents(c.kept) }, { label: "Free cancellation until", value: instant(c.freeUntil) }])
    : "";
  const tone = c && c.kept > 0 ? "warn" : "info";
  return `${d.error ? notice({ tone: "error", title: "That did not go through", body: `<p>${esc(d.error)}</p>` }) : ""}${head(ctx, r, d.photo)}
${notice({ tone, title: c && c.kept > 0 ? `Cancelling now keeps ${usdCents(c.kept)}` : "Cancelling now costs nothing", body: `<p>${esc(cancelNow(r))}</p>` })}
${panel({ title: "What cancelling does", body: `${outcome}<p class="tt-muted">A cancelled reservation cannot be restored. If you only need another time or a different party, change the table instead.</p>` })}
<form class="tt-flow-actions" method="post" action="${esc(resHref(ctx, r, "/cancel"))}">${button({ label: "Cancel the reservation" })}<a class="link" href="${esc(resHref(ctx, r, "/change"))}">Change it instead</a><a class="link" href="${esc(resHref(ctx, r))}">Keep it</a></form>`;
}
