import type { PaymentMethod } from "@benchme/site-kit";
import { badge, button, date, dateRange, definitions, emptyState, esc, href, icon, money, notice, pager, panel, picture as img, plural, priceBreakdown, tabs, type Html, type PageCtx, type PageSlice, type Tone } from "@benchme/site-ui";
import type { BookingFilter } from "../../api/inputs.js";
import { roomPhoto } from "../../photos.js";
import { bookableDates, type StayBrief } from "../../service/stays.js";
import type { BookingView, ChangeQuoteView, StayView } from "../../service/views.js";
import { picture, priceLines, stayHref } from "../parts.js";
import { paymentChoices } from "./checkout.js";

const STATUS: Readonly<Record<BookingView["status"], { label: string; tone: Tone }>> = { confirmed: { label: "Confirmed", tone: "ok" }, completed: { label: "Stayed", tone: "neutral" }, cancelled: { label: "Cancelled", tone: "error" } };
const words = (terms: string): string => terms.replace(/\d{4}-\d{2}-\d{2}/g, (iso) => date(iso));
const bookingHref = (ctx: PageCtx, id: string, rest = ""): string => href(ctx.prefix, `/bookings/${encodeURIComponent(id)}${rest}`);
/** The picture a booking is shown with: its room's. */
const shot = (ctx: PageCtx, b: BookingView, stay: StayBrief | StayView | undefined) => {
  const rooms = stay ? ("rooms" in stay ? stay.rooms : []) : [];
  const at = Math.max(0, rooms.findIndex((r) => ("roomId" in r ? r.roomId : r.id) === b.roomId));
  return picture(ctx, roomPhoto(stay ?? { id: b.stayId, name: b.stayName, kind: "hotel", city: b.city, amenities: [], extras: [] }, at, b.roomName));
};

export interface BookingsData {
  filter: BookingFilter;
  counts: Record<"upcoming" | "past" | "cancelled", number>;
  slice: PageSlice<BookingView>;
  stays: Map<string, StayBrief>;
}

function bookingCard(ctx: PageCtx, b: BookingView, stay: StayBrief | undefined): Html {
  const status = STATUS[b.status];
  return `<article class="ls-trip" data-booking="${esc(b.id)}"><a class="ls-trip__media" href="${esc(bookingHref(ctx, b.id))}">${img(shot(ctx, b, stay))}</a>
<div class="ls-trip__body"><p class="ls-trip__top">${badge(status.label, status.tone)}<span class="ls-code">${esc(b.id)}</span></p><h2 class="ls-trip__name"><a href="${esc(bookingHref(ctx, b.id))}">${esc(b.stayName)}</a></h2>
<p class="ls-trip__where">${esc(b.neighbourhood)}, ${esc(b.city)} · ${esc(b.roomName)}</p><p class="ls-trip__when">${icon("calendar", "icon icon--sm")}<span>${esc(dateRange(b.checkIn, b.checkOut))} · ${plural(b.nights, "night")}</span></p></div>
<div class="ls-trip__side"><p class="ls-trip__total">${esc(money(b.total, { cents: true }))}</p>${button({ label: b.status === "confirmed" ? "Manage" : "View", href: bookingHref(ctx, b.id), variant: "secondary", size: "sm" })}</div></article>`;
}

export function bookingsPage(ctx: PageCtx, d: BookingsData): Html {
  const at = (f: BookingFilter) => href(ctx.prefix, `/bookings${f === "upcoming" ? "" : `?show=${f}`}`);
  const nav = tabs(
    [
      { label: "Upcoming", href: at("upcoming"), current: d.filter === "upcoming", count: d.counts.upcoming },
      { label: "Past", href: at("past"), current: d.filter === "past", count: d.counts.past },
      { label: "Cancelled", href: at("cancelled"), current: d.filter === "cancelled", count: d.counts.cancelled },
    ],
    "Your trips",
  );
  const empty: Record<string, { title: string; text: string }> = {
    upcoming: { title: "No trips ahead", text: "When you book a stay it appears here, with everything you need to change or cancel it." },
    past: { title: "No past stays yet", text: "Stays you have completed are kept here." },
    cancelled: { title: "Nothing cancelled", text: "Bookings you cancel are kept here, with what was refunded." },
  };
  const list = d.slice.total === 0
    ? emptyState({ icon: "suitcase", ...(empty[d.filter] ?? empty.upcoming!), action: button({ label: "Find a stay", href: href(ctx.prefix, "/search") }) })
    : `<div class="ls-trips">${d.slice.items.map((b) => bookingCard(ctx, b, d.stays.get(b.stayId))).join("")}</div>${pager({ page: d.slice.page, pages: d.slice.pages, hrefFor: (n) => `${at(d.filter)}${d.filter === "upcoming" ? "?" : "&"}page=${n}`, label: "Pages of trips" })}`;
  return `${nav}${list}`;
}

/** One booking: what it is, what was paid, its terms as they stand today, and what can be done with it. */
export function bookingPage(ctx: PageCtx, d: { booking: BookingView; stay: StayView | null; flash?: Html }): Html {
  const b = d.booking;
  const status = STATUS[b.status];
  const c = b.cancellation;
  const extras = b.extras.length ? b.price.extras.map((e) => e.label).join(", ") : "None";
  const actions = b.status !== "confirmed"
    ? ""
    : `<div class="ls-manage">${b.canChange ? button({ label: "Change dates or room", href: bookingHref(ctx, b.id, "/change"), variant: "secondary", icon: "calendar" }) : `<p class="ls-muted">${esc(c.rule.kind === "non-refundable" ? "A saver booking cannot be changed." : "Changes closed the day before check-in.")}</p>`}${
        c.canCancel ? button({ label: "Cancel booking", href: bookingHref(ctx, b.id, "/cancel"), variant: "ghost" }) : ""
      }</div>`;
  const today = b.status === "confirmed" && c.canCancel
    ? notice({ tone: c.tier === "full" ? "ok" : c.tier === "none" ? "warn" : "info", title: c.tier === "full" ? "Free to cancel today" : c.tier === "none" ? "Nothing would be refunded today" : `Cancelling today refunds ${money(c.refundNow, { cents: true })}`, body: `<p>${esc(words(c.terms))}</p>` })
    : b.status === "cancelled"
      ? notice({ tone: "info", title: `Cancelled on ${date((b.cancelledAt ?? "").slice(0, 10))}`, body: `<p>${b.refunded > 0 ? `${esc(money(b.refunded, { cents: true }))} was refunded to ${esc(b.paidWith)}.` : "Nothing was refunded under this booking's terms."}</p>` })
      : "";
  const head = `<header class="ls-booking__head"><div class="ls-booking__media">${img(shot(ctx, b, d.stay ?? undefined))}</div><div><p class="ls-trip__top">${badge(status.label, status.tone)}<span class="ls-code">${esc(b.id)}</span></p>
<h2 class="ls-booking__name"><a href="${esc(stayHref(ctx, b.stayId))}">${esc(b.stayName)}</a></h2><p class="ls-trip__where">${esc(b.neighbourhood)}, ${esc(b.city)}</p><p class="ls-trip__when">${icon("calendar", "icon icon--sm")}<span>${esc(dateRange(b.checkIn, b.checkOut))} · ${plural(b.nights, "night")}</span></p>${actions}</div></header>`;
  const details = panel({
    title: "The stay",
    body: definitions([
      { label: "Lead guest", value: b.guestName },
      { label: "Room", value: b.roomName },
      { label: "Rate", value: b.ratePlanName },
      { label: "Guests", value: [plural(b.adults, "adult"), b.children ? plural(b.children, "child", "children") : "", b.pets ? plural(b.pets, "pet") : ""].filter(Boolean).join(", ") },
      { label: "Check-in", value: `${date(b.checkIn, "full")}, from ${b.checkInFrom}` },
      { label: "Check-out", value: `${date(b.checkOut, "full")}, by ${b.checkOutUntil}` },
      { label: "Extras", value: extras },
      { label: "Cancellation", value: words(c.terms) },
    ]),
  });
  const paid = panel({
    title: "What you paid",
    body: `${priceBreakdown({ lines: priceLines(b.price, { adults: b.adults, planName: b.ratePlanName }), total: { label: "Total", amount: b.total } })}<p class="ls-muted">Paid with ${esc(b.paidWith)}.${b.changeFees > 0 ? ` Change fees paid: ${esc(money(b.changeFees, { cents: true }))}.` : ""}${b.refunded > 0 ? ` Refunded so far: ${esc(money(b.refunded, { cents: true }))}.` : ""}</p>`,
  });
  return `${d.flash ?? ""}${head}${today}<div class="ls-booking__grid">${details}${paid}</div>`;
}

/** Changing a booking, step 1: the new dates, the new room. */
export function changePage(ctx: PageCtx, d: { booking: BookingView; stay: StayView; error?: string | undefined; asked?: { checkIn?: string | undefined; checkOut?: string | undefined; roomId?: string | undefined } }): Html {
  const b = d.booking;
  const { min, max } = bookableDates(ctx.today);
  const rooms = d.stay.rooms.map((r) => `<option value="${esc(r.roomId)}"${(d.asked?.roomId ?? b.roomId) === r.roomId ? " selected" : ""}>${esc(r.name)} (sleeps ${r.sleeps})</option>`).join("");
  const fee = b.changeFeeNow > 0
    ? notice({ tone: "warn", title: `A change made today costs ${money(b.changeFeeNow)}`, body: `<p>This booking's free-change date${b.cancellation.deadline ? `, ${esc(date(b.cancellation.deadline))},` : ""} has passed. The fee is added to any difference in price.</p>` })
    : notice({ tone: "ok", title: "Changes are free today", body: `<p>${b.cancellation.deadline ? `Free until ${esc(date(b.cancellation.deadline))}. ` : ""}You pay or get back only the difference in price.</p>` });
  return `${d.error ? notice({ tone: "error", title: "That change cannot be made", body: `<p>${esc(d.error)}</p>` }) : ""}${fee}
<form class="ls-change" method="post" action="${esc(bookingHref(ctx, b.id, "/change"))}">${panel({
    title: "New dates",
    intro: `Now: ${dateRange(b.checkIn, b.checkOut)}, ${plural(b.nights, "night")}.`,
    body: `<div class="ls-book__dates" data-ui="date-range" data-label="Dates"><label><span class="search-bar__label">Check-in</span><input type="date" name="checkIn" value="${esc(d.asked?.checkIn ?? b.checkIn)}" min="${min}" max="${max}" data-role="from" required></label>
<label><span class="search-bar__label">Check-out</span><input type="date" name="checkOut" value="${esc(d.asked?.checkOut ?? b.checkOut)}" min="${min}" max="${max}" data-role="to" required></label></div>`,
  })}${panel({ title: "Room", intro: `Now: ${b.roomName}.`, body: `<div class="field"><label class="field__label" for="f-roomId">Room type</label><select class="field__input field__select" id="f-roomId" name="roomId">${rooms}</select></div>` })}
<div class="ls-flow-actions">${button({ label: "See what it costs", size: "lg" })}<a class="link" href="${esc(bookingHref(ctx, b.id))}">Keep the booking as it is</a></div></form>`;
}

/** Changing a booking, step 2: the quote. What it was, what it will be, the difference, any fee, and what is due or coming back. */
export function changeConfirmPage(ctx: PageCtx, d: { booking: BookingView; quote: ChangeQuoteView; methods: readonly PaymentMethod[]; error?: string | undefined; chosen?: string | undefined }): Html {
  const { booking: b, quote: q } = d;
  const compare = `<div class="ls-compare"><div><p class="eyebrow">Now</p><p class="ls-compare__what">${esc(dateRange(b.checkIn, b.checkOut))}</p><p>${esc(b.roomName)} · ${plural(b.nights, "night")}</p><p class="ls-compare__price">${esc(money(q.currentTotal, { cents: true }))}</p></div>
<div class="ls-compare__arrow">${icon("arrow-right")}</div><div><p class="eyebrow">After the change</p><p class="ls-compare__what">${esc(dateRange(q.checkIn, q.checkOut))}</p><p>${esc(q.roomName)} · ${plural(q.nights, "night")}</p><p class="ls-compare__price">${esc(money(q.newTotal, { cents: true }))}</p></div></div>`;
  const lines = [{ label: "New price of the stay", amount: q.newTotal }, { label: "Already paid", amount: -q.currentTotal }, ...(q.changeFee > 0 ? [{ label: "Late-change fee", amount: q.changeFee, kind: "fee" as const }] : [])];
  const due = priceBreakdown({ lines, total: { label: q.amountDue > 0 ? "To pay now" : q.amountDue < 0 ? "Refunded to you" : "Nothing to pay", amount: q.amountDue }, footnote: q.amountDue < 0 ? `The refund goes back to ${b.paidWith}.` : "The new price is today's price for the new dates." });
  const pay = q.amountDue > 0 ? panel({ title: "Pay with", body: paymentChoices(d.methods, d.chosen) }) : "";
  return `${d.error ? notice({ tone: "error", title: "The change was not made", body: `<p>${esc(d.error)}</p><p>Your booking is as it was.</p>` }) : ""}${q.promoDropped ? notice({ tone: "warn", title: "Your promo code does not apply to the new stay", body: "<p>The new price is worked out without it.</p>" }) : ""}
${panel({ title: "The change", body: compare })}${panel({ title: "What it costs", body: `${due}<p class="ls-muted">${esc(words(q.terms))}</p>` })}
<form class="ls-change" method="post" action="${esc(bookingHref(ctx, b.id, "/change/confirm"))}"><input type="hidden" name="quote" value="${esc(q.quoteId)}">${pay}
<div class="ls-flow-actions">${button({ label: q.amountDue > 0 ? `Pay ${money(q.amountDue, { cents: true })} and change` : "Confirm the change", size: "lg" })}<a class="link" href="${esc(bookingHref(ctx, b.id))}">Keep the booking as it is</a></div></form>`;
}

/** Cancelling: what the booking's terms give back today, said before anything is done. */
export function cancelPage(ctx: PageCtx, d: { booking: BookingView; error?: string | undefined }): Html {
  const b = d.booking;
  const c = b.cancellation;
  const lines = [{ label: "You paid", amount: b.total }, ...(c.keptNow > 0 ? [{ label: c.tier === "first-night" ? "First night, kept by the property" : c.tier === "half" ? "Half, kept by the property" : "Kept by the property", amount: -c.keptNow, kind: "fee" as const }] : [])];
  return `${d.error ? notice({ tone: "error", title: "The booking was not cancelled", body: `<p>${esc(d.error)}</p>` }) : ""}
${panel({ title: `${b.stayName}, ${dateRange(b.checkIn, b.checkOut)}`, intro: `${b.roomName} · ${b.ratePlanName} · booking ${b.id}`, body: `${priceBreakdown({ lines, total: { label: "Refunded if you cancel today", amount: c.refundNow }, footnote: c.refundNow > 0 ? `The refund goes back to ${b.paidWith}.` : "This booking's terms give nothing back today." })}<p class="ls-muted">${esc(words(c.terms))}</p>` })}
<form method="post" action="${esc(bookingHref(ctx, b.id, "/cancel"))}"><div class="ls-flow-actions">${button({ label: "Cancel this booking", size: "lg" })}<a class="link" href="${esc(bookingHref(ctx, b.id))}">Keep the booking</a></div>
<p class="ls-muted">A cancelled booking cannot be brought back: you would need to book again at the price of the day.</p></form>`;
}
