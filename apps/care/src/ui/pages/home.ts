import { CARE_SPECIALTIES, type CareClinic, type CarePlan, type CareTopic } from "@benchme/scenarios";
import { button, esc, href, icon, list, plural, sectionHead, type Html, type PageCtx } from "@benchme/site-ui";
import type { AppointmentView } from "../../services/appointment-views.js";
import type { ProviderSummary, SiteFacts } from "../../services/catalog.js";
import type { PersonView } from "../../services/patients.js";
import type { PrescriptionView } from "../../services/prescriptions.js";
import { avatar, clinicFront, glyph, heroScene, videoScreen } from "../art.js";
import { SPECIALTY, appointmentHref, clinicHref, findCareBar, findHref, helpHref, titled, whenFull } from "../parts.js";

export interface HomeData {
  facts: SiteFacts;
  clinics: readonly CareClinic[];
  clinicians: readonly ProviderSummary[];
  plans: readonly CarePlan[];
  topics: readonly Pick<CareTopic, "id" | "title" | "summary">[];
  people: readonly PersonView[];
  /** The signed-in account's next appointments, soonest first, and the prescriptions it can refill today. */
  upcoming: readonly AppointmentView[];
  refillable: readonly PrescriptionView[];
  credentials: ReadonlyMap<string, string>;
  subscribed: boolean;
}

const topic = (d: HomeData, id: string) => d.topics.find((t) => t.id === id);

/** What a signed-in patient sees first: the next visit and what can be refilled, each one step from doing something about it. */
function yourCare(ctx: PageCtx, d: HomeData): Html {
  if (!ctx.user) return "";
  const first = ctx.user.name.split(" ")[0] ?? ctx.user.name;
  const next = d.upcoming[0];
  const visit = next
    ? `<a class="cv-today__card" href="${esc(appointmentHref(ctx, next.id))}">${avatar(next.clinicianName, next.clinicianId, "cv-avatar cv-avatar--md")}<span class="cv-today__body"><span class="cv-today__label">Your next appointment</span><strong>${esc(whenFull(next.date, next.time))}</strong>
<span>${esc(titled({ name: next.clinicianName, credentials: d.credentials.get(next.clinicianId) ?? "" }))} · ${esc(next.visitType === "video" ? "Video visit" : (next.clinicName ?? "In person"))}${next.patientId ? ` · for ${esc(next.patientName)}` : ""}</span>${d.upcoming.length > 1 ? `<span class="cv-today__more">and ${plural(d.upcoming.length - 1, "more")} booked</span>` : ""}</span>${icon("chevron-right")}</a>`
    : `<a class="cv-today__card" href="${esc(findHref(ctx))}">${glyph("calendar")}<span class="cv-today__body"><span class="cv-today__label">Your next appointment</span><strong>Nothing booked</strong><span>Find a time with a clinician</span></span>${icon("chevron-right")}</a>`;
  const rx = d.refillable[0];
  const refill = rx
    ? `<a class="cv-today__card" href="${esc(href(ctx.prefix, "/prescriptions"))}">${glyph("pill", "warm")}<span class="cv-today__body"><span class="cv-today__label">Refills</span><strong>${d.refillable.length === 1 ? `${esc(rx.medicationName)} can be refilled` : `${d.refillable.length} prescriptions can be refilled`}</strong><span>${d.refillable.length === 1 ? `${plural(rx.refillsLeft, "refill")} left${rx.patientId ? ` · for ${esc(rx.patientName)}` : ""}` : "Request them from your prescriptions"}</span></span>${icon("chevron-right")}</a>`
    : `<a class="cv-today__card" href="${esc(href(ctx.prefix, "/prescriptions"))}">${glyph("pill", "warm")}<span class="cv-today__body"><span class="cv-today__label">Refills</span><strong>Nothing to refill today</strong><span>See your prescriptions</span></span>${icon("chevron-right")}</a>`;
  return `<section class="cv-today" data-section="your-care" aria-label="Your care"><div class="container"><h2 class="cv-today__hello">Good to see you, ${esc(first)}.</h2><div class="cv-today__grid">${visit}${refill}</div></div></section>`;
}

export function homePage(ctx: PageCtx, d: HomeData): Html {
  const cities = [...new Set(d.clinics.map((c) => c.city))];
  const cancel = topic(d, "cancellations");
  const hero = `<section class="cv-hero${ctx.user ? " cv-hero--member" : ""}" data-section="hero"><div class="container cv-hero__inner"><div class="cv-hero__copy"><p class="eyebrow">${cities.length} cities · ${d.clinics.length} clinics · ${d.clinicians.length} clinicians</p>
<h1 class="cv-hero__title">Care that fits around <span>your day.</span></h1>
<p class="cv-hero__text">Find a clinician near you or by video, see what the visit will cost with your plan, and book it in a minute.</p>
<ul class="cv-hero__points"><li>${icon("check", "icon icon--sm")}In person or by video</li><li>${icon("check", "icon icon--sm")}Your cost before you book</li><li>${icon("check", "icon icon--sm")}Refills without a phone call</li></ul></div>
<div class="cv-hero__art" aria-hidden="true">${heroScene()}
<div class="cv-float cv-float--a">${glyph("video")}<span><strong>Video visit</strong>Join from home</span></div>
<div class="cv-float cv-float--b">${glyph("shield", "warm")}<span><strong>In network</strong>Copay shown up front</span></div>
<div class="cv-float cv-float--c">${glyph("pill")}<span><strong>Refill requested</strong>Collect at your pharmacy</span></div></div>
<div class="cv-hero__search">${findCareBar(ctx, { cities, people: d.people })}</div></div></section>`;

  const promises = `<section class="cv-promises" aria-label="How it works here"><div class="container"><ul>
<li>${glyph("receipt")}<span><strong>The cost, first</strong>Your copay or the self-pay price, before you confirm.</span></li>
<li>${glyph("video")}<span><strong>Video or in person</strong>Many clinicians offer both. You choose.</span></li>
<li>${glyph("calendar")}<span><strong>Change of plans?</strong>${esc(cancel ? `Cancelling is ${cancel.summary[0]?.toLowerCase()}${cancel.summary.slice(1)}` : "Move or cancel online.")}</span></li>
<li>${glyph("users")}<span><strong>One account, the family</strong>Book for your children from your own account.</span></li></ul></div></section>`;

  const bySpecialty = (s: string) => d.clinicians.filter((c) => c.specialty === s).length;
  const specialties = `<section class="section" data-section="specialties"><div class="container">${sectionHead({ eyebrow: "Specialties", title: "What do you need to see someone about?", intro: "Choose a specialty to see who is free, in person or by video.", link: { label: "All clinicians", href: findHref(ctx) } })}
<div class="cv-specialties">${CARE_SPECIALTIES.map((s) => `<a class="cv-specialty" href="${esc(findHref(ctx, { specialty: s }))}">${glyph(SPECIALTY[s].icon)}<span class="cv-specialty__name">${esc(SPECIALTY[s].label)}</span><span class="cv-specialty__line">${esc(SPECIALTY[s].line)}</span><span class="cv-specialty__count">${plural(bySpecialty(s), "clinician")}${icon("arrow-right", "icon icon--sm")}</span></a>`).join("")}
<a class="cv-specialty cv-specialty--all" href="${esc(findHref(ctx, { sort: "earliest" }))}">${glyph("clock", "warm")}<span class="cv-specialty__name">Soonest available</span><span class="cv-specialty__line">Every clinician, by their next free time</span><span class="cv-specialty__count">See times${icon("arrow-right", "icon icon--sm")}</span></a></div></div></section>`;

  const videoTopic = topic(d, "video-visits");
  const video = `<section class="section section--alt cv-video" data-section="video-visits"><div class="container cv-video__inner"><div class="cv-video__art">${videoScreen()}</div>
<div class="cv-video__copy"><p class="eyebrow">Video visits</p><h2>See a clinician from your sofa.</h2><p class="cv-video__lead">New-patient visits and video consults are held by video with the clinicians who offer it. Check-ups and vaccinations are in person.</p>
<ol class="cv-steps"><li><span>1</span><div><strong>Pick a clinician who offers video</strong>Filter by "Video visit" and choose a time.</div></li><li><span>2</span><div><strong>Tell us where you will be</strong>${esc(videoTopic ? `Video visits can be joined ${videoTopic.summary[0]?.toLowerCase()}${videoTopic.summary.slice(1)}` : "We ask which city you will join from.")}</div></li><li><span>3</span><div><strong>Pay when you book, join on the day</strong>The link is on your appointment, ten minutes before.</div></li></ol>
<div class="cv-video__actions">${button({ label: "Find a video visit", href: findHref(ctx, { visitType: "video", sort: "earliest" }), icon: "video" })}<a class="arrow-link" href="${esc(helpHref(ctx, "video-visits"))}"><span>How video visits work</span>${icon("arrow-right", "icon icon--sm")}</a></div></div></div></section>`;

  const cityCard = (city: string): Html => {
    const here = d.clinics.filter((c) => c.city === city);
    const main = here[0] as CareClinic;
    return `<article class="cv-city"><a class="cv-city__media" href="${esc(clinicHref(ctx, main.id))}" tabindex="-1" aria-hidden="true">${clinicFront(main.id, `Drawing of ${main.name}`, main.neighbourhood)}</a><div class="cv-city__body"><h3 class="cv-city__name">${esc(city)}</h3><p class="cv-city__meta">${plural(here.length, "clinic")} · ${plural(d.clinicians.filter((c) => c.city === city).length, "clinician")}</p>
<ul>${here.map((c) => `<li><a href="${esc(clinicHref(ctx, c.id))}">${esc(c.neighbourhood)}</a><span>${esc(c.address)}</span></li>`).join("")}</ul>
<a class="arrow-link" href="${esc(findHref(ctx, { city }))}"><span>Clinicians in ${esc(city)}</span>${icon("arrow-right", "icon icon--sm")}</a></div></article>`;
  };
  const clinics = `<section class="section" data-section="clinics"><div class="container">${sectionHead({ eyebrow: "Our clinics", title: "Close to home in six cities", intro: "Each city has a main clinic with tests and imaging on site, and smaller ones in the neighbourhoods.", link: { label: "All clinics and opening hours", href: href(ctx.prefix, "/clinics") } })}
<div class="cv-cities">${cities.map(cityCard).join("")}</div></div></section>`;

  const insurers = [...new Set(d.plans.map((p) => p.insurer))];
  const plans = `<section class="section cv-plans" data-section="plans"><div class="container cv-plans__inner"><div class="cv-plans__copy"><p class="eyebrow">Insurance</p><h2>Plans we accept</h2>
<p>We are in network with ${esc(list(insurers))}. In network you pay your plan's copay. Without insurance, or out of network, you pay the self-pay price on the clinician's profile.</p>
<div class="cv-plans__actions">${button({ label: "Copays and self-pay prices", href: href(ctx.prefix, "/insurance"), variant: "secondary" })}${ctx.user ? `<a class="arrow-link" href="${esc(href(ctx.prefix, "/coverage"))}"><span>Your coverage</span>${icon("arrow-right", "icon icon--sm")}</a>` : ""}</div></div>
<ul class="cv-plans__list">${d.plans.map((p) => `<li><a href="${esc(findHref(ctx, { planId: p.id }))}">${glyph("id-card", "plain")}<span class="cv-plans__text"><strong>${esc(p.name)}</strong>${esc(p.insurer)}${p.preventiveCovered ? " · check-ups covered in full" : ""}</span>${icon("chevron-right", "icon icon--sm")}</a></li>`).join("")}</ul></div></section>`;

  const wanted = ["new-patients", "cancellations", "referrals", "prescriptions-and-refills"];
  const help = `<section class="section section--alt" data-section="help"><div class="container">${sectionHead({ eyebrow: "Good to know", title: "Before your visit", link: { label: "Help centre", href: helpHref(ctx) } })}
<div class="cv-help-cards">${wanted
    .flatMap((id) => topic(d, id) ?? [])
    .map((t) => `<a class="cv-help-card" href="${esc(helpHref(ctx, t.id))}"><h3>${esc(t.title)}</h3><p>${esc(t.summary)}</p><span class="arrow-link"><span>Read</span>${icon("arrow-right", "icon icon--sm")}</span></a>`)
    .join("")}</div>${d.subscribed ? `<p class="notice notice--ok cv-subscribed" role="status" id="subscribed">${icon("check")}<span class="notice__body">Thank you. Clinic news will come to your inbox a few times a year.</span></p>` : ""}</div></section>`;

  return `${hero}${yourCare(ctx, d)}${promises}${specialties}${video}${clinics}${plans}${help}`;
}

/** Every clinic, city by city: where it is, when it is open, what it has. */
export function clinicsPage(ctx: PageCtx, d: { clinics: readonly CareClinic[]; clinicians: readonly ProviderSummary[] }): Html {
  const cities = [...new Set(d.clinics.map((c) => c.city))];
  const card = (c: CareClinic): Html => {
    const count = d.clinicians.filter((p) => p.clinics.some((x) => x.id === c.id)).length;
    const week = c.hours.mon ? `Mon to Fri ${c.hours.mon.open} – ${c.hours.mon.close}` : "";
    const weekend = [c.hours.sat ? `Sat ${c.hours.sat.open} – ${c.hours.sat.close}` : "", c.hours.sun ? `Sun ${c.hours.sun.open} – ${c.hours.sun.close}` : ""].filter(Boolean).join(" · ");
    return `<article class="cv-clinic-card"><a class="cv-clinic-card__media" href="${esc(clinicHref(ctx, c.id))}" tabindex="-1" aria-hidden="true">${clinicFront(c.id, `Drawing of ${c.name}`, c.neighbourhood)}</a><div class="cv-clinic-card__body"><h3><a href="${esc(clinicHref(ctx, c.id))}">${esc(c.name)}</a></h3>
<p class="cv-clinic-card__where">${icon("pin", "icon icon--sm")}<span>${esc(c.address)}, ${esc(c.neighbourhood)}</span></p><p class="cv-clinic-card__hours">${icon("clock", "icon icon--sm")}<span>${esc(week)}${weekend ? `<br>${esc(weekend)}` : ""}</span></p>
<p class="cv-clinic-card__foot"><span>${plural(count, "clinician")} · ${plural(c.services.length, "service")} on site${c.stepFree ? " · step-free" : ""}</span><a class="arrow-link" href="${esc(clinicHref(ctx, c.id))}"><span>Clinic details</span>${icon("arrow-right", "icon icon--sm")}</a></p></div></article>`;
  };
  return `<header class="container cv-page-head"><p class="eyebrow">Our clinics</p><h1>${d.clinics.length} clinics in ${cities.length} cities</h1><p class="cv-page-head__text">Every clinic takes booked appointments only. Choose a clinic for its address, opening hours, what it has on site and who practises there.</p>
<nav class="cv-jump" aria-label="Cities"><ul>${cities.map((c) => `<li><a href="#${esc(c.toLowerCase())}">${esc(c)}</a></li>`).join("")}</ul></nav></header>
<div class="container cv-clinic-groups">${cities
    .map((city) => {
      const here = d.clinics.filter((c) => c.city === city);
      return `<section id="${esc(city.toLowerCase())}" class="cv-clinic-group"><div class="cv-clinic-group__head"><h2>${esc(city)}</h2><p>${plural(here.length, "clinic")} · ${plural(d.clinicians.filter((p) => p.city === city).length, "clinician")}</p><a class="arrow-link" href="${esc(findHref(ctx, { city }))}"><span>Clinicians in ${esc(city)}</span>${icon("arrow-right", "icon icon--sm")}</a></div><div class="cv-clinic-cards">${here.map(card).join("")}</div></section>`;
    })
    .join("")}</div>`;
}

