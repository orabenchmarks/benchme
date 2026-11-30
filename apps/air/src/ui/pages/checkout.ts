import type { air } from "@benchme/scenarios";
import type { PaymentMethod } from "@benchme/site-kit";
import { attrs, button, esc, flowLayout, href, icon, notice, panel, secureLine, type Html, type PageCtx } from "@benchme/site-ui";
import type { Terms, TripQuote } from "../../domain/ports.js";
import { hiddenFields, type Draft } from "../draft.js";
import { paymentChoices } from "../payment.js";
import { EXTRA_ICON, FARE_NAME, TYPE_NAME, dayYear, moment, usd, type Places } from "../parts.js";
import { bookSteps, mobileTotal, railLeg, stepHref, tripRail, type Priced } from "./flow.js";

export interface ReviewData {
  places: Places;
  draft: Draft & { fare: air.FareFamilyId };
  preview: Priced & { terms: Terms; loyalty: air.TripLoyalty | null };
  /** Travel credit the account holds, to offer; 0 for none (or nobody signed in). */
  creditBalance: number;
  /** What the account's Tailwind tier takes off this trip, against the same trip priced for nobody. */
  saving: number;
  error?: string | undefined;
}

/** The fare's terms in the order a traveller asks about them, with the policy pages behind each. */
function termsList(ctx: PageCtx, terms: Terms): Html {
  const row = (iconName: string, title: string, text: string, page: string, label: string) =>
    `<div class="tm-terms__row">${icon(iconName, "icon icon--sm")}<p><strong>${esc(title)}</strong>${esc(text)} <a class="link" href="${esc(href(ctx.prefix, `/help/${page}`))}">${esc(label)}</a></p></div>`;
  return `<div class="tm-terms">${row("refresh", "Free cancellation for 24 hours", "Cancel within 24 hours of booking for a full refund to your card, whatever the fare.", "changes-and-refunds", "Changes and refunds")}
${row("calendar", `Changes on ${FARE_NAME[terms.fareFamily]}`, `${terms.changes}.`, "fare-rules", "Fare rules")}
${row("receipt", `Refunds on ${FARE_NAME[terms.fareFamily]}`, `${terms.refunds}, once the first 24 hours have passed.`, "fare-rules", "Fare rules")}
${row("alert", "If we cancel or delay your flight", "Rebook free or take a full refund, whatever the fare.", "disruptions", "Disruptions")}
${row("clock", "Close to departure", "No changes or cancellations online in the last two hours before a flight.", "changes-and-refunds", "Changes and refunds")}</div>`;
}

function people(p: Priced, places: Places): Html {
  const bagsOf = (pax: air.TripPassenger) => (pax.type === "infant" ? "No checked bag" : pax.checkedBags ? `${pax.checkedBags} checked bag${pax.checkedBags > 1 ? "s" : ""}` : "Cabin bag only");
  const seatsOf = (pax: air.TripPassenger) => (pax.type === "infant" ? "On a lap" : pax.seats.length ? pax.seats.map((s) => `${s.seat} on ${s.flightNumber}`).join(", ") : "Seat at check-in");
  void places;
  return `<ul class="tm-people">${p.passengers.map((pax) => `<li><span class="tm-people__name">${esc(pax.name)}<span>${esc(TYPE_NAME[pax.type])} · born ${esc(dayYear(pax.birthDate))}${pax.assistance ? " · assistance" : ""}</span></span><span class="tm-people__what"><span>${icon("seat", "icon icon--xs")}${esc(seatsOf(pax))}</span><span>${icon("bag", "icon icon--xs")}${esc(bagsOf(pax))}</span></span></li>`).join("")}</ul>`;
}

/** Step 5: everything about the trip in one place, the terms, and travel credit to spend; then on to pay. */
export function reviewPage(ctx: PageCtx, r: ReviewData): Html {
  const d = r.draft;
  const p = r.preview;
  const keep = hiddenFields(d, (key) => key === "credit");
  const extras = p.extras.length ? `<p class="tm-review-extras">${p.extras.map((e) => `<span class="badge badge--accent">${icon(EXTRA_ICON[e], "icon icon--xs")} ${esc({ priority: "Priority boarding", lounge: "Lounge pass", insurance: "Travel insurance" }[e])}</span>`).join(" ")}</p>` : `<p class="tm-muted">No extras. <a class="link" href="${esc(stepHref(ctx, "Extras", d))}">Add one</a></p>`;
  const credit = r.creditBalance > 0 ? `<label class="tm-credit"><input${attrs({ type: "checkbox", name: "credit", value: "1", checked: d.credit })}><span><strong>Use my travel credit</strong><br>${esc(usd(r.creditBalance))} available. It comes off the total, oldest credit first; what is left stays on your account.</span></label>` : "";
  const next = ctx.user
    ? `<div class="tm-step-actions">${button({ label: "Continue to payment", size: "lg", icon: "lock", attrs: { formmethod: "post", class: "btn btn--primary btn--lg tm-btn-sun" } })}<a class="link" href="${esc(stepHref(ctx, "Extras", d))}">Back to extras</a></div>`
    : `<div class="tm-step-actions">${button({ label: "Sign in to continue", size: "lg", href: href(ctx.prefix, `/login?next=${encodeURIComponent(ctx.path)}`) })}<a class="link" href="${esc(href(ctx.prefix, `/signup?next=${encodeURIComponent(ctx.path)}`))}">Create an account</a></div><p class="tm-muted">A trip is kept on an account, where you can change or cancel it.</p>`;
  const main = `${mobileTotal(r.preview)}${r.error ? notice({ tone: "error", title: "That could not be priced", body: `<p>${esc(r.error)}</p>` }) : ""}<form class="tm-review" method="get" action="${esc(href(ctx.prefix, "/book/review"))}" data-ui="live-filter">${keep}
${panel({ title: "Flights", aside: `<a class="link" href="${esc(stepHref(ctx, "Fare", d))}">Change fare</a>`, body: `<div class="tm-review-legs">${p.itineraries.map((it) => railLeg(it, r.places)).join("")}</div><p><span class="badge badge--accent">${esc(FARE_NAME[p.fareFamily])}</span></p>` })}
${panel({ title: "Passengers", aside: `<a class="link" href="${esc(stepHref(ctx, "Passengers", d))}">Edit</a>`, body: `${people(p, r.places)}${extras}` })}
${panel({ title: "Before you book", body: termsList(ctx, p.terms) })}
${credit ? panel({ title: "Travel credit", body: credit }) : ""}${next}</form>`;
  const saving = r.saving > 0 && p.loyalty ? `<p class="tm-saving">${icon("star", "icon icon--sm")}<span>Tailwind ${esc(p.loyalty.tier === "gale" ? "Gale" : "Breeze")} takes <strong>${esc(usd(r.saving))}</strong> off this trip.</span></p>` : "";
  return `<div class="tm-flow">${flowLayout({ stepper: bookSteps(ctx, "Review", d), title: "Review your trip", intro: "Check the flights, the people and the price. Nothing is booked until you pay.", main, rail: `<div data-live-region="summary">${tripRail(ctx, r.places, p, { named: true, footer: saving })}</div>` })}</div>`;
}

export interface PayData {
  places: Places;
  quote: TripQuote;
  methods: readonly PaymentMethod[];
  /** Where the review of this trip is, to go back to. */
  back: string;
  error?: string | undefined;
  /** What the refusal means for the next try: another card, a fresh price, or the same again. */
  errorKind?: "card" | "price" | "retry" | undefined;
  chosen?: string | undefined;
}

const AFTER: Readonly<Record<NonNullable<PayData["errorKind"]>, { title: string; text: string }>> = {
  card: { title: "The payment did not go through", text: "Nothing was charged and nothing was booked. Choose another card and try again: the price is still held." },
  price: { title: "The flight changed before it was booked", text: "Nothing was charged and nothing was booked. This price can no longer be had: price the trip again, or choose another flight." },
  retry: { title: "The booking did not go through", text: "Nothing was charged and nothing was booked. Try again: the price is still held." },
};

/** Step 6: what is about to be paid, and with what. */
export function payPage(ctx: PageCtx, x: PayData): Html {
  const q = x.quote;
  const due = q.due;
  const pay = due > 0
    ? panel({ title: "Pay with", intro: "The card is charged when you book.", body: paymentChoices(x.methods, x.chosen) })
    : panel({ title: "Nothing to pay by card", body: `<p>Your travel credit covers the whole trip.</p><input type="hidden" name="method" value="${esc(x.methods[0]?.id ?? "new")}">` });
  const main = `${mobileTotal(q)}${x.error ? notice({ tone: "error", title: AFTER[x.errorKind ?? "card"].title, body: `<p>${esc(x.error)}</p><p>${esc(AFTER[x.errorKind ?? "card"].text)}</p>${x.errorKind === "price" ? `<p class="tm-notice-actions">${button({ label: "Price it again", href: href(ctx.prefix, x.back), size: "sm" })}${button({ label: "Search flights", href: href(ctx.prefix, "/"), size: "sm", variant: "secondary" })}</p>` : ""}` }) : ""}
<form class="tm-pay" method="post" action="${esc(href(ctx.prefix, "/book/pay"))}"><input type="hidden" name="quote" value="${esc(q.quoteId)}"><input type="hidden" name="back" value="${esc(x.back)}">
${pay}
<div class="tm-step-actions">${button({ label: due > 0 ? `Pay ${usd(due)} and book` : "Book", size: "lg", icon: "lock", attrs: { class: "btn btn--primary btn--lg tm-btn-sun" } })}${secureLine("Card details travel over an encrypted connection and are not kept unless you save the card.")}</div>
<p class="tm-held">${icon("clock", "icon icon--sm")}<span>This price is held until ${esc(moment(q.expiresAt).slice(-5))} UTC. By booking you accept the <a class="link" href="${esc(href(ctx.prefix, "/help/terms"))}">conditions of carriage</a> and the fare's terms.</span></p></form>`;
  return `<div class="tm-flow">${flowLayout({ stepper: bookSteps(ctx, "Payment", null), title: "Payment", intro: `${x.places.city(q.itineraries[0]?.origin ?? "")} to ${x.places.city(q.itineraries[0]?.destination ?? "")} · ${FARE_NAME[q.fareFamily]}`, main, rail: tripRail(ctx, x.places, q, { named: true, title: "You are paying for" }) })}</div>`;
}

/** A price no longer held (used, run out, or not this account's): said plainly, with the way back. */
export function notHeldPage(ctx: PageCtx, o: { code: string; message: string; back?: string | undefined }): Html {
  const used = o.code === "QUOTE_USED";
  return `<div class="container tm-page-head tm-notheld"><p class="eyebrow">${used ? "Already booked" : "Price no longer held"}</p><h1>${used ? "This trip has already been booked" : "That price is no longer held"}</h1>
${notice({ tone: used ? "info" : "warn", body: `<p>${esc(`${o.message[0]?.toUpperCase() ?? ""}${o.message.slice(1)}`)}.</p><p>${used ? "Each price can be booked once. Your trips are in My trips." : "A price is held for 15 minutes. Price the trip again to book it."}</p>` })}
<p class="tm-step-actions">${used ? button({ label: "My trips", href: href(ctx.prefix, "/trips") }) : o.back ? button({ label: "Price it again", href: href(ctx.prefix, o.back) }) : button({ label: "Search flights", href: href(ctx.prefix, "/") })}${button({ label: "Search flights", href: href(ctx.prefix, "/"), variant: "secondary" })}</p></div>`;
}
