import { CARE_WEEKDAYS, type CareAppointmentTypeId, type CareClinic, type CareVisitType } from "@benchme/scenarios";
import { attrs, badge, breadcrumb, button, date, esc, href, icon, list, notice, panel, plural, query, type Html, type PageCtx } from "@benchme/site-ui";
import type { PriceGuideLine } from "../../services/appointment-views.js";
import type { ProviderDetail, ProviderSummary, SiteFacts, SlotView } from "../../services/catalog.js";
import type { PersonView, ReferralView } from "../../services/patients.js";
import { avatar, clinicFront, glyph, mapBlock } from "../art.js";
import { COVERAGE, PARKING, SERVICE, SPECIALTY, TYPE_ICON, VISIT, WEEKDAY, agesSeen, clinicHref, findHref, helpHref, hoursTable, personLabel, providerHref, titled, usd } from "../parts.js";
import { weekGrid, type Week } from "../week.js";

export interface ProviderData {
  provider: ProviderDetail;
  facts: SiteFacts;
  /** What each appointment type costs this account (or anyone, self-pay), each way it is held. */
  guide: readonly PriceGuideLine[];
  /** The appointment type and the way it is held that the times shown are for. */
  chosen: { type: CareAppointmentTypeId; visitType: CareVisitType };
  people: readonly PersonView[];
  /** Who the visit is for: one of `people`, or nobody signed in. */
  patient: PersonView | null;
  /** Whether the clinician has seen that patient before; null when nobody is signed in. */
  established: boolean | null;
  /** The plan on the signed-in account, if any. */
  myPlan: { id: string; name: string } | null;
  /** The patient's referrals for this clinician's specialty. */
  referrals: readonly ReferralView[];
  /** The free starts for the chosen type; null when the diary did not load, with why. */
  slots: readonly SlotView[] | null;
  diaryProblem?: string | undefined;
  week: Week;
}

const patientParam = (p: PersonView | null): string | undefined => (p && p.id ? p.id : undefined);

/** Why a patient cannot book a type with this clinician yet, when the page can tell: the rules decide when it is asked for. */
function notYet(d: ProviderData, line: PriceGuideLine): string | null {
  const type = d.provider.appointmentTypes.find((t) => t.id === line.appointmentType);
  if (!type || d.established === null) return type?.firstVisit === "never" ? "For patients this clinician has seen before" : null;
  if (type.firstVisit === "never" && !d.established) return "After your first visit with this clinician";
  if (type.firstVisit === "required" && d.established) return "For a first visit only";
  return null;
}

/** The appointment types as choices, each with how long it is, how it is held and what it costs this account. */
function typeChoices(ctx: PageCtx, d: ProviderData): Html {
  const cards = d.guide
    .map((g) => {
      const on = g.appointmentType === d.chosen.type && g.visitType === d.chosen.visitType;
      const blocked = notYet(d, g);
      return `<div class="choice${blocked && d.established !== null ? " choice--disabled" : ""}"><label class="choice__card"><input${attrs({ type: "radio", name: "visit", value: `${g.appointmentType}~${g.visitType}`, checked: on, disabled: Boolean(blocked) && d.established !== null })}>
<span class="choice__body"><span class="choice__title">${esc(g.name)} <span class="cv-how">${icon(VISIT[g.visitType].icon, "icon icon--xs")}${esc(VISIT[g.visitType].label)}</span></span><span class="choice__detail">${g.minutes} minutes${blocked ? ` · ${esc(blocked)}` : ""}</span></span><span class="choice__aside">${esc(usd(g.total))}</span></label></div>`;
    })
    .join("");
  const who = d.people.length > 1 ? `<div class="field cv-for"><label class="field__label" for="f-for">Who is the visit for</label><select class="field__input field__select" id="f-for" name="for">${d.people.map((p) => `<option${attrs({ value: p.id ?? "self", selected: (d.patient?.id ?? null) === p.id })}>${esc(personLabel(p))}</option>`).join("")}</select></div>` : "";
  return `<form class="cv-choose" method="get" action="${esc(providerHref(ctx, d.provider.id))}" data-ui="auto-submit">${who}<fieldset class="choices"><legend class="choices__legend">Kind of visit</legend>${cards}</fieldset><button class="btn btn--secondary btn--sm cv-choose__go" type="submit">Show times</button></form>`;
}

/** The week of free times: one GET form to the review step, each start a button of it. */
function times(ctx: PageCtx, d: ProviderData): Html {
  const p = d.provider;
  const type = p.appointmentTypes.find((t) => t.id === d.chosen.type);
  const base = { visit: `${d.chosen.type}~${d.chosen.visitType}`, for: patientParam(d.patient) };
  if (d.slots === null) {
    return `${notice({ tone: "warn", title: "The diary did not load", body: `<p>${esc(d.diaryProblem ?? "Something went wrong reading this clinician's free times.")}</p><p>${button({ label: "Try again", href: `${providerHref(ctx, p.id, { ...base, week: d.week.start })}#times`, variant: "secondary", size: "sm", icon: "refresh" })}</p>` })}`;
  }
  const hidden = Object.entries({ clinicianId: p.id, appointmentType: d.chosen.type, visitType: d.chosen.visitType, patientId: patientParam(d.patient) })
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v as string)}">`)
    .join("");
  const joining =
    d.chosen.visitType === "video"
      ? `<div class="field cv-joining"><label class="field__label" for="f-joiningFrom">Where will ${d.patient && d.patient.relation === "child" ? esc(d.patient.name.split(" ")[0] ?? "the patient") : "you"} join from?</label><select class="field__input field__select" id="f-joiningFrom" name="joiningFrom" required><option value="">Choose a city</option>${d.facts.region.map((c) => `<option${attrs({ value: c, selected: c === p.city })}>${esc(c)}</option>`).join("")}<option value="Somewhere else">Somewhere else</option></select><p class="field__hint">Video visits can only be joined from the cities we serve.</p></div>`
      : "";
  const grid = weekGrid({
    week: d.week,
    today: d.facts.clock.today,
    slots: d.slots,
    label: `Free times with ${p.name}`,
    hrefFor: (monday) => providerHref(ctx, p.id, { ...base, week: monday }),
    slot: (s) => `<button class="cv-time" type="submit" name="slot" value="${esc(`${s.date}T${s.time}`)}" data-date="${esc(s.date)}" data-time="${esc(s.time)}" aria-label="${esc(`${date(s.date, "short")} at ${s.time}${s.clinicName ? `, ${s.clinicName}` : ", by video"}`)}">${esc(s.time)}</button>`,
  });
  const places = [...new Set(d.slots.filter((s) => s.date >= d.week.start && s.date <= (d.week.days[6] as string)).map((s) => s.clinicName ?? "By video"))];
  return `<form class="cv-times" method="get" action="${esc(href(ctx.prefix, "/book"))}">${hidden}${joining}${grid}
<p class="cv-times__note">${icon("info", "icon icon--sm")}<span>${type ? `${esc(type.name)}: ${type.minutes} minutes. ` : ""}${places.length ? `This week's times are ${esc(places.length === 1 && places[0] === "By video" ? "by video" : `at ${list(places)}`)}. ` : ""}Choose a time to see the cost and confirm.${ctx.user ? "" : " You will be asked to sign in first."}</span></p></form>`;
}

/** What the patient pays, for the kind of visit chosen and for the others: the plan's copay in network, the self-pay price otherwise. */
function costCard(ctx: PageCtx, d: ProviderData): Html {
  const chosen = d.guide.find((g) => g.appointmentType === d.chosen.type && g.visitType === d.chosen.visitType) ?? d.guide[0];
  if (!chosen) return "";
  const cover = COVERAGE[chosen.coverage];
  const whose = ctx.user ? (chosen.plan ? `With ${chosen.plan.name}` : "No insurance on file: self-pay prices") : "Self-pay prices. Sign in to see your copay";
  const lines = chosen.items.map((i) => `<div class="price-line${i.amount < 0 ? " price-line--discount" : ""}"><dt>${esc(i.label)}</dt><dd>${esc(usd(i.amount))}</dd></div>`).join("");
  const paid = chosen.dueNow > 0 ? `<div class="price-line price-line--due"><dt>Paid when you book</dt><dd>${esc(usd(chosen.dueNow))}</dd></div>` : `<div class="price-line price-line--due"><dt>Paid at the clinic</dt><dd>${esc(usd(chosen.dueAtVisit))}</dd></div>`;
  const others = d.guide
    .filter((g) => g !== chosen)
    .map((g) => `<li><span>${esc(g.name)}<small>${esc(VISIT[g.visitType].label)} · ${g.minutes} min</small></span><strong>${esc(usd(g.total))}</strong></li>`)
    .join("");
  return `<section class="cv-cost" aria-labelledby="cost-title"><header><h2 id="cost-title">What this visit costs${ctx.user ? " you" : ""}</h2>${badge(cover.label, cover.tone)}</header><p class="cv-cost__whose">${esc(whose)}</p>
<p class="cv-cost__what">${esc(chosen.name)} · ${esc(VISIT[chosen.visitType].label)}</p><dl class="price">${lines}<div class="price-line price-line--total"><dt>Your cost</dt><dd>${esc(usd(chosen.total))}</dd></div>${paid}</dl>
${others ? `<details class="cv-cost__others"><summary>Other kinds of visit with ${esc(d.provider.name.split(" ")[0] ?? "")}</summary><ul>${others}</ul></details>` : ""}
<p class="cv-cost__foot">${ctx.user ? "" : `<a class="link" href="${esc(href(ctx.prefix, `/login?next=${encodeURIComponent(ctx.path)}`))}">Sign in</a> for the price with your plan. `}The estimate on the next step is the price you pay. <a class="link" href="${esc(helpHref(ctx, "insurance-and-costs"))}">How costs work</a></p></section>`;
}

function referralNote(ctx: PageCtx, d: ProviderData): Html {
  const p = d.provider;
  if (!p.referralRequired) return "";
  const specialty = SPECIALTY[p.specialty].label.toLowerCase();
  const more = `<a class="link" href="${esc(helpHref(ctx, "referrals"))}">How referrals work</a>`;
  if (!ctx.user || !d.patient) return notice({ tone: "info", title: "A referral is needed", body: `<p>${esc(titled(p))} sees patients with a ${esc(specialty)} referral on file. ${more}</p>` });
  const who = d.patient.relation === "self" ? "you" : (d.patient.name.split(" ")[0] ?? d.patient.name);
  const inForce = d.referrals.filter((r) => r.inForce).sort((a, b) => b.expiresOn.localeCompare(a.expiresOn))[0];
  if (inForce) return notice({ tone: "ok", title: `Referral on file for ${who}`, body: `<p>It covers ${esc(specialty)} appointments on or before ${esc(date(inForce.expiresOn))}. ${more}</p>` });
  const last = [...d.referrals].sort((a, b) => b.expiresOn.localeCompare(a.expiresOn))[0];
  return notice({ tone: "warn", title: last ? `The referral on file for ${who} expired on ${date(last.expiresOn)}` : `No ${specialty} referral on file for ${who}`, body: `<p>${esc(titled(p))} can only be booked with a referral that is valid on the day of the appointment. ${more}</p>` });
}

export function providerPage(ctx: PageCtx, d: ProviderData): Html {
  const p = d.provider;
  const sp = SPECIALTY[p.specialty];
  const myPlan = d.myPlan;
  const network = myPlan ? (p.networks.includes(myPlan.id) ? badge(`In network for ${myPlan.name}`, "ok") : badge(`Out of network for ${myPlan.name}`, "warn")) : "";
  const head = `<div class="container">${breadcrumb([{ label: "Find care", href: findHref(ctx) }, { label: sp.label, href: findHref(ctx, { specialty: p.specialty }) }, { label: p.city, href: findHref(ctx, { specialty: p.specialty, city: p.city }) }, { label: p.name }])}
<header class="cv-profile__head">${avatar(p.name, p.id, "cv-avatar cv-avatar--xl")}<div><p class="eyebrow">${esc(sp.label)} · ${esc(p.city)}</p><h1 class="cv-profile__name">${esc(titled(p))}<span>${esc(p.credentials)}</span></h1>
<p class="cv-profile__badges">${p.acceptingNewPatients ? badge("Taking new patients", "ok") : badge("Not taking new patients", "neutral")}${p.referralRequired ? badge("Referral needed", "highlight") : ""}${network}</p>
<ul class="cv-profile__facts"><li>${icon("language", "icon icon--sm")}<span>Speaks ${esc(list(p.languages))}</span></li><li>${icon("users", "icon icon--sm")}<span>Sees ${esc(agesSeen(p.sees).toLowerCase())}</span></li><li>${icon(p.visitTypes.includes("video") ? "video" : "clinic", "icon icon--sm")}<span>${esc(p.visitTypes.length === 2 ? "In person and by video" : p.visitTypes[0] === "video" ? "By video only" : "In person only")}</span></li></ul></div></header></div>`;

  const seen = d.established === null ? "" : d.established ? `<p class="cv-seen">${icon("check", "icon icon--sm")}${d.patient?.relation === "child" ? `${esc(d.patient.name.split(" ")[0] ?? "")} has` : "You have"} seen ${esc(titled(p))} before.</p>` : `<p class="cv-seen cv-seen--new">${icon("info", "icon icon--sm")}A first visit with ${esc(titled(p))} is a new-patient visit. <a class="link" href="${esc(helpHref(ctx, "new-patients"))}">Why</a></p>`;
  const closed = !p.acceptingNewPatients && d.established === false ? notice({ tone: "warn", title: `${titled(p)} is not taking new patients`, body: `<p>Only patients they have already seen can book. <a class="link" href="${esc(findHref(ctx, { specialty: p.specialty, city: p.city, newPatients: true }))}">See ${esc(sp.label.toLowerCase())} clinicians in ${esc(p.city)} who are</a>.</p>` }) : "";
  const book = `<section class="panel cv-book" id="times"><header class="panel__head"><h2 class="panel__title">Book a visit</h2></header><div class="panel__body">${seen}${closed}${referralNote(ctx, d)}${typeChoices(ctx, d)}${times(ctx, d)}</div></section>`;

  const byDay = CARE_WEEKDAYS.map((w) => ({ w, sessions: p.sessions.filter((s) => s.weekday === w) })).filter((x) => x.sessions.length > 0);
  const clinicName = (id: string | null) => p.clinics.find((c) => c.id === id);
  const sessions = `<table class="cv-sessions"><thead><tr><th scope="col">Day</th><th scope="col">Hours</th><th scope="col">Where</th></tr></thead><tbody>${byDay
    .map(({ w, sessions: ss }) => ss.map((s, i) => `<tr>${i === 0 ? `<th scope="row" rowspan="${ss.length}">${WEEKDAY[w].long}</th>` : ""}<td>${esc(s.start)} – ${esc(s.end)}</td><td>${s.clinicId ? `<a class="link" href="${esc(clinicHref(ctx, s.clinicId))}">${esc(clinicName(s.clinicId)?.name ?? s.clinicId)}</a>` : `<span class="cv-how">${icon("video", "icon icon--xs")}Video visits</span>`}</td></tr>`).join(""))
    .join("")}</tbody></table>${p.daysOff.length ? `<p class="cv-muted">Away on ${esc(list(p.daysOff.map((x) => date(x, "short"))))}.</p>` : ""}`;
  const about = panel({ title: `About ${titled(p)}`, body: `<p class="cv-bio">${esc(p.bio)}</p><ul class="cv-about__facts"><li><strong>Specialty</strong><span>${esc(sp.label)}</span></li><li><strong>Languages</strong><span>${esc(list(p.languages))}</span></li><li><strong>Patients seen</strong><span>${esc(agesSeen(p.sees))}</span></li><li><strong>New patients</strong><span>${p.acceptingNewPatients ? "Yes, taking new patients" : "Existing patients only"}</span></li><li><strong>Referral</strong><span>${p.referralRequired ? "Needed to book" : "Not needed"}</span></li></ul>` });
  const whereWhen = panel({ title: "Where and when", intro: "The sessions of a usual week. Free times within them are above.", body: sessions });

  const plans = `<section class="cv-side"><h2>Plans accepted</h2>${p.plans.length ? `<ul class="cv-plan-list">${p.plans.map((x) => `<li>${icon("check", "icon icon--sm")}<span>${esc(x.name)}${myPlan?.id === x.id ? " <em>your plan</em>" : ""}</span></li>`).join("")}</ul>` : `<p class="cv-muted">Not in any plan's network: self-pay only.</p>`}<p class="cv-muted">With any other plan, or none, visits are at the self-pay price.</p></section>`;
  const clinics = p.clinics.length
    ? `<section class="cv-side"><h2>${p.clinics.length === 1 ? "Clinic" : "Clinics"}</h2>${p.clinics.map((c) => `<a class="cv-side__clinic" href="${esc(clinicHref(ctx, c.id))}">${glyph("clinic", "plain")}<span><strong>${esc(c.name)}</strong>${esc(c.address)}, ${esc(c.neighbourhood)}<small>${c.stepFree ? "Step-free" : "Steps at the entrance"} · ${esc(PARKING[c.parking])}</small></span></a>`).join("")}</section>`
    : "";
  return `${head}<div class="container cv-profile"><div class="cv-profile__main">${book}${about}${whereWhen}</div><aside class="cv-profile__rail">${costCard(ctx, d)}${plans}${clinics}</aside></div>`;
}

export interface ClinicData {
  clinic: CareClinic;
  clinicians: readonly ProviderSummary[];
  facts: SiteFacts;
}

export function clinicPage(ctx: PageCtx, d: ClinicData): Html {
  const c = d.clinic;
  const short = c.name.replace(/^Calvenor Health /, "");
  const head = `<div class="container">${breadcrumb([{ label: "Clinics", href: href(ctx.prefix, "/clinics") }, { label: c.city, href: href(ctx.prefix, `/clinics#${c.city.toLowerCase()}`) }, { label: short }])}
<header class="cv-clinic__head"><div class="cv-clinic__title"><p class="eyebrow">${esc(c.neighbourhood)} · ${esc(c.city)}</p><h1>${esc(c.name)}</h1><p class="cv-clinic__about">${esc(c.about)}</p>
<ul class="cv-profile__facts"><li>${icon("pin", "icon icon--sm")}<span>${esc(c.address)}, ${esc(c.neighbourhood)}, ${esc(c.city)}</span></li><li>${icon("phone", "icon icon--sm")}<span>${esc(c.phone)}</span></li><li>${icon("accessible", "icon icon--sm")}<span>${c.stepFree ? "Step-free to every consulting room" : "Steps at the entrance"}</span></li><li>${icon("car", "icon icon--sm")}<span>${esc(PARKING[c.parking])}</span></li></ul>
<div class="cv-clinic__actions">${button({ label: `Book at ${short}`, href: `${href(ctx.prefix, "/find")}${query({ clinicId: c.id, sort: "earliest" })}`, icon: "calendar" })}</div></div>
<div class="cv-clinic__media">${clinicFront(c.id, `Drawing of ${c.name}`, c.neighbourhood)}</div></header></div>`;
  const services = `<section class="panel"><header class="panel__head"><h2 class="panel__title">On site</h2></header><div class="panel__body"><ul class="cv-services">${c.services.map((s) => `<li>${glyph(SERVICE[s].icon)}<span>${esc(SERVICE[s].label)}</span></li>`).join("")}</ul><p class="cv-muted">Tests and imaging are arranged by your clinician during a visit.</p></div></section>`;
  const hours = `<section class="panel"><header class="panel__head"><h2 class="panel__title">Opening hours</h2></header><div class="panel__body">${hoursTable(c.hours, d.facts.clock.today)}<p class="cv-muted">Booked appointments only. In an emergency, call your local emergency number.</p></div></section>`;
  const where = `<section class="panel cv-clinic__map"><header class="panel__head"><h2 class="panel__title">Finding us</h2></header><div class="panel__body">${mapBlock(c)}<p class="cv-muted">The drawing shows the neighbourhood, not exact distances. ${esc(PARKING[c.parking])}. ${c.stepFree ? "The entrance and every consulting room are step-free." : "There are steps at the entrance: call ahead if you need help getting in."}</p></div></section>`;
  const people = d.clinicians.length
    ? `<div class="cv-people">${d.clinicians
        .map((p) => `<a class="cv-person" href="${esc(providerHref(ctx, p.id))}">${avatar(p.name, p.id, "cv-avatar cv-avatar--md")}<span><strong>${esc(titled(p))}</strong>${esc(SPECIALTY[p.specialty].label)}<small>${p.acceptingNewPatients ? "Taking new patients" : "Existing patients only"}</small></span></a>`)
        .join("")}</div>`
    : `<p class="cv-muted">No clinician holds sessions here at the moment.</p>`;
  const specialties = [...new Set(d.clinicians.map((p) => p.specialty))];
  return `${head}<div class="container cv-clinic"><div class="cv-clinic__grid">${hours}${services}</div>${where}
<section class="cv-clinic__people"><div class="section-head"><div class="section-head__copy"><h2 class="section-head__title">Who practises here</h2><p class="section-head__intro">${plural(d.clinicians.length, "clinician")}${specialties.length ? ` in ${esc(list(specialties.map((s) => SPECIALTY[s].label.toLowerCase())))}` : ""}.</p></div><a class="arrow-link" href="${esc(`${href(ctx.prefix, "/find")}${query({ clinicId: c.id })}`)}"><span>See their free times</span>${icon("arrow-right", "icon icon--sm")}</a></div>${people}</section></div>`;
}

export { TYPE_ICON };
