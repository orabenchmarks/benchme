import { CARE_SPECIALTIES, CARE_VISIT_TYPES, type CarePharmacy } from "@benchme/scenarios";
import type { Account } from "@benchme/site-kit";
import { attrs, badge, button, date, definitions, emptyState, esc, field, href, icon, notice, panel, plural, type Html, type PageCtx, type Tone } from "@benchme/site-ui";
import type { SiteFacts } from "../../services/catalog.js";
import type { CoverageView, DependantView, PersonView, ReferralView } from "../../services/patients.js";
import type { PrescriptionView, RefillView } from "../../services/prescriptions.js";
import { avatar, glyph } from "../art.js";
import { SPECIALTY, dated, findHref, helpHref, personLabel, providerHref, sentence, usd } from "../parts.js";

const REFILL_STATUS: Readonly<Record<RefillView["status"], { label: string; tone: Tone }>> = { requested: { label: "Requested", tone: "accent" }, ready: { label: "Ready to collect", tone: "ok" }, collected: { label: "Collected", tone: "neutral" } };

export interface PrescriptionsData {
  facts: SiteFacts;
  people: readonly PersonView[];
  /** "", "self" or a dependant's id. */
  patient: string;
  prescriptions: readonly PrescriptionView[];
  refills: readonly RefillView[];
  pharmacies: readonly CarePharmacy[];
  /** What a refill would cost at each pharmacy, per prescription that can be refilled now. */
  costs: ReadonlyMap<string, ReadonlyMap<string, { amount: number; inNetwork: boolean }>>;
  /** The city whose pharmacies are listed first. */
  homeCity: string | null;
  /** A refill just requested, to say so at the top. */
  requested?: RefillView | undefined;
  /** A refusal of the last request, by the prescription it was for. */
  error?: { prescriptionId: string; message: string; retry: boolean } | undefined;
}

/** The pharmacy picker of one prescription's request form: the pharmacies, nearest city first, each with what the refill costs there. */
function pharmacyPicker(d: PrescriptionsData, rx: PrescriptionView): Html {
  const costs = d.costs.get(rx.id);
  const cities = [...new Set(d.pharmacies.map((p) => p.city))].sort((a, b) => (a === d.homeCity ? -1 : b === d.homeCity ? 1 : a.localeCompare(b)));
  const groups = cities
    .map((city) => `<optgroup label="${esc(city)}">${d.pharmacies.filter((p) => p.city === city).map((p) => {
      const cost = costs?.get(p.id);
      return `<option value="${esc(p.id)}">${esc(p.name)}${cost ? ` · ${esc(usd(cost.amount))}${cost.inNetwork ? " in network" : " list price"}` : ""}</option>`;
    }).join("")}</optgroup>`)
    .join("");
  return `<div class="field"><label class="field__label" for="f-pharmacy-${esc(rx.id)}">Collect from</label><select class="field__input field__select" id="f-pharmacy-${esc(rx.id)}" name="pharmacyId" required><option value="">Choose a pharmacy</option>${groups}</select><p class="field__hint">You pay the pharmacy when you collect: your plan's prescription copay in network, the list price anywhere else.</p></div>`;
}

function rxCard(ctx: PageCtx, d: PrescriptionsData, rx: PrescriptionView): Html {
  const open = rx.openRequestId ? d.refills.find((r) => r.id === rx.openRequestId) : undefined;
  const refusal = d.error?.prescriptionId === rx.id ? notice({ tone: d.error.retry ? "warn" : "error", title: d.error.retry ? "The pharmacy did not answer" : "The refill was not requested", body: `<p>${esc(d.error.message)}</p>` }) : "";
  let state: Html;
  if (rx.refill.allowed) {
    state = `<form class="cv-refill-form" method="post" action="${esc(href(ctx.prefix, `/prescriptions/${encodeURIComponent(rx.id)}/refill`))}"><p class="cv-rx__ok">${icon("check", "icon icon--sm")}<span>Can be refilled now</span></p>${pharmacyPicker(d, rx)}${button({ label: "Request refill", icon: "pill" })}</form>`;
  } else if (open) {
    state = `<div class="cv-rx__open">${badge(REFILL_STATUS[open.status].label, REFILL_STATUS[open.status].tone)}<p>Requested from <strong>${esc(open.pharmacyName)}</strong> on ${esc(date(open.requestedOn))}. Ready from ${esc(date(open.readyOn))}; ${esc(usd(open.estimatedCost))} at collection.</p></div>`;
  } else {
    const when = rx.refill.code === "TOO_EARLY" ? `<p class="cv-rx__when">${icon("calendar", "icon icon--sm")}<span>Can be requested from <strong>${esc(date(rx.refill.earliestOn))}</strong></span></p>` : "";
    state = `<div class="cv-rx__no"><p class="cv-rx__why">${icon("info", "icon icon--sm")}<span>${esc(sentence(dated(rx.refill.reason ?? "it cannot be refilled online")))}</span></p>${when}${rx.refill.code === "TOO_EARLY" ? "" : `<p class="cv-muted">${esc(sentence(dated(rx.refill.instead ?? "")))}${rx.refill.code && ["CONTROLLED_MEDICATION", "PRESCRIPTION_EXPIRED", "NO_REFILLS_LEFT"].includes(rx.refill.code) ? ` <a class="link" href="${esc(providerHref(ctx, rx.prescriberId))}">Book with ${esc(rx.prescriberName)}</a>` : ""}</p>`}</div>`;
  }
  return `<article class="cv-rx" id="${esc(rx.id)}"><div class="cv-rx__head">${glyph("pill", rx.refill.allowed ? "teal" : "plain")}<div><h3 class="cv-rx__name">${esc(rx.medicationName)} <span>${esc(rx.form)}</span></h3><p class="cv-muted">For ${esc(rx.patientName)} · prescribed by ${esc(rx.prescriberName)}${rx.controlled ? " · controlled medication" : ""}</p></div></div>
<dl class="cv-rx__facts"><div><dt>Refills left</dt><dd>${rx.refillsLeft}</dd></div><div><dt>Last filled</dt><dd>${esc(date(rx.lastFilledOn))}</dd></div><div><dt>Supply</dt><dd>${plural(rx.supplyDays, "day")}</dd></div><div><dt>Expires</dt><dd>${esc(date(rx.expiresOn))}</dd></div></dl>${refusal}<div class="cv-rx__state">${state}</div></article>`;
}

export function prescriptionsPage(ctx: PageCtx, d: PrescriptionsData): Html {
  const at = (patient: string) => href(ctx.prefix, `/prescriptions${patient ? `?patient=${encodeURIComponent(patient)}` : ""}`);
  const whose = d.people.length > 1
    ? `<nav class="cv-people-filter" aria-label="Whose prescriptions"><ul><li><a${attrs({ href: at(""), "aria-current": d.patient === "" ? "page" : undefined })}>Everyone</a></li>${d.people.map((p) => { const v = p.relation === "self" ? "self" : (p.id as string); return `<li><a${attrs({ href: at(v), "aria-current": d.patient === v ? "page" : undefined })}>${esc(personLabel(p))}</a></li>`; }).join("")}</ul></nav>`
    : "";
  const done = d.requested ? notice({ tone: "ok", title: `Refill of ${d.requested.medicationName} requested`, body: `<p>${esc(d.requested.pharmacyName)} will have it ready from ${esc(date(d.requested.readyOn))}. You pay ${esc(usd(d.requested.estimatedCost))} when you collect${d.requested.inNetwork ? ", your plan's copay" : ", the list price"}.</p>` }) : "";
  const list = d.prescriptions.length ? `<div class="cv-rxs">${d.prescriptions.map((rx) => rxCard(ctx, d, rx)).join("")}</div>` : emptyState({ icon: "pill", title: "No prescriptions on file", text: "Prescriptions written by Calvenor Health clinicians appear here, with refills you can request online.", action: button({ label: "Find a clinician", href: findHref(ctx), variant: "secondary" }) });
  const requests = d.refills.length
    ? `<section class="panel"><header class="panel__head"><h2 class="panel__title">Refill requests</h2></header><div class="panel__body"><div class="cv-table-wrap"><table class="cv-table"><thead><tr><th scope="col">Medication</th><th scope="col">Pharmacy</th><th scope="col">Requested</th><th scope="col">Ready from</th><th scope="col">At collection</th><th scope="col">Status</th></tr></thead><tbody>${d.refills
        .map((r) => `<tr><td><strong>${esc(r.medicationName)}</strong><small>${esc(r.patientName)}</small></td><td>${esc(r.pharmacyName)}</td><td>${esc(date(r.requestedOn, "short"))}</td><td>${esc(date(r.readyOn, "short"))}</td><td>${esc(usd(r.estimatedCost))}</td><td>${badge(REFILL_STATUS[r.status].label, REFILL_STATUS[r.status].tone)}</td></tr>`)
        .join("")}</tbody></table></div></div></section>`
    : "";
  const rule = Math.round(d.facts.policy.refillAfterFraction * 100);
  const about = `<p class="cv-muted cv-rx-rule">${icon("info", "icon icon--sm")}<span>A refill can be requested once ${rule}% of the last supply has been used. Controlled medications, expired prescriptions and those with no refills left need a visit with the prescriber. <a class="link" href="${esc(helpHref(ctx, "prescriptions-and-refills"))}">Prescriptions and refills</a></span></p>`;
  return `${done}${whose}${about}${list}${requests}`;
}

export interface CoverageData {
  coverage: CoverageView;
  referrals: readonly ReferralView[];
  facts: SiteFacts;
}

export function coveragePage(ctx: PageCtx, d: CoverageData): Html {
  const plan = d.coverage.plan;
  const card = plan
    ? `<div class="cv-member-card"><div class="cv-member-card__top"><span class="cv-member-card__insurer">${esc(plan.insurer)}</span>${icon("shield")}</div><p class="cv-member-card__plan">${esc(plan.name)}</p><dl><div><dt>Member ID</dt><dd>${esc(d.coverage.memberId ?? "Not on file")}</dd></div><div><dt>Prescriptions</dt><dd>${esc(usd(plan.prescriptionCopay))} copay</dd></div><div><dt>Preventive care</dt><dd>${plan.preventiveCovered ? "Covered in full" : "Copay applies"}</dd></div></dl></div>`
    : `<div class="cv-member-card cv-member-card--none"><p class="cv-member-card__plan">No insurance on file</p><p>Visits are at the self-pay price shown on each clinician's profile, and video visits paid when booking are a little less. Insurance is added at a clinic's front desk, not online.</p></div>`;
  const copays = plan
    ? panel({ title: "Your copays in network", intro: "What you pay for a visit with a clinician in your plan's network.", body: `<div class="cv-table-wrap"><table class="cv-table"><thead><tr><th scope="col">Specialty</th>${CARE_VISIT_TYPES.map((v) => `<th scope="col">${v === "video" ? "Video" : "In person"}</th>`).join("")}</tr></thead><tbody>${CARE_SPECIALTIES.map((s) => `<tr><th scope="row">${esc(SPECIALTY[s].label)}</th>${CARE_VISIT_TYPES.map((v) => `<td>${esc(usd(plan.copays[s][v]))}</td>`).join("")}</tr>`).join("")}</tbody></table></div><p class="cv-muted">${plan.preventiveCovered ? "Annual checks and vaccinations are covered in full in network. " : ""}Out of network, you pay the self-pay price. <a class="link" href="${esc(helpHref(ctx, "insurance-and-costs"))}">Insurance and what a visit costs</a></p>` })
    : "";
  const referrals = panel({
    title: "Referrals",
    intro: "Cardiology and dermatology need a referral on file, and so do some physiotherapists. A referral covers appointments on or before its expiry date.",
    body: d.referrals.length
      ? `<ul class="cv-referrals">${d.referrals
          .map((r) => `<li class="${r.inForce ? "is-live" : "is-old"}">${glyph("file", r.inForce ? "teal" : "plain")}<div><p class="cv-referrals__what"><strong>${esc(SPECIALTY[r.specialty].label)}</strong> for ${esc(r.patientName)} ${r.inForce ? badge("In force", "ok") : badge(r.expiresOn < d.facts.clock.today ? "Expired" : "Not yet in force", "warn")}</p><p class="cv-muted">Written on ${esc(date(r.issuedOn))}; ${r.expiresOn < d.facts.clock.today ? "expired" : "covers appointments up to"} ${esc(date(r.expiresOn))}.</p>${r.inForce ? `<a class="arrow-link" href="${esc(findHref(ctx, { specialty: r.specialty, for: r.patientId ?? "self" }))}"><span>Find a ${esc(SPECIALTY[r.specialty].label.toLowerCase())} clinician</span>${icon("arrow-right", "icon icon--sm")}</a>` : `<p class="cv-muted">A new one is written during a visit with a family medicine clinician${r.patientId ? " or a paediatrician" : ""}: it cannot be issued online.</p>`}</div></li>`)
          .join("")}</ul>`
      : `<p class="cv-muted">No referrals on file.</p>`,
  });
  return `<div class="cv-coverage">${card}<div class="cv-coverage__aside"><p><strong>Changing your insurance?</strong> Bring the new card to any clinic's front desk. It cannot be changed online.</p><p><a class="link" href="${esc(href(ctx.prefix, "/insurance"))}">Plans we accept</a></p></div></div>${copays}${referrals}`;
}

export interface FamilyData {
  facts: SiteFacts;
  dependants: readonly DependantView[];
  holder: PersonView | null;
  added?: string | undefined;
  removed?: string | undefined;
  error?: string | undefined;
  /** What the add form was filled with when it was refused. */
  form?: { name?: string | undefined; birthDate?: string | undefined };
}

export function familyPage(ctx: PageCtx, d: FamilyData): Html {
  const adult = d.facts.policy.adultAge;
  const flash = d.added ? notice({ tone: "ok", title: `${d.added} has been added`, body: "<p>You can now book appointments and request refills for them.</p>" }) : d.removed ? notice({ tone: "ok", title: `${d.removed} has been removed from your account`, body: "<p>Their past appointments stay in your history.</p>" }) : "";
  const people = d.dependants.length
    ? `<ul class="cv-family">${d.holder ? `<li>${avatar(d.holder.name, `person ${d.holder.name}`, "cv-avatar cv-avatar--md")}<div><strong>${esc(d.holder.name)}</strong><span>Account holder${d.holder.age !== null ? ` · ${d.holder.age}` : ""}</span></div></li>` : ""}${d.dependants
        .map((c) => `<li>${avatar(c.name, c.id, "cv-avatar cv-avatar--md")}<div><strong>${esc(c.name)}</strong><span>Child · ${c.age} · born ${esc(date(c.birthDate))}</span></div><div class="cv-family__actions">${button({ label: "Book for them", href: findHref(ctx, { for: c.id }), variant: "secondary", size: "sm" })}<form method="post" action="${esc(href(ctx.prefix, `/family/${encodeURIComponent(c.id)}/remove`))}"><button class="btn btn--ghost btn--sm" type="submit" aria-label="Remove ${esc(c.name)}">Remove</button></form></div></li>`)
        .join("")}</ul>`
    : emptyState({ icon: "users", title: "No children on your account", text: `Add a child under ${adult} to book their appointments and request their refills from your account.` });
  const add = panel({
    title: "Add a child",
    intro: `Children under ${adult} can be added to a parent's or guardian's account.`,
    body: `<form class="form form--grid" method="post" action="${esc(href(ctx.prefix, "/family"))}">${field({ label: "Child's full name", name: "name", value: d.form?.name, autocomplete: "off", required: true, width: "half" })}${field({ label: "Date of birth", name: "birthDate", type: "date", value: d.form?.birthDate, required: true, width: "half", max: d.facts.clock.today })}<div>${button({ label: "Add child", icon: "plus" })}</div></form>`,
  });
  const rules = `<ul class="cv-rules"><li>${icon("check", "icon icon--sm")}<span>Only children under ${adult} can be added. Every adult has an account of their own: we cannot show you another adult's appointments, prescriptions or records.</span></li><li>${icon("check", "icon icon--sm")}<span>A child with upcoming appointments cannot be removed until those are cancelled.</span></li><li>${icon("check", "icon icon--sm")}<span>Each child is a patient of their own: their appointments count separately from yours. <a class="link" href="${esc(helpHref(ctx, "family-and-dependants"))}">Booking for your family</a></span></li></ul>`;
  return `${flash}${d.error ? notice({ tone: "error", title: "That could not be done", body: `<p>${esc(d.error)}</p>` }) : ""}${people}${add}${rules}`;
}

export function profilePage(ctx: PageCtx, d: { account: Account; token: { value: string | null; uses: string[] } | null }): Html {
  const a = d.account;
  const rows = [
    { label: "Name", value: a.name },
    { label: "Email", value: a.email },
    { label: "Phone", value: a.phone ?? "Not given" },
    { label: "Date of birth", value: a.birthDate ? date(a.birthDate) : "Not given" },
    { label: "Address", value: a.address ? `${a.address.line1}, ${a.address.city} ${a.address.postcode}` : "Not given" },
  ];
  const token = d.token
    ? panel({
        title: "API access",
        intro: `A token signs requests in as you: send it as "Authorization: Bearer <token>" ${d.token.uses.join(", or ")}.`,
        body: `<p class="cv-token">${d.token.value ? `<code>${esc(d.token.value)}</code>` : "No token yet."}</p><form method="post" action="${esc(href(ctx.prefix, "/account/token"))}">${button({ label: d.token.value ? "Replace the token" : "Create a token", variant: "secondary", size: "sm" })}</form>`,
      })
    : "";
  return `<div class="cv-profile-card">${avatar(a.name, `person ${a.name}`, "cv-avatar cv-avatar--lg")}<div><p class="cv-visit__name">${esc(a.name)}</p><p class="cv-muted">${esc(a.email)}</p></div></div>${panel({ title: "Your details", intro: "To change your details, ask at any clinic's front desk.", body: definitions(rows) })}${token}`;
}
