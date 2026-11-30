import type { PaymentMethod } from "@benchme/site-kit";
import { accountLayout, attrs, badge, button, date, emptyState, esc, href, icon, notice, pager, panel, priceBreakdown, tabs, type Html, type PageCtx, type PageSlice, type Tone } from "@benchme/site-ui";
import type { AppointmentView } from "../../services/appointment-views.js";
import type { ProviderDetail, SiteFacts, SlotView } from "../../services/catalog.js";
import type { PersonView } from "../../services/patients.js";
import { avatar } from "../art.js";
import { COVERAGE, SPECIALTY, VISIT, appointmentHref, clinicHref, findHref, helpHref, moment, personLabel, providerHref, titled, usd, whenFull } from "../parts.js";
import { weekGrid, type Week } from "../week.js";
import { paymentChoices } from "./book.js";

const NAV = [
  { label: "Appointments", href: "/appointments", icon: "calendar" },
  { label: "Prescriptions", href: "/prescriptions", icon: "pill" },
  { label: "Coverage and referrals", href: "/coverage", icon: "id-card" },
  { label: "Family", href: "/family", icon: "users" },
  { label: "Profile", href: "/account", icon: "user" },
  { label: "Payment methods", href: "/account/payment-methods", icon: "card" },
] as const;

/** An account page's frame: the account's sections down the side, the page beside them. */
export function accountFrame(ctx: PageCtx, o: { title: string; intro?: string; current: string; main: Html; aside?: Html }): Html {
  return accountLayout({ title: o.title, ...(o.intro ? { intro: o.intro } : {}), ...(o.aside ? { aside: o.aside } : {}), nav: NAV.map((n) => ({ ...n, href: href(ctx.prefix, n.href) })), current: href(ctx.prefix, o.current), main: o.main });
}

export const STATUS: Readonly<Record<AppointmentView["status"], { label: string; tone: Tone }>> = {
  booked: { label: "Booked", tone: "ok" },
  completed: { label: "Completed", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "error" },
  "no-show": { label: "Missed", tone: "warn" },
};
/** A booked appointment whose time has come and gone is no longer "booked" to the person reading it. */
const statusOf = (a: AppointmentView): { label: string; tone: Tone } => (a.status === "booked" && a.cancellation === null ? { label: "In progress or past", tone: "neutral" } : STATUS[a.status]);

export interface AppointmentsData {
  show: "upcoming" | "past";
  /** "", "self" or a dependant's id: whose appointments are listed. */
  patient: string;
  people: readonly PersonView[];
  counts: { upcoming: number; past: number };
  slice: PageSlice<AppointmentView>;
  typeNames: ReadonlyMap<string, string>;
  credentials: ReadonlyMap<string, string>;
}

function row(ctx: PageCtx, a: AppointmentView, d: { typeNames: ReadonlyMap<string, string>; credentials: ReadonlyMap<string, string> }): Html {
  const s = statusOf(a);
  const [day, mon] = [date(a.date, "short").split(" ")[1] ?? "", date(a.date, "short").split(" ")[2] ?? ""];
  return `<article class="cv-appt" data-appointment="${esc(a.id)}"><a class="cv-appt__date" href="${esc(appointmentHref(ctx, a.id))}" aria-hidden="true" tabindex="-1"><span>${esc(mon)}</span><strong>${esc(day)}</strong><span>${esc(a.time)}</span></a>
<div class="cv-appt__body"><p class="cv-appt__top">${badge(s.label, s.tone)}<span class="cv-code">${esc(a.id)}</span>${a.patientId ? `<span class="cv-appt__for">${icon("child", "icon icon--xs")}For ${esc(a.patientName)}</span>` : ""}</p>
<h3 class="cv-appt__title"><a href="${esc(appointmentHref(ctx, a.id))}">${esc(d.typeNames.get(a.appointmentType) ?? a.appointmentType)} with ${esc(titled({ name: a.clinicianName, credentials: d.credentials.get(a.clinicianId) ?? "" }))}</a></h3>
<p class="cv-appt__meta">${icon(VISIT[a.visitType].icon, "icon icon--sm")}<span>${esc(whenFull(a.date, a.time))} · ${esc(a.visitType === "video" ? `Video visit${a.joiningFrom ? ` from ${a.joiningFrom}` : ""}` : (a.clinicName ?? "In person"))}</span></p></div>
<div class="cv-appt__side">${avatar(a.clinicianName, a.clinicianId, "cv-avatar cv-avatar--sm")}${button({ label: a.status === "booked" && a.cancellation ? "Manage" : "View", href: appointmentHref(ctx, a.id), variant: "secondary", size: "sm" })}</div></article>`;
}

export function appointmentsPage(ctx: PageCtx, d: AppointmentsData): Html {
  const at = (show: string, patient = d.patient, page?: number) => href(ctx.prefix, `/appointments${(() => {
    const q = new URLSearchParams();
    if (show !== "upcoming") q.set("show", show);
    if (patient) q.set("patient", patient);
    if (page && page > 1) q.set("page", String(page));
    const s = q.toString();
    return s ? `?${s}` : "";
  })()}`);
  const nav = tabs([{ label: "Upcoming", href: at("upcoming"), current: d.show === "upcoming", count: d.counts.upcoming }, { label: "Past", href: at("past"), current: d.show === "past", count: d.counts.past }], "Appointments");
  const whose = d.people.length > 1
    ? `<nav class="cv-people-filter" aria-label="Whose appointments"><ul><li><a${attrs({ href: at(d.show, ""), "aria-current": d.patient === "" ? "page" : undefined })}>Everyone</a></li>${d.people.map((p) => { const v = p.relation === "self" ? "self" : (p.id as string); return `<li><a${attrs({ href: at(d.show, v), "aria-current": d.patient === v ? "page" : undefined })}>${esc(personLabel(p))}</a></li>`; }).join("")}</ul></nav>`
    : "";
  const list = d.slice.total === 0
    ? emptyState({ icon: "calendar", title: d.show === "upcoming" ? "Nothing booked" : "No past appointments", text: d.show === "upcoming" ? "When you book a visit it appears here, with everything you need to move or cancel it." : "Appointments that have taken place, or were cancelled, are kept here.", action: button({ label: "Find a clinician", href: findHref(ctx) }) })
    : `<div class="cv-appts">${d.slice.items.map((a) => row(ctx, a, d)).join("")}</div>${pager({ page: d.slice.page, pages: d.slice.pages, hrefFor: (n) => at(d.show, d.patient, n), label: "Pages of appointments" })}`;
  return `${nav}${whose}${list}`;
}

export interface AppointmentData {
  appointment: AppointmentView;
  provider: ProviderDetail | null;
  typeName: string;
  facts: SiteFacts;
  /** The card a prepaid visit was paid with, by its label. */
  paidWith: string | null;
  flash?: Html;
}

/** What the money of an appointment came to: its cost, what was paid and when, what came back, what a fee took. */
function money(a: AppointmentView, typeName: string, paidWith: string | null): Html {
  const cover = COVERAGE[a.cost.coverage];
  const lines = [{ label: typeName, amount: a.cost.total }];
  const rows = [
    a.cost.paidAtBooking > 0 ? `<li><span>Paid when booked${paidWith ? ` with ${esc(paidWith)}` : ""}</span><strong>${esc(usd(a.cost.paidAtBooking))}</strong></li>` : "",
    a.cost.dueAtVisit > 0 && a.status !== "cancelled" ? `<li><span>To pay at the clinic</span><strong>${esc(usd(a.cost.dueAtVisit))}</strong></li>` : "",
    a.refunded > 0 ? `<li class="is-good"><span>Refunded${paidWith ? ` to ${esc(paidWith)}` : ""}</span><strong>${esc(usd(a.refunded))}</strong></li>` : "",
    a.fee ? `<li class="is-fee"><span>${a.fee.kind === "late-cancellation" ? "Late cancellation fee" : "Missed appointment fee"}${a.fee.chargeId ? ", charged" : a.cost.paidAtBooking > 0 ? ", kept from the payment" : ""}</span><strong>${esc(usd(a.fee.amount))}</strong></li>` : "",
  ].join("");
  return panel({ title: "Cost and payment", aside: badge(cover.label, cover.tone), body: `${priceBreakdown({ lines, total: { label: "Cost of the visit", amount: a.cost.total } })}${rows ? `<ul class="cv-paid">${rows}</ul>` : ""}` });
}

export function appointmentPage(ctx: PageCtx, d: AppointmentData): Html {
  const a = d.appointment;
  const p = d.provider;
  const s = statusOf(a);
  const clinic = a.clinicId && p ? p.clinics.find((c) => c.id === a.clinicId) : undefined;
  const upcoming = a.status === "booked" && a.cancellation !== null;
  const actions = upcoming
    ? `<div class="cv-manage">${a.canReschedule ? button({ label: "Move to another time", href: appointmentHref(ctx, a.id, "/reschedule"), variant: "secondary", icon: "refresh" }) : ""}${button({ label: "Cancel appointment", href: appointmentHref(ctx, a.id, "/cancel"), variant: "ghost" })}</div>`
    : "";
  const today = upcoming && a.cancellation
    ? a.cancellation.late
      ? notice({ tone: "warn", title: `Cancelling now carries a late fee of ${usd(a.cancellation.fee)}`, body: `<p>Free cancellation ended at ${esc(moment(a.cancellation.freeUntil))}.${a.canReschedule ? ` Moving it to another time is still free until ${esc(moment(a.rescheduleUntil ?? ""))}.` : ""}</p>` })
      : notice({ tone: "ok", title: `Free to cancel until ${moment(a.cancellation.freeUntil)}`, body: `<p>${a.cost.paidAtBooking > 0 ? `Cancel before then and the ${esc(usd(a.cost.paidAtBooking))} you paid is refunded in full.` : "Cancel before then and nothing is charged."} You can move it until ${esc(moment(a.rescheduleUntil ?? ""))}.</p>` })
    : a.status === "booked" && !upcoming
      ? notice({ tone: "info", title: "This appointment has started or passed", body: "<p>It can no longer be moved or cancelled online.</p>" })
      : "";
  const join = upcoming && a.visitType === "video" ? `<div class="cv-join">${icon("video")}<div><strong>Join the video visit</strong><span>The button opens here ten minutes before ${esc(a.time)} on ${esc(date(a.date, "short"))}. Be in ${esc(a.joiningFrom ?? "a city we serve")} at the time.</span></div><span class="btn btn--secondary btn--sm is-waiting" aria-disabled="true">Not open yet</span></div>` : "";
  const head = `<header class="cv-appt-head">${avatar(a.clinicianName, a.clinicianId, "cv-avatar cv-avatar--lg")}<div><p class="cv-appt__top">${badge(s.label, s.tone)}<span class="cv-code">${esc(a.id)}</span></p><h2 class="cv-appt-head__title">${esc(d.typeName)} with ${p ? `<a href="${esc(providerHref(ctx, p.id))}">${esc(titled(p))}</a>` : esc(a.clinicianName)}</h2>
<p class="cv-appt__meta">${icon("calendar", "icon icon--sm")}<span>${esc(whenFull(a.date, a.time))} to ${esc(a.endTime)}</span></p>${actions}</div></header>`;
  const details = panel({
    title: "Details",
    body: `<dl class="definitions"><div><dt>Patient</dt><dd>${esc(a.patientName)}${a.patientId ? "" : " (you)"}</dd></div><div><dt>Clinician</dt><dd>${p ? `${esc(titled(p))}, ${esc(SPECIALTY[p.specialty].label.toLowerCase())}` : esc(a.clinicianName)}</dd></div><div><dt>Kind of visit</dt><dd>${esc(d.typeName)}, ${a.minutes} minutes</dd></div><div><dt>${a.visitType === "video" ? "How" : "Where"}</dt><dd>${a.visitType === "video" ? `Video visit, joining from ${esc(a.joiningFrom ?? "")}` : clinic ? `<a class="link" href="${esc(clinicHref(ctx, clinic.id))}">${esc(clinic.name)}</a>, ${esc(clinic.address)}` : esc(a.clinicName ?? "")}</dd></div><div><dt>Booked</dt><dd>${esc(date(a.bookedAt.slice(0, 10)))}</dd></div></dl>`,
  });
  return `${d.flash ?? ""}${head}${today}${join}<div class="cv-appt-grid">${details}${money(a, d.typeName, d.paidWith)}</div><p class="cv-muted cv-appt-help"><a class="link" href="${esc(helpHref(ctx, "cancellations"))}">Cancelling an appointment</a> · <a class="link" href="${esc(helpHref(ctx, "rescheduling"))}">Moving an appointment</a> · <a class="link" href="${esc(helpHref(ctx, "missed-appointments"))}">Missed appointments</a></p>`;
}

export interface RescheduleData {
  appointment: AppointmentView;
  provider: ProviderDetail;
  typeName: string;
  facts: SiteFacts;
  slots: readonly SlotView[] | null;
  diaryProblem?: string | undefined;
  week: Week;
  error?: string | undefined;
}

/** Moving an appointment: the same clinician's free times for the same kind of visit, a week at a time, each a button of one form. */
export function reschedulePage(ctx: PageCtx, d: RescheduleData): Html {
  const a = d.appointment;
  const policy = d.facts.policy;
  const rule = notice({ tone: "info", title: `Appointments can be moved until ${policy.rescheduleHours} hours before they start`, body: `<p>This one can be moved until ${esc(moment(a.rescheduleUntil ?? ""))}. Moving is free, even inside the ${policy.cancelFreeHours} hours in which cancelling carries a fee. It keeps ${esc(titled(d.provider))}, the kind of visit (${esc(d.typeName.toLowerCase())}) and how it is held (${esc(VISIT[a.visitType].short)}). To change any of those, cancel and book again.</p>` });
  const now = `<div class="cv-moving"><div><p class="eyebrow">Now</p><p class="cv-moving__when">${esc(whenFull(a.date, a.time))}</p><p class="cv-muted">${esc(a.visitType === "video" ? "Video visit" : (a.clinicName ?? ""))}</p></div>${icon("arrow-right")}<div><p class="eyebrow">Move to</p><p class="cv-moving__when cv-muted">Choose a time below</p></div></div>`;
  const grid = d.slots === null
    ? notice({ tone: "warn", title: "The diary did not load", body: `<p>${esc(d.diaryProblem ?? "")}</p><p>${button({ label: "Try again", href: appointmentHref(ctx, a.id, `/reschedule?week=${d.week.start}`), variant: "secondary", size: "sm", icon: "refresh" })}</p>` })
    : `<form method="post" action="${esc(appointmentHref(ctx, a.id, "/reschedule"))}">${weekGrid({
        week: d.week,
        today: d.facts.clock.today,
        slots: d.slots,
        label: `Free times with ${d.provider.name}`,
        hrefFor: (monday) => appointmentHref(ctx, a.id, `/reschedule?week=${monday}`),
        slot: (s) => `<button class="cv-time" type="submit" name="slot" value="${esc(`${s.date}T${s.time}`)}" data-date="${esc(s.date)}" data-time="${esc(s.time)}" aria-label="${esc(`Move to ${date(s.date, "short")} at ${s.time}`)}">${esc(s.time)}</button>`,
      })}<p class="cv-times__note">${icon("info", "icon icon--sm")}<span>Choosing a time moves the appointment straight away. Nothing is charged or refunded.</span></p></form>`;
  return `${d.error ? notice({ tone: "error", title: "The appointment was not moved", body: `<p>${esc(d.error)}</p>` }) : ""}${rule}${panel({ title: `${d.typeName} with ${titled(d.provider)}`, body: `${now}${grid}` })}<p><a class="link" href="${esc(appointmentHref(ctx, a.id))}">Keep the appointment as it is</a></p>`;
}

export interface CancelData {
  appointment: AppointmentView;
  provider: ProviderDetail | null;
  typeName: string;
  methods: readonly PaymentMethod[];
  paidWith: string | null;
  facts: SiteFacts;
  error?: string | undefined;
  chosen?: string | undefined;
}

/** Cancelling: whether it is free or carries the late fee, said before anything is done; a fee is accepted by its own tick, with the card it goes on. */
export function cancelPage(ctx: PageCtx, d: CancelData): Html {
  const a = d.appointment;
  const c = a.cancellation;
  if (!c) return notice({ tone: "info", title: "There is nothing to cancel", body: "<p>This appointment is not booked, or has already started.</p>" });
  const what = `<div class="cv-cancel__what">${avatar(a.clinicianName, a.clinicianId, "cv-avatar cv-avatar--md")}<div><p class="cv-visit__name">${esc(d.typeName)} with ${esc(d.provider ? titled(d.provider) : a.clinicianName)}</p><p class="cv-muted">${esc(whenFull(a.date, a.time))} · ${esc(a.patientName)}</p></div></div>`;
  let outcome: Html;
  let accept = "";
  let pay = "";
  if (!c.late) {
    outcome = notice({ tone: "ok", title: "Cancelling now is free", body: `<p>${a.cost.paidAtBooking > 0 ? `The ${esc(usd(c.refund))} you paid is refunded in full${d.paidWith ? ` to ${esc(d.paidWith)}` : ""}.` : "Nothing is charged."} Free cancellation ends at ${esc(moment(c.freeUntil))}.</p>` });
  } else if (c.charge > 0) {
    outcome = `<div class="notice notice--warn cv-fee" role="status">${icon("alert")}<div class="notice__body"><p class="notice__title">Cancelling now carries a late cancellation fee of ${esc(usd(c.fee))}</p><p>Free cancellation ended at ${esc(moment(c.freeUntil))}, ${d.facts.policy.cancelFreeHours} hours before the appointment. The fee is charged to the card below when you cancel.${a.canReschedule ? ` Moving the appointment instead is free.` : ""}</p></div></div>`;
    pay = panel({ title: "The fee is charged to", intro: d.methods.length ? "The card on file is the first card saved on your account. Choose another if you prefer." : "There is no card on your account: enter one for the fee.", body: paymentChoices(d.methods, d.chosen, { firstBadge: "Card on file", newDetail: "Used for this fee only; it is not saved." }) });
    accept = `<label class="check cv-accept"><input type="checkbox" name="acceptFee" value="true" required><span class="check__body"><span class="check__label">I accept the late cancellation fee of ${esc(usd(c.fee))}</span><span class="check__detail">It is charged when I cancel, and is not refunded.</span></span></label>`;
  } else {
    outcome = `<div class="notice notice--warn cv-fee" role="status">${icon("alert")}<div class="notice__body"><p class="notice__title">Cancelling now carries a late cancellation fee of ${esc(usd(c.fee))}</p><p>Free cancellation ended at ${esc(moment(c.freeUntil))}. The fee is kept from the ${esc(usd(a.cost.paidAtBooking))} you paid${c.refund > 0 ? `, and ${esc(usd(c.refund))} is refunded${d.paidWith ? ` to ${esc(d.paidWith)}` : ""}` : ""}. Nothing more is charged.</p></div></div>`;
    accept = `<label class="check cv-accept"><input type="checkbox" name="acceptFee" value="true" required><span class="check__body"><span class="check__label">I accept the late cancellation fee of ${esc(usd(c.fee))}</span><span class="check__detail">It is kept from what I paid when booking.</span></span></label>`;
  }
  const lines = a.cost.paidAtBooking > 0
    ? priceBreakdown({ lines: [{ label: "Paid when booked", amount: a.cost.paidAtBooking }, ...(c.fee > 0 ? [{ label: "Late cancellation fee, kept", amount: -c.fee, kind: "fee" as const }] : [])], total: { label: "Refunded if you cancel now", amount: c.refund } })
    : priceBreakdown({ lines: c.charge > 0 ? [{ label: "Late cancellation fee", amount: c.charge, kind: "fee" as const }] : [], total: { label: "Charged if you cancel now", amount: c.charge } });
  return `${d.error ? notice({ tone: "error", title: "The appointment was not cancelled", body: `<p>${esc(d.error)}</p>` }) : ""}
${panel({ title: "The appointment", body: what })}${outcome}
<form class="cv-cancel" method="post" action="${esc(appointmentHref(ctx, a.id, "/cancel"))}">${panel({ title: "What cancelling now comes to", body: lines })}${pay}${accept}
<div class="cv-flow-actions">${button({ label: c.late ? `Cancel and accept the ${usd(c.fee)} fee` : "Cancel appointment", size: "lg" })}<a class="link" href="${esc(appointmentHref(ctx, a.id))}">Keep the appointment</a></div>
<p class="cv-muted">A cancelled appointment cannot be brought back: you would book again. <a class="link" href="${esc(helpHref(ctx, "cancellations"))}">Cancelling an appointment</a></p></form>`;
}
