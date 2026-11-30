import { CARE_SPECIALTIES, CARE_VISIT_TYPES, type CarePharmacy, type CarePlan, type CareTopic } from "@benchme/scenarios";
import { articleLayout, button, esc, href, icon, list, notFound, type Html, type PageCtx } from "@benchme/site-ui";
import type { SiteFacts } from "../../services/catalog.js";
import { glyph } from "../art.js";
import { SPECIALTY, findHref, helpHref, hoursLine, usd } from "../parts.js";

/** The help centre's groups: which topic sits where. A topic the rows add and no group names is listed under "More". */
const GROUPS: readonly { title: string; icon: string; ids: readonly string[] }[] = [
  { title: "Booking", icon: "calendar", ids: ["new-patients", "booking-limits", "video-visits", "family-and-dependants"] },
  { title: "Changes and cancellations", icon: "refresh", ids: ["cancellations", "rescheduling", "missed-appointments"] },
  { title: "Costs and coverage", icon: "receipt", ids: ["insurance-and-costs", "referrals"] },
  { title: "Prescriptions", icon: "pill", ids: ["prescriptions-and-refills"] },
  { title: "About this site", icon: "info", ids: ["what-we-cannot-do"] },
];

/** The site's own pages beside the topics: what the footer and the cookie notice link to. */
export const POLICY_PAGES: Readonly<Record<string, { title: string; summary: string; body: readonly string[] }>> = {
  terms: {
    title: "Terms of use",
    summary: "What this site is for, and what booking through it means.",
    body: [
      "This site lets you find a Calvenor Health clinician, see what a visit will cost, book, move and cancel appointments, and ask for refills of prescriptions our clinicians wrote.",
      "An estimate shown before you book is the price you pay. A booking is made on the cancellation and rescheduling terms shown with it, which the help pages set out in full.",
      "The site does not give medical advice. It cannot tell you which clinician, test or treatment is right for you: a clinician can, at a visit.",
      "You may book for yourself and for children on your account. You may not book for another adult.",
    ],
  },
  privacy: {
    title: "Privacy and cookies",
    summary: "What we keep, and why.",
    body: [
      "We keep your account details, your appointments, your prescriptions and your refill requests so that you and the clinic can see them. We keep only the last four digits of a saved card and its expiry.",
      "A necessary cookie keeps you signed in, and another remembers your answer to the cookie notice. With your say-so we also count which pages are used, without recording who you are.",
      "We never show another adult's records to you, or yours to them. A child's records are shown to the parent or guardian whose account they are on.",
    ],
  },
  accessibility: {
    title: "Accessibility",
    summary: "Using this site, and getting into our clinics.",
    body: [
      "Every page works with a keyboard and a screen reader, and every booking can be made with scripts turned off.",
      "Each clinic's page says whether it is step-free from the street to every consulting room, and what parking it has.",
      "If you need help getting into a clinic that has steps at the entrance, call the clinic before your visit.",
    ],
  },
};

export type TopicSummary = Pick<CareTopic, "id" | "title" | "summary">;

const nav = (ctx: PageCtx, topics: readonly TopicSummary[]) => [{ label: "All help", href: helpHref(ctx) }, ...topics.map((t) => ({ label: t.title, href: helpHref(ctx, t.id) }))];

export function helpIndexPage(ctx: PageCtx, d: { topics: readonly TopicSummary[]; facts: SiteFacts }): Html {
  const named = new Set(GROUPS.flatMap((g) => g.ids));
  const groups = [...GROUPS.map((g) => ({ ...g, items: g.ids.flatMap((id) => d.topics.find((t) => t.id === id) ?? []) })), { title: "More", icon: "info", items: d.topics.filter((t) => !named.has(t.id)) }].filter((g) => g.items.length > 0);
  const cards = groups.map((g) => `<section class="cv-help-group"><h2>${glyph(g.icon)}<span>${esc(g.title)}</span></h2><ul>${g.items.map((t) => `<li><a href="${esc(helpHref(ctx, t.id))}"><strong>${esc(t.title)}</strong><span>${esc(t.summary)}</span>${icon("chevron-right", "icon icon--sm")}</a></li>`).join("")}</ul></section>`).join("");
  const p = d.facts.policy;
  const numbers = `<ul class="cv-numbers"><li><strong>${p.cancelFreeHours} h</strong><span>free cancellation before a visit</span></li><li><strong>${p.rescheduleHours} h</strong><span>until when a visit can be moved</span></li><li><strong>${usd(p.lateCancellationFee)}</strong><span>late cancellation fee</span></li><li><strong>${p.bookingWindowDays} days</strong><span>how far ahead you can book</span></li></ul>`;
  return `<header class="container cv-page-head cv-help-head"><p class="eyebrow">Help centre</p><h1>How can we help?</h1><p class="cv-page-head__text">Booking, changing and cancelling appointments, what visits cost, referrals and refills. For anything about your health, book a visit with a clinician.</p>${numbers}</header>
<div class="container cv-help-groups">${cards}</div>
<div class="container"><div class="cv-help-foot">${glyph("phone", "warm")}<div><h2>Need to talk to a clinic?</h2><p>Every clinic's phone number is on its page. For an emergency, call your local emergency number.</p></div>${button({ label: "Find a clinic", href: href(ctx.prefix, "/clinics"), variant: "secondary" })}</div></div>`;
}

export function helpTopicPage(ctx: PageCtx, d: { topic: Pick<CareTopic, "id" | "title" | "summary" | "body">; topics: readonly TopicSummary[] }): Html {
  const related = d.topics.filter((t) => t.id !== d.topic.id).slice(0, 3);
  const body = `${d.topic.body.map((para) => `<p>${esc(para)}</p>`).join("")}
<aside class="cv-related"><h2>Related</h2><ul>${related.map((t) => `<li><a href="${esc(helpHref(ctx, t.id))}">${esc(t.title)}</a><span>${esc(t.summary)}</span></li>`).join("")}</ul></aside>
<p class="cv-help-cta">${button({ label: "Find a clinician", href: findHref(ctx), variant: "secondary", size: "sm" })}</p>`;
  return articleLayout({ eyebrow: "Help centre", title: d.topic.title, intro: d.topic.summary, nav: nav(ctx, d.topics), current: helpHref(ctx, d.topic.id), body, navLabel: "Help topics" });
}

export function policyPage(ctx: PageCtx, d: { id: string; topics: readonly TopicSummary[] }): Html {
  const page = POLICY_PAGES[d.id] as (typeof POLICY_PAGES)[string];
  const items = [...nav(ctx, d.topics), ...Object.entries(POLICY_PAGES).map(([id, p]) => ({ label: p.title, href: helpHref(ctx, id) }))];
  return articleLayout({ eyebrow: "Policies", title: page.title, intro: page.summary, nav: items, current: helpHref(ctx, d.id), body: page.body.map((para) => `<p>${esc(para)}</p>`).join(""), navLabel: "Help and policies" });
}

/** The plans the site takes, each with its copays, and the self-pay prices for everyone else. */
export function insurancePage(ctx: PageCtx, d: { plans: readonly CarePlan[]; facts: SiteFacts }): Html {
  const types = d.facts.appointmentTypes;
  const price = (s: string, t: string) => d.facts.selfPay.find((x) => x.specialty === s && x.appointmentType === t)?.price;
  const plans = d.plans
    .map((p) => `<details class="cv-plan"><summary>${glyph("id-card", "plain")}<span class="cv-plan__text"><strong>${esc(p.name)}</strong>${esc(p.insurer)} · prescriptions ${esc(usd(p.prescriptionCopay))}${p.preventiveCovered ? " · check-ups and vaccinations covered in full" : ""}</span>${icon("chevron-down", "icon icon--sm")}</summary>
<div class="cv-table-wrap"><table class="cv-table"><thead><tr><th scope="col">Copay in network</th>${CARE_VISIT_TYPES.map((v) => `<th scope="col">${v === "video" ? "Video" : "In person"}</th>`).join("")}</tr></thead><tbody>${CARE_SPECIALTIES.map((s) => `<tr><th scope="row">${esc(SPECIALTY[s].label)}</th>${CARE_VISIT_TYPES.map((v) => `<td>${esc(usd(p.copays[s][v]))}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
<p class="cv-muted"><a class="link" href="${esc(findHref(ctx, { planId: p.id }))}">Clinicians in network for ${esc(p.name)}</a></p></details>`)
    .join("");
  const selfPay = `<div class="cv-table-wrap"><table class="cv-table cv-table--prices"><thead><tr><th scope="col">Specialty</th>${types.map((t) => `<th scope="col">${esc(t.name)}<small>${t.minutes} min</small></th>`).join("")}</tr></thead><tbody>${CARE_SPECIALTIES.map((s) => `<tr><th scope="row">${esc(SPECIALTY[s].label)}</th>${types.map((t) => { const v = price(s, t.id); return `<td>${v === undefined ? '<span class="cv-muted">–</span>' : esc(usd(v))}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div>`;
  return `<header class="container cv-page-head"><p class="eyebrow">Insurance and costs</p><h1>What a visit costs</h1><p class="cv-page-head__text">In network, you pay your plan's copay. Without insurance on file, or with a clinician outside your plan's network, you pay the self-pay price. You see the exact amount before you book.</p></header>
<div class="container cv-insurance"><section><h2 class="cv-h2">Plans we accept</h2><p class="cv-muted">Choose a plan for its copays. Your own plan and member ID are on your <a class="link" href="${esc(href(ctx.prefix, "/coverage"))}">coverage page</a>.</p><div class="cv-plans-acc">${plans}</div></section>
<section><h2 class="cv-h2">Self-pay prices</h2><p class="cv-muted">For visits without insurance, or out of network. A video visit is paid when you book, and a self-pay video visit is ${d.facts.policy.selfPayVideoDiscountPct}% less.</p>${selfPay}</section>
<section class="cv-insurance__notes"><h2 class="cv-h2">Good to know</h2><ul class="cv-rules"><li>${icon("check", "icon icon--sm")}<span>Insurance is added at a clinic's front desk, not online.</span></li><li>${icon("check", "icon icon--sm")}<span>Video visits are paid when you book; in-person visits are paid at the clinic.</span></li><li>${icon("check", "icon icon--sm")}<span>Refills are paid at the pharmacy: your plan's prescription copay in its network, the list price elsewhere.</span></li></ul><p><a class="link" href="${esc(helpHref(ctx, "insurance-and-costs"))}">Insurance and what a visit costs</a></p></section></div>`;
}

/** Every pharmacy a refill can be sent to, city by city, with its hours and the plans in whose network it is. */
export function pharmaciesPage(ctx: PageCtx, d: { pharmacies: readonly CarePharmacy[]; plans: readonly CarePlan[] }): Html {
  const cities = [...new Set(d.pharmacies.map((p) => p.city))];
  const planName = (id: string) => d.plans.find((p) => p.id === id)?.name ?? id;
  const card = (p: CarePharmacy): Html => {
    const hours = hoursLine(p.hours);
    const weekdays = hours.slice(0, 5).every((h) => h.hours === hours[0]?.hours) ? `Mon to Fri ${hours[0]?.hours}` : hours.slice(0, 5).map((h) => `${h.day.slice(0, 3)} ${h.hours}`).join(" · ");
    return `<article class="cv-pharmacy">${glyph("pill", "warm")}<div><h3>${esc(p.name)}</h3><p class="cv-muted">${esc(p.address)}, ${esc(p.neighbourhood)} · ${esc(p.phone)}</p><p class="cv-pharmacy__hours">${icon("clock", "icon icon--sm")}<span>${esc(weekdays)} · Sat ${esc(hours[5]?.hours ?? "")} · Sun ${esc(hours[6]?.hours ?? "")}</span></p><p class="cv-pharmacy__plans">${p.networks.length ? `In network: ${esc(list(p.networks.map(planName)))}` : "In no plan's network: list prices"}</p></div></article>`;
  };
  return `<header class="container cv-page-head"><p class="eyebrow">Pharmacies</p><h1>Where you can collect a refill</h1><p class="cv-page-head__text">Choose any of these when you request a refill. You pay the pharmacy when you collect.</p></header>
<div class="container cv-clinic-groups">${cities.map((city) => `<section class="cv-clinic-group"><h2>${esc(city)}</h2><div class="cv-pharmacies">${d.pharmacies.filter((p) => p.city === city).map(card).join("")}</div></section>`).join("")}</div>`;
}

export function notFoundPage(ctx: PageCtx, what = "That page"): Html {
  return notFound({
    title: `${what} is not here`,
    text: "It may have moved, or the address may be mistyped. These will get you somewhere.",
    actions: `${button({ label: "Find a clinician", href: findHref(ctx) })}${button({ label: "Our clinics", href: href(ctx.prefix, "/clinics"), variant: "secondary" })}${button({ label: "Help centre", href: helpHref(ctx), variant: "secondary" })}`,
  });
}

/** What sits beside the sign-in and sign-up cards on a wide screen. */
export function authAside(which: "signIn" | "signUp"): Html {
  const points = which === "signIn"
    ? ["Your appointments, to move or cancel", "Refills, sent to the pharmacy you choose", "Your children's care, from your account"]
    : ["See your copay before you book", "Book in person or by video", "Add your children under 18"];
  return `<div class="cv-auth-aside"><div class="cv-auth-aside__art">${glyph("calendar")}${glyph("video", "warm")}${glyph("pill")}</div><p class="eyebrow">Your Calvenor Health account</p><p class="cv-auth-aside__line">${which === "signIn" ? "Everything about your visits, in one place." : "One account for you and your family."}</p><ul>${points.map((p) => `<li>${icon("check", "icon icon--sm")}<span>${esc(p)}</span></li>`).join("")}</ul></div>`;
}
