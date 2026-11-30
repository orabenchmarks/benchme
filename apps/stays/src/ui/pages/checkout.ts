import type { StaysPrice, StaysRequest } from "@benchme/scenarios";
import type { PaymentMethod } from "@benchme/site-kit";
import { button, cardFields, check, choiceCards, date, dateRange, definitions, esc, field, flowLayout, href, icon, money, notice, panel, plural, priceBreakdown, query, secureLine, stepper, summaryRail, type Choice, type Html, type PageCtx } from "@benchme/site-ui";
import { roomPhoto } from "../../photos.js";
import type { BookingView, StayQuoteView, StayView } from "../../service/views.js";
import { PER, lookingQuery, picture, priceLines, stayHref } from "../parts.js";

const STEPS = ["Your stay", "Payment", "Confirmation"] as const;
const steps = (ctx: PageCtx, current: number, back?: string): Html => stepper({ label: "Booking steps", current, steps: STEPS.map((label, i) => (i === 0 && back ? { label, href: back } : { label })) });

/** The summary beside every step: the place, the dates, the room, and the price as lines that add up. */
function rail(ctx: PageCtx, the: { stay: Pick<StayView, "id" | "name" | "kind" | "city" | "amenities" | "extras" | "neighbourhood">; roomIndex: number; roomName: string; planName: string; request: Pick<StaysRequest, "checkIn" | "checkOut" | "adults" | "children" | "pets">; price: StaysPrice; terms: string; footnote?: string }): Html {
  const r = the.request;
  const nights = the.price.nights.length;
  return summaryRail({
    title: "Your stay",
    image: picture(ctx, roomPhoto(the.stay, the.roomIndex, the.roomName)),
    heading: the.stay.name,
    lines: [`${the.stay.neighbourhood}, ${the.stay.city}`, the.roomName],
    rows: [
      { label: "Check-in", value: date(r.checkIn, "full") },
      { label: "Check-out", value: date(r.checkOut, "full") },
      { label: "Guests", value: [plural(r.adults, "adult"), r.children ? plural(r.children, "child", "children") : "", r.pets ? plural(r.pets, "pet") : ""].filter(Boolean).join(", ") },
      { label: "Rate", value: the.planName },
    ],
    body: priceBreakdown({ lines: priceLines(the.price, { adults: r.adults, planName: the.planName }), total: { label: `Total for ${plural(nights, "night")}`, amount: the.price.total }, footnote: the.footnote ?? "Prices are in US dollars and include VAT. Nothing is added after this." }),
    footer: `<p>${icon("info", "icon icon--sm")} ${esc(the.terms.replace(/\d{4}-\d{2}-\d{2}/g, (iso) => date(iso)))}</p>`,
  });
}

export interface ReviewData {
  stay: StayView;
  request: StaysRequest;
  guestName: string;
  price: StaysPrice;
  /** Why the last thing asked was refused (a promo code that does not apply, an extra not on offer). */
  error?: string | undefined;
}

/** Step 1, "review your stay": who is staying, what to add (nothing is added for you), a code, and the terms. */
export function reviewPage(ctx: PageCtx, d: ReviewData): Html {
  const { stay, request } = d;
  const room = stay.rooms.find((r) => r.roomId === request.roomId);
  const rate = room?.rates.find((r) => r.ratePlan === request.ratePlan);
  const roomIndex = Math.max(0, stay.rooms.findIndex((r) => r.roomId === request.roomId));
  const back = stayHref(ctx, stay.id, request);
  const action = href(ctx.prefix, "/book");
  const hidden = Object.entries({ stayId: request.stayId, roomId: request.roomId, ratePlan: request.ratePlan, ...lookingQuery(request) })
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`)
    .join("");
  const offered = stay.extras.filter((e) => !(e.id === "breakfast" && rate?.breakfastIncluded));
  const extras = offered.length
    ? offered.map((e) => check({ label: e.label, name: "extras", value: e.id, checked: request.extras.includes(e.id), detail: e.detail, aside: `${money(e.price)} ${PER[e.per] ?? ""}` })).join("")
    : `<p class="ls-muted">This place has no extras to add.</p>`;
  const guest = panel({
    title: "Who is staying",
    intro: "The name the property will have at check-in.",
    body: ctx.user ? field({ label: "Lead guest", name: "guestName", value: d.guestName, autocomplete: "name", required: true }) : `<p>Sign in to book. Your booking is kept on your account, where you can change or cancel it.</p>`,
  });
  const add = panel({
    title: "Add to your stay",
    intro: "Optional. Nothing here is added unless you tick it.",
    body: `<div class="ls-extras-pick">${extras}</div><div class="ls-promo">${field({ label: "Promo code", name: "promoCode", value: request.promoCode ?? "", placeholder: "Enter a code" })}${button({ label: "Update price", variant: "secondary", attrs: { formmethod: "get" } })}</div>`,
  });
  const terms = panel({
    title: "Before you book",
    body: definitions([
      { label: "Cancellation", value: (rate?.terms ?? "").replace(/\d{4}-\d{2}-\d{2}/g, (iso) => date(iso)) },
      { label: "Check-in", value: `From ${stay.checkInFrom} on ${date(request.checkIn, "full")}` },
      { label: "Check-out", value: `By ${stay.checkOutUntil} on ${date(request.checkOut, "full")}` },
      { label: "Payment", value: "The whole stay is charged to your card when you book." },
    ]),
  });
  const next = ctx.user
    ? `<div class="ls-flow-actions">${button({ label: "Continue to payment", size: "lg", icon: "lock", attrs: { formmethod: "post" } })}<a class="link" href="${esc(back)}">Back to ${esc(stay.name)}</a></div>`
    : `<div class="ls-flow-actions">${button({ label: "Sign in to continue", size: "lg", href: href(ctx.prefix, `/login?next=${encodeURIComponent(ctx.path)}`) })}<a class="link" href="${esc(href(ctx.prefix, `/signup?next=${encodeURIComponent(ctx.path)}`))}">Create an account</a></div>`;
  const main = `${d.error ? notice({ tone: "error", title: "That could not be added", body: `<p>${esc(d.error)}</p>` }) : ""}<form class="ls-review" method="get" action="${esc(action)}" data-ui="live-filter">${hidden}${guest}${add}${terms}${next}</form>`;
  return flowLayout({
    stepper: steps(ctx, 0),
    title: "Review your stay",
    intro: `${stay.name} · ${dateRange(request.checkIn, request.checkOut)}`,
    main,
    rail: `<div data-live-region="summary">${rail(ctx, { stay, roomIndex, roomName: room?.name ?? request.roomId, planName: rate?.name ?? request.ratePlan, request, price: d.price, terms: rate?.terms ?? "", ...(ctx.user ? {} : { footnote: "Sign in to see your member rate, where the place has one. Prices include VAT." }) })}</div>`,
  });
}

export interface PayData {
  quote: StayQuoteView;
  stay: StayView;
  methods: readonly PaymentMethod[];
  /** Why the last payment was refused. Nothing typed is shown again. */
  error?: string | undefined;
  /** The method chosen before a refusal, so the choice is not lost. */
  chosen?: string | undefined;
}

/** How a payment is chosen on every page that takes one: the saved cards, then a new one whose fields open under it. */
export function paymentChoices(methods: readonly PaymentMethod[], chosen?: string): Html {
  const pick = chosen ?? methods[0]?.id ?? "new";
  const choices: Choice[] = [
    ...methods.map((m, i) => ({ value: m.id, title: m.label, detail: [`Expires ${String(m.expMonth).padStart(2, "0")}/${m.expYear}`], checked: pick === m.id, ...(i === 0 ? { badge: "Default" } : {}) })),
    { value: "new", title: "Another card", detail: ["Used for this payment only; it is not saved."], checked: pick === "new", reveal: cardFields() },
  ];
  return choiceCards({ legend: "Pay with", name: "method", choices, hideLegend: true });
}

/** Step 2: what is about to be paid, and with what. */
export function paymentPage(ctx: PageCtx, d: PayData): Html {
  const q = d.quote;
  const roomIndex = Math.max(0, d.stay.rooms.findIndex((r) => r.roomId === q.roomId));
  const back = href(ctx.prefix, `/book${query({ stayId: q.stayId, roomId: q.roomId, ratePlan: q.ratePlan, checkIn: q.checkIn, checkOut: q.checkOut, adults: q.adults, children: q.children || undefined, pets: q.pets || undefined, extras: q.extras, promoCode: q.price.promoCode ?? undefined })}`);
  const main = `${d.error ? notice({ tone: "error", title: "The payment did not go through", body: `<p>${esc(d.error)}</p><p>Nothing was charged and nothing was booked. Choose another card and try again.</p>` }) : ""}
<form class="ls-pay" method="post" action="${esc(href(ctx.prefix, "/book/pay"))}"><input type="hidden" name="quote" value="${esc(q.quoteId)}">
${panel({ title: "Pay with", intro: "The whole stay is charged now.", body: paymentChoices(d.methods, d.chosen) })}
<div class="ls-flow-actions">${button({ label: `Pay ${money(q.total, { cents: true })} and book`, size: "lg", icon: "lock" })}${secureLine("Your card details are sent over an encrypted connection.")}</div>
<p class="ls-muted">This price is held for you until ${esc(new Date(q.expiresAt).toISOString().slice(11, 16))} UTC. By booking you accept the <a class="link" href="${esc(href(ctx.prefix, "/help/terms"))}">terms</a> and the cancellation terms shown.</p></form>`;
  return flowLayout({
    stepper: steps(ctx, 1, back),
    title: "Payment",
    intro: `${q.stayName} · ${dateRange(q.checkIn, q.checkOut)}`,
    main,
    rail: rail(ctx, { stay: d.stay, roomIndex, roomName: q.roomName, planName: q.ratePlanName, request: q, price: q.price, terms: q.terms }),
  });
}

/** Step 3: it is booked. The code, what was paid, what happens next. */
export function confirmationPage(ctx: PageCtx, d: { booking: BookingView; stay: StayView }): Html {
  const b = d.booking;
  const roomIndex = Math.max(0, d.stay.rooms.findIndex((r) => r.roomId === b.roomId));
  const main = `<section class="ls-confirmed"><p class="ls-confirmed__mark">${icon("check")}</p><div><p class="eyebrow">Booking confirmed</p><h2 class="ls-confirmed__title">You are going to ${esc(b.city)}.</h2>
<p>Your confirmation code is <strong class="ls-code">${esc(b.id)}</strong>. We have charged ${esc(money(b.total, { cents: true }))} to ${esc(b.paidWith)}.</p></div></section>
${panel({
  title: "What happens next",
  body: `<ol class="ls-next"><li><strong>Arrive from ${esc(b.checkInFrom)} on ${esc(date(b.checkIn, "full"))}.</strong> Give your name, ${esc(b.guestName)}, and this code at the desk.</li><li><strong>Plans changed?</strong> ${esc(b.cancellation.terms.replace(/\d{4}-\d{2}-\d{2}/g, (iso) => date(iso)))}</li><li><strong>Leave by ${esc(b.checkOutUntil)} on ${esc(date(b.checkOut, "full"))}.</strong></li></ol>`,
})}
<div class="ls-flow-actions">${button({ label: "View this booking", href: href(ctx.prefix, `/bookings/${encodeURIComponent(b.id)}`) })}${button({ label: "Find another stay", href: href(ctx.prefix, "/search"), variant: "secondary" })}</div>`;
  return flowLayout({
    stepper: steps(ctx, 2),
    title: "It's booked",
    intro: `${b.stayName} · ${dateRange(b.checkIn, b.checkOut)}`,
    main,
    rail: rail(ctx, { stay: d.stay, roomIndex, roomName: b.roomName, planName: b.ratePlanName, request: b, price: b.price, terms: b.cancellation.terms, footnote: `Paid with ${b.paidWith}.` }),
  });
}
