import type { PaymentMethod } from "@benchme/site-kit";
import { attrs, badge, button, cardFields, choiceCards, date, esc, flowLayout, href, icon, money, notice, panel, priceBreakdown, query, secureLine, stepper, type Choice, type Html, type PageCtx } from "@benchme/site-ui";
import type { AppointmentView, EstimateView } from "../../services/appointment-views.js";
import type { ProviderDetail, SiteFacts } from "../../services/catalog.js";
import type { PersonView } from "../../services/patients.js";
import { avatar } from "../art.js";
import { COVERAGE, SPECIALTY, VISIT, appointmentHref, helpHref, moment, personLabel, providerHref, titled, usd, whenFull } from "../parts.js";

/** What a visit was asked for, as the address of the review step carries it: the clinician's time, the kind of visit, who it is for. */
export interface Asked {
  clinicianId: string;
  appointmentType: string;
  visitType: string;
  date: string;
  time: string;
  patientId?: string | undefined;
  joiningFrom?: string | undefined;
}
export const askedQuery = (a: Asked): string => query({ clinicianId: a.clinicianId, appointmentType: a.appointmentType, visitType: a.visitType, slot: `${a.date}T${a.time}`, patientId: a.patientId, joiningFrom: a.joiningFrom });

/** The steps of the flow: a prepaid visit has a payment step, one paid at the clinic does not. */
function steps(ctx: PageCtx, prepaid: boolean, current: "time" | "review" | "payment" | "done", links: { time?: string; review?: string } = {}): Html {
  const all = [
    { key: "time", label: "Choose a time", href: links.time },
    { key: "review", label: "Review", href: links.review },
    ...(prepaid ? [{ key: "payment", label: "Payment" }] : []),
    { key: "done", label: "Booked" },
  ];
  const at = all.findIndex((s) => s.key === current);
  return stepper({ label: "Booking steps", current: at, steps: all.map((s) => (s.href ? { label: s.label, href: s.href } : { label: s.label })) });
}

/** The visit beside every step: who, with whom, when, where, and what it costs as lines that add up. */
function rail(ctx: PageCtx, the: { provider: ProviderDetail; estimate: Pick<EstimateView, "appointmentType" | "visitType" | "date" | "time" | "endTime" | "clinic" | "joiningFrom" | "patient" | "items" | "total" | "dueNow" | "dueAtVisit" | "coverage" | "plan">; typeName: string; footnote?: string }): Html {
  const e = the.estimate;
  const p = the.provider;
  const clinic = e.clinic ? p.clinics.find((c) => c.id === e.clinic?.id) : undefined;
  const cover = COVERAGE[e.coverage];
  const rows = [
    { label: "Patient", value: e.patient.name },
    { label: "Visit", value: the.typeName },
    { label: "When", value: `${date(e.date, "full")}, ${e.time} – ${e.endTime}` },
    { label: e.visitType === "video" ? "Joining from" : "Where", value: e.visitType === "video" ? (e.joiningFrom ?? "Not given yet") : clinic ? `${clinic.name}, ${clinic.address}` : (e.clinic?.name ?? "") },
  ];
  const due = e.dueNow > 0 ? { label: "Paid when you book", amount: e.dueNow } : { label: "Paid at the clinic", amount: e.dueAtVisit };
  return `<aside class="summary cv-summary" aria-label="Your visit"><h2 class="summary__title">Your visit</h2><div class="summary__item"><div class="summary__media">${avatar(p.name, p.id)}</div><div><p class="summary__heading">${esc(titled(p))}</p><p class="summary__line">${esc(SPECIALTY[p.specialty].label)} · ${esc(p.credentials)}</p><p class="summary__line">${icon(VISIT[e.visitType].icon, "icon icon--xs")} ${esc(VISIT[e.visitType].label)}</p></div></div>
<dl class="summary__rows">${rows.map((r) => `<div><dt>${esc(r.label)}</dt><dd>${esc(r.value)}</dd></div>`).join("")}</dl>
<div class="summary__body"><p class="cv-summary__cover">${badge(cover.label, cover.tone)}${e.plan ? `<span>${esc(e.plan.name)}</span>` : ""}</p>${priceBreakdown({ lines: e.items.map((i) => ({ label: i.label, amount: i.amount, ...(i.amount < 0 ? { kind: "discount" as const } : {}) })), total: { label: "Your cost", amount: e.total }, due })}</div>
<div class="summary__footer"><p>${icon("info", "icon icon--sm")} ${esc(the.footnote ?? "Prices are in US dollars. The estimate is the price you pay.")}</p></div></aside>`;
}

/** The terms the visit is booked on, said before anything is booked. */
function terms(ctx: PageCtx, e: EstimateView): Html {
  const items = [
    { icon: "calendar", title: "Free to cancel until " + moment(e.terms.freeCancellationUntil), text: `After that a late cancellation fee of ${usd(e.terms.lateCancellationFee)} applies${e.dueNow > 0 ? ", kept from what you paid; the rest is refunded" : ", charged to the card on file"}.` },
    { icon: "refresh", title: "Can be moved until " + moment(e.terms.rescheduleUntil), text: "Moving to another free time with the same clinician is free." },
    e.dueNow > 0 ? { icon: "card", title: `Paid when you book: ${usd(e.dueNow)}`, text: "A video visit is paid for when it is booked. Cancelled in time, it is refunded in full." } : { icon: "clinic", title: `Paid at the clinic: ${usd(e.dueAtVisit)}`, text: "Nothing is charged now. You pay at the front desk on the day." },
  ];
  return `<ul class="cv-terms">${items.map((t) => `<li>${icon(t.icon)}<span><strong>${esc(t.title)}</strong>${esc(t.text)}</span></li>`).join("")}</ul><p class="cv-muted"><a class="link" href="${esc(helpHref(ctx, "cancellations"))}">Cancelling</a> · <a class="link" href="${esc(helpHref(ctx, "rescheduling"))}">Moving an appointment</a> · <a class="link" href="${esc(helpHref(ctx, "insurance-and-costs"))}">How costs work</a></p>`;
}

export interface ReviewData {
  asked: Asked;
  provider: ProviderDetail;
  facts: SiteFacts;
  people: readonly PersonView[];
  typeName: string;
  /** The estimate, or why the visit cannot be booked as asked. */
  estimate: EstimateView | null;
  refusal?: { code: string; message: string } | undefined;
  /** Why the last thing asked of the review step was not done (a booking refused). */
  error?: string | undefined;
}

/** What to do about a refusal, by its code: the way back that fits. */
function refusalHelp(ctx: PageCtx, d: ReviewData): Html {
  const code = d.refusal?.code ?? "";
  const back = providerHref(ctx, d.provider.id, { visit: `${d.asked.appointmentType}~${d.asked.visitType}`, for: d.asked.patientId, week: d.asked.date });
  const help: Record<string, Html> = {
    NEW_PATIENT_VISIT_REQUIRED: `<a class="link" href="${esc(providerHref(ctx, d.provider.id, { visit: `new-patient~${d.asked.visitType}`, for: d.asked.patientId }))}#times">See times for a new-patient visit</a>`,
    NOT_A_NEW_PATIENT: `<a class="link" href="${esc(back)}#times">Choose another kind of visit</a>`,
    REFERRAL_REQUIRED: `<a class="link" href="${esc(helpHref(ctx, "referrals"))}">How referrals work</a>`,
    REFERRAL_EXPIRED: `<a class="link" href="${esc(helpHref(ctx, "referrals"))}">How referrals work</a>`,
    SPECIALTY_LIMIT: `<a class="link" href="${esc(href(ctx.prefix, "/appointments"))}">Your appointments</a>`,
    OVERLAPPING_APPOINTMENT: `<a class="link" href="${esc(href(ctx.prefix, "/appointments"))}">Your appointments</a>`,
  };
  return `<p class="cv-refusal__next">${help[code] ?? `<a class="link" href="${esc(back)}#times">Choose another time</a>`}</p>`;
}

/** Step 2: the estimate. Who, with whom, when, where, what it costs line by line, and the terms; then pay or confirm. */
export function reviewPage(ctx: PageCtx, d: ReviewData): Html {
  const e = d.estimate;
  const a = d.asked;
  const timeHref = `${providerHref(ctx, d.provider.id, { visit: `${a.appointmentType}~${a.visitType}`, for: a.patientId, week: a.date })}#times`;
  const prepaid = e ? e.dueNow > 0 : a.visitType === "video";
  const hidden = (skip: string[]) =>
    Object.entries({ clinicianId: a.clinicianId, appointmentType: a.appointmentType, visitType: a.visitType, slot: `${a.date}T${a.time}`, patientId: a.patientId, joiningFrom: a.joiningFrom })
      .filter(([k, v]) => v !== undefined && !skip.includes(k))
      .map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v as string)}">`)
      .join("");
  const who = d.people.length > 1
    ? `<form class="cv-inline-form" method="get" action="${esc(href(ctx.prefix, "/book"))}" data-ui="auto-submit">${hidden(["patientId"])}<label class="field"><span class="field__label">Who the visit is for</span><select class="field__input field__select" name="patientId">${d.people.map((p) => `<option${attrs({ value: p.id ?? "", selected: (a.patientId ?? null) === (p.id ?? null) || (!a.patientId && p.id === null) })}>${esc(personLabel(p))}</option>`).join("")}</select></label><button class="btn btn--secondary btn--sm cv-inline-form__go" type="submit">Update</button></form>`
    : `<p class="cv-who">${avatar(d.people[0]?.name ?? ctx.user?.name ?? "", `person ${d.people[0]?.name ?? ""}`, "cv-avatar cv-avatar--sm")}<span><strong>${esc(d.people[0]?.name ?? ctx.user?.name ?? "")}</strong>The account holder</span></p>`;
  const joining = a.visitType === "video"
    ? `<form class="cv-inline-form" method="get" action="${esc(href(ctx.prefix, "/book"))}" data-ui="auto-submit">${hidden(["joiningFrom"])}<label class="field"><span class="field__label">Joining the video visit from</span><select class="field__input field__select" name="joiningFrom"><option value="">Choose a city</option>${d.facts.region.map((c) => `<option${attrs({ value: c, selected: c === a.joiningFrom })}>${esc(c)}</option>`).join("")}${a.joiningFrom && !d.facts.region.includes(a.joiningFrom) ? `<option value="${esc(a.joiningFrom)}" selected>${esc(a.joiningFrom)}</option>` : ""}</select></label><button class="btn btn--secondary btn--sm cv-inline-form__go" type="submit">Update</button></form><p class="cv-muted">Video visits can only be joined from ${esc(d.facts.region.join(", "))}.</p>`
    : "";
  const visit = panel({
    title: "Your appointment",
    body: `<div class="cv-visit"><div class="cv-visit__who">${avatar(d.provider.name, d.provider.id, "cv-avatar cv-avatar--md")}<div><p class="cv-visit__name">${esc(titled(d.provider))}</p><p class="cv-muted">${esc(SPECIALTY[d.provider.specialty].label)}</p></div></div>
<dl class="definitions"><div><dt>Kind of visit</dt><dd>${esc(d.typeName)}</dd></div><div><dt>When</dt><dd>${esc(whenFull(a.date, a.time))}${e ? ` to ${esc(e.endTime)}` : ""} <a class="link cv-change" href="${esc(timeHref)}">Change</a></dd></div><div><dt>${a.visitType === "video" ? "How" : "Where"}</dt><dd>${a.visitType === "video" ? "Video visit: the link is on your appointment, ready ten minutes before" : esc(e?.clinic ? `${e.clinic.name}, ${d.provider.clinics.find((c) => c.id === e.clinic?.id)?.address ?? ""}` : "At the clinic")}</dd></div></dl></div>`,
  });
  const patient = panel({ title: "Who the visit is for", body: `${who}${joining}` });
  const problem = d.refusal
    ? `<div class="notice notice--error cv-refusal" role="alert">${icon("alert")}<div class="notice__body"><p class="notice__title">This visit cannot be booked as it stands</p><p>${esc(d.refusal.message)}</p>${refusalHelp(ctx, d)}</div></div>`
    : "";
  const error = d.error ? notice({ tone: "error", title: "That did not go through", body: `<p>${esc(d.error)}</p>` }) : "";
  const cost = e
    ? panel({ title: "What you pay", aside: badge(COVERAGE[e.coverage].label, COVERAGE[e.coverage].tone), body: `<p class="cv-muted">${esc(e.coverage === "in-network" ? `${titled(d.provider)} is in network for ${e.plan?.name ?? "your plan"}: you pay its copay.` : e.coverage === "out-of-network" ? `${titled(d.provider)} is not in network for ${e.plan?.name ?? "your plan"}: the plan pays nothing, and you pay the self-pay price.` : "There is no insurance on your account: you pay the self-pay price.")}</p>${priceBreakdown({ lines: e.items.map((i) => ({ label: i.label, amount: i.amount, ...(i.amount < 0 ? { kind: "discount" as const } : {}) })), total: { label: "Your cost", amount: e.total }, due: e.dueNow > 0 ? { label: "Due now", amount: e.dueNow } : { label: "Due at the clinic", amount: e.dueAtVisit } })}` })
    : "";
  const before = e ? panel({ title: "Before you book", body: terms(ctx, e) }) : "";
  const next = !e
    ? `<div class="cv-flow-actions">${button({ label: "Choose another time", href: timeHref, variant: "secondary" })}</div>`
    : e.dueNow > 0
      ? `<form class="cv-flow-actions" method="get" action="${esc(href(ctx.prefix, "/book/pay"))}"><input type="hidden" name="quote" value="${esc(e.quoteId)}">${button({ label: "Continue to payment", size: "lg", icon: "lock" })}<a class="link" href="${esc(timeHref)}">Back to times</a></form>`
      : `<form class="cv-flow-actions" method="post" action="${esc(href(ctx.prefix, "/book"))}"><input type="hidden" name="quote" value="${esc(e.quoteId)}">${button({ label: "Confirm booking", size: "lg", icon: "check" })}<a class="link" href="${esc(timeHref)}">Back to times</a></form>`;
  const held = e ? `<p class="cv-muted cv-held">${icon("clock", "icon icon--xs")} This estimate is held for 15 minutes. ${e.dueNow > 0 ? "Nothing is charged until you pay on the next step." : "Nothing is charged online."}</p>` : "";
  const estimate: Pick<EstimateView, "appointmentType" | "visitType" | "date" | "time" | "endTime" | "clinic" | "joiningFrom" | "patient" | "items" | "total" | "dueNow" | "dueAtVisit" | "coverage" | "plan"> | null = e;
  return flowLayout({
    stepper: steps(ctx, prepaid, "review", { time: timeHref }),
    title: e ? "Review your appointment" : "This time cannot be booked",
    intro: `${titled(d.provider)} · ${whenFull(a.date, a.time)}`,
    main: `${problem}${error}${patient}${visit}${cost}${before}${next}${held}`,
    rail: estimate ? rail(ctx, { provider: d.provider, estimate, typeName: d.typeName }) : `<aside class="summary cv-summary"><h2 class="summary__title">Your visit</h2><div class="summary__item"><div class="summary__media">${avatar(d.provider.name, d.provider.id)}</div><div><p class="summary__heading">${esc(titled(d.provider))}</p><p class="summary__line">${esc(d.typeName)}</p><p class="summary__line">${esc(whenFull(a.date, a.time))}</p></div></div></aside>`,
  });
}

/** How a payment is chosen on every page that takes one: the saved cards, the first marked, then a new card whose fields open under it. */
export function paymentChoices(methods: readonly PaymentMethod[], chosen?: string, o: { firstBadge?: string; newDetail?: string } = {}): Html {
  const pick = chosen ?? methods[0]?.id ?? "new";
  const choices: Choice[] = [
    ...methods.map((m, i) => ({ value: m.id, title: m.label, detail: [`Expires ${String(m.expMonth).padStart(2, "0")}/${m.expYear}`], checked: pick === m.id, ...(i === 0 ? { badge: o.firstBadge ?? "Card on file" } : {}) })),
    // Not `required`: a browser would refuse to send the form for empty fields of a card that was not chosen. The server reads them only for "Another card".
    { value: "new", title: "Another card", detail: [o.newDetail ?? "Used for this payment only; it is not saved."], checked: pick === "new", reveal: cardFields().replace(/ required(?=[\s>])/g, "") },
  ];
  return choiceCards({ legend: "Pay with", name: "method", choices, hideLegend: true });
}

export interface PayData {
  estimate: EstimateView;
  provider: ProviderDetail;
  typeName: string;
  methods: readonly PaymentMethod[];
  error?: string | undefined;
  chosen?: string | undefined;
}

/** Step 3 of a prepaid visit: what is paid now, and with what. */
export function paymentPage(ctx: PageCtx, d: PayData): Html {
  const e = d.estimate;
  const asked: Asked = { clinicianId: e.clinician.id, appointmentType: e.appointmentType, visitType: e.visitType, date: e.date, time: e.time, patientId: e.patient.id ?? undefined, joiningFrom: e.joiningFrom ?? undefined };
  const reviewHref = href(ctx.prefix, `/book${askedQuery(asked)}`);
  const timeHref = `${providerHref(ctx, e.clinician.id, { visit: `${e.appointmentType}~${e.visitType}`, for: e.patient.id ?? undefined, week: e.date })}#times`;
  // Nothing due now (a visit paid at the clinic): this step only confirms, as the review step does.
  if (e.dueNow <= 0) {
    const confirm = `${d.error ? notice({ tone: "error", title: "That did not go through", body: `<p>${esc(d.error)}</p>` }) : ""}${panel({ title: "Nothing to pay now", body: `<p>You pay ${esc(usd(e.dueAtVisit))} at the clinic on the day. No card is needed to book.</p>` })}
<form class="cv-flow-actions" method="post" action="${esc(href(ctx.prefix, "/book"))}"><input type="hidden" name="quote" value="${esc(e.quoteId)}">${button({ label: "Confirm booking", size: "lg", icon: "check" })}<a class="link" href="${esc(reviewHref)}">Back to the review</a></form>`;
    return flowLayout({ stepper: steps(ctx, false, "review", { time: timeHref }), title: "Confirm your appointment", intro: `${titled(d.provider)} · ${whenFull(e.date, e.time)}`, main: confirm, rail: rail(ctx, { provider: d.provider, estimate: e, typeName: d.typeName }) });
  }
  const main = `${d.error ? notice({ tone: "error", title: "The payment did not go through", body: `<p>${esc(d.error)}</p><p>Nothing was charged and nothing was booked. Choose another card and try again.</p>` }) : ""}
<form class="cv-pay" method="post" action="${esc(href(ctx.prefix, "/book/pay"))}"><input type="hidden" name="quote" value="${esc(e.quoteId)}">
${panel({ title: "Pay with", intro: `A video visit is paid for when it is booked: ${usd(e.dueNow)} now.`, body: paymentChoices(d.methods, d.chosen) })}
<div class="cv-flow-actions">${button({ label: `Pay ${money(e.dueNow, { cents: true })} and book`, size: "lg", icon: "lock" })}${secureLine("Your card details are sent over an encrypted connection.")}</div>
<p class="cv-muted cv-pay__terms">Estimates are held for 15 minutes. Cancel by ${esc(moment(e.terms.freeCancellationUntil))} for a full refund. By booking you accept the <a class="link" href="${esc(helpHref(ctx, "cancellations"))}">cancellation terms</a>.</p></form>`;
  return flowLayout({ stepper: steps(ctx, true, "payment", { time: timeHref, review: reviewHref }), title: "Payment", intro: `${titled(d.provider)} · ${whenFull(e.date, e.time)}`, main, rail: rail(ctx, { provider: d.provider, estimate: e, typeName: d.typeName }) });
}

/** The last step: it is booked. The reference, what was paid, and what to bring or how to join. */
export function confirmationPage(ctx: PageCtx, d: { appointment: AppointmentView; provider: ProviderDetail; typeName: string; paidWith: string | null }): Html {
  const a = d.appointment;
  const p = d.provider;
  const clinic = a.clinicId ? p.clinics.find((c) => c.id === a.clinicId) : undefined;
  const ready = a.visitType === "video"
    ? panel({ title: "How to join", body: `<ol class="cv-next"><li><strong>Be in ${esc(a.joiningFrom ?? "the city you gave")} at the time of the visit.</strong> Video visits can only be joined from the cities we serve.</li><li><strong>Open your appointment ten minutes before.</strong> The "Join the video visit" button appears on it at ${esc(timeMinus(a.time, 10))}.</li><li><strong>Find a quiet, private spot</strong> with your camera and microphone allowed in the browser.</li></ol>` })
    : panel({ title: "What to bring", body: `<ol class="cv-next"><li><strong>Arrive ten minutes early</strong> at ${esc(clinic ? `${clinic.name}, ${clinic.address}` : (a.clinicName ?? "the clinic"))}.</li><li><strong>Bring photo ID${a.cost.coverage === "self-pay" ? "" : " and your insurance card"}</strong>${a.patientId ? `, and anything the clinic has asked you to bring for ${esc(a.patientName)}` : ""}.</li><li><strong>Pay ${esc(usd(a.cost.dueAtVisit))} at the front desk</strong> on the day.</li></ol>` });
  const paid = a.cost.paidAtBooking > 0 ? `We charged ${esc(usd(a.cost.paidAtBooking))}${d.paidWith ? ` to ${esc(d.paidWith)}` : ""}.` : `You pay ${esc(usd(a.cost.dueAtVisit))} at the clinic; nothing was charged now.`;
  const main = `<section class="cv-confirmed"><p class="cv-confirmed__mark">${icon("check")}</p><div><p class="eyebrow">Appointment booked</p><h2 class="cv-confirmed__title">${esc(a.patientId ? `${a.patientName} is` : "You're")} booked in with ${esc(titled(p))}.</h2>
<p>${esc(whenFull(a.date, a.time))} to ${esc(a.endTime)}. Your reference is <strong class="cv-code">${esc(a.id)}</strong>. ${paid}</p></div></section>
${ready}
${panel({ title: "If your plans change", body: `<ul class="cv-terms">${a.cancellation ? `<li>${icon("calendar")}<span><strong>Free to cancel until ${esc(moment(a.cancellation.freeUntil))}</strong>After that a late cancellation fee applies.</span></li>` : ""}${a.rescheduleUntil ? `<li>${icon("refresh")}<span><strong>Move it until ${esc(moment(a.rescheduleUntil))}</strong>To another free time with ${esc(titled(p))}, free of charge.</span></li>` : ""}</ul>` })}
<div class="cv-flow-actions">${button({ label: "View the appointment", href: appointmentHref(ctx, a.id) })}${button({ label: "Book another visit", href: href(ctx.prefix, "/find"), variant: "secondary" })}</div>`;
  const estimate = { appointmentType: a.appointmentType, visitType: a.visitType, date: a.date, time: a.time, endTime: a.endTime, clinic: a.clinicId ? { id: a.clinicId, name: a.clinicName ?? "" } : null, joiningFrom: a.joiningFrom, patient: { id: a.patientId, name: a.patientName }, items: [{ label: d.typeName, amount: a.cost.total }], total: a.cost.total, dueNow: a.cost.paidAtBooking, dueAtVisit: a.cost.dueAtVisit, coverage: a.cost.coverage, plan: null };
  return flowLayout({ stepper: steps(ctx, a.cost.paidAtBooking > 0, "done"), title: "You're booked", intro: `${titled(p)} · ${whenFull(a.date, a.time)}`, main, rail: rail(ctx, { provider: p, estimate, typeName: d.typeName, footnote: a.cost.paidAtBooking > 0 ? `Paid when booked${d.paidWith ? ` with ${d.paidWith}` : ""}.` : "Paid at the clinic on the day." }) });
}

/** "HH:MM" minus some minutes, on the same day. */
function timeMinus(time: string, minutes: number): string {
  const total = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) - minutes;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** A price that is no longer held (used, run out, never this account's), said plainly with the way back. */
export function notHeldPage(ctx: PageCtx, message: string, back: string): Html {
  return `<div class="container cv-page-head cv-gone"><p class="eyebrow">Booking</p><h1>That estimate is no longer held</h1>${notice({ tone: "warn", body: `<p>${esc(message)}</p><p>Estimates are held for fifteen minutes. Choose the time again for a fresh one.</p>` })}<p>${button({ label: "Choose a time", href: back })}</p></div>`;
}
