import { CARE_SPECIALTIES, CARE_WEEKDAYS, careRules, type CarePlan, type CareSpecialty, type CareVisitType, type CareWeekday } from "@benchme/scenarios";
import { appliedFilters, attrs, badge, button, emptyState, esc, href, icon, list, pager, plural, query, sortBar, type Html, type PageCtx, type PageSlice } from "@benchme/site-ui";
import type { ProviderSummary } from "../../services/catalog.js";
import type { PersonView } from "../../services/patients.js";
import { avatar } from "../art.js";
import { SPECIALTY, VISIT, WEEKDAY, agesSeen, clinicHref, findCareBar, providerHref, titled, when, whoOptions, type Who } from "../parts.js";

/** A search as the address carries it: every filter of the rail, the sort and the page. */
export interface Search {
  q?: string | undefined;
  specialty?: CareSpecialty | undefined;
  name?: string | undefined;
  city?: string | undefined;
  visitType?: CareVisitType | undefined;
  planId?: string | undefined;
  newPatients?: boolean | undefined;
  noReferral?: boolean | undefined;
  for?: string | undefined;
  language?: string | undefined;
  weekday?: CareWeekday | undefined;
  partOfDay?: careRules.CareDayPart | undefined;
  /** Only clinicians who hold sessions at this clinic: where a clinic's "book here" leads. */
  clinicId?: string | undefined;
  sort: careRules.CareProviderSort;
}

export interface FindData {
  search: Search;
  slice: PageSlice<ProviderSummary>;
  cities: readonly string[];
  languages: readonly string[];
  plans: readonly CarePlan[];
  people: readonly PersonView[];
  /** Who the search is for, when the address says. */
  who: Who | null;
  /** The signed-in account's plan, and the ids of the clinicians in its network: what a card's network badge reads. */
  myPlan: { id: string; name: string } | null;
  inMyNetwork: ReadonlySet<string>;
  /** The clinic the search is held to, by name. */
  clinic: { id: string; name: string } | null;
  /** Why the search could not be read as asked. */
  problem?: string | undefined;
}

const DAY_PART: Readonly<Record<careRules.CareDayPart, string>> = { morning: "Morning, before 12:00", afternoon: "Afternoon, 12:00 to 17:00", evening: "Evening, from 17:00" };
const SORTS = [
  { value: "name", label: "Name, A to Z" },
  { value: "earliest", label: "Soonest available" },
];

type Params = Record<string, string | number | boolean | undefined>;
const paramsOf = (s: Search): Params => ({ specialty: s.specialty, name: s.name, city: s.city, visitType: s.visitType, planId: s.planId, newPatients: s.newPatients, noReferral: s.noReferral, for: s.for, language: s.language, weekday: s.weekday, partOfDay: s.partOfDay, clinicId: s.clinicId, sort: s.sort === "name" ? undefined : s.sort });
const findUrl = (ctx: PageCtx, s: Search, change: Params = {}): string => href(ctx.prefix, `/find${query({ ...paramsOf(s), ...change })}`);

function card(ctx: PageCtx, c: ProviderSummary, d: FindData): Html {
  const s = d.search;
  const profile = providerHref(ctx, c.id, { for: d.who?.patientId ?? undefined });
  const network = s.planId
    ? badge(`In network: ${d.plans.find((p) => p.id === s.planId)?.name ?? "this plan"}`, "ok")
    : d.myPlan
      ? d.inMyNetwork.has(c.id)
        ? badge(`In network for ${d.myPlan.name}`, "ok")
        : badge(`Out of network for ${d.myPlan.name}`, "warn")
      : "";
  const where = c.clinics.length ? c.clinics.map((x) => `<a href="${esc(clinicHref(ctx, x.id))}">${esc(x.name.replace(/^Calvenor Health /, ""))}</a>`).join(", ") : "Video visits only";
  const slot = (visitType: CareVisitType): Html => {
    const next = c.nextAvailable[visitType];
    if (!c.visitTypes.includes(visitType)) return "";
    if (!next) return `<span class="cv-slot cv-slot--none">${icon(VISIT[visitType].icon, "icon icon--sm")}<span><small>${esc(VISIT[visitType].label)}</small>No free time in the next six weeks</span></span>`;
    return `<a class="cv-slot" href="${esc(providerHref(ctx, c.id, { visitType, week: next.date, for: d.who?.patientId ?? undefined }))}#times" data-date="${esc(next.date)}" data-time="${esc(next.time)}">${icon(VISIT[visitType].icon, "icon icon--sm")}<span><small>${esc(VISIT[visitType].label)}</small>${esc(when(next.date, next.time))}</span></a>`;
  };
  return `<article class="cv-doc" data-id="${esc(c.id)}"><a class="cv-doc__portrait" href="${esc(profile)}" tabindex="-1" aria-hidden="true">${avatar(c.name, c.id, "cv-avatar cv-avatar--lg")}</a>
<div class="cv-doc__body"><p class="cv-doc__eyebrow">${esc(SPECIALTY[c.specialty].label)} · ${esc(c.city)}</p><h3 class="cv-doc__name"><a href="${esc(profile)}">${esc(titled(c))}</a><span>${esc(c.credentials)}</span></h3>
<ul class="cv-doc__facts"><li>${icon("pin", "icon icon--sm")}<span>${where}${c.clinics.length ? ` <em>· ${esc(c.city)}</em>` : ""}</span></li><li>${icon("language", "icon icon--sm")}<span>${esc(list(c.languages))}</span></li><li>${icon("users", "icon icon--sm")}<span>${esc(agesSeen(c.sees))}</span></li></ul>
<p class="cv-doc__badges">${c.acceptingNewPatients ? badge("Taking new patients", "ok") : badge("Not taking new patients", "neutral")}${c.referralRequired ? badge("Referral needed", "highlight") : ""}${network}</p></div>
<div class="cv-doc__times"><p class="cv-doc__next">Next free time</p>${slot("in-person")}${slot("video")}${button({ label: "View profile and times", href: profile, variant: "secondary", size: "sm" })}</div></article>`;
}

const selectField = (name: string, label: string, items: readonly { value: string; label: string }[], chosen: string | undefined): Html =>
  `<label class="cv-filter-select"><span class="visually-hidden">${esc(label)}</span><select name="${esc(name)}">${items.map((o) => `<option${attrs({ value: o.value, selected: o.value === (chosen ?? "") })}>${esc(o.label)}</option>`).join("")}</select></label>`;
const radios = (name: string, items: readonly { value: string; label: string }[], chosen: string | undefined, cls = ""): Html =>
  `<div class="cv-radios ${cls}">${items.map((o) => `<label class="check"><input${attrs({ type: "radio", name, value: o.value, checked: o.value === (chosen ?? "") })}><span class="check__body"><span class="check__label">${esc(o.label)}</span></span></label>`).join("")}</div>`;
const toggle = (name: string, label: string, detail: string, checked: boolean | undefined): Html =>
  `<label class="check"><input${attrs({ type: "checkbox", name, value: "1", checked: checked ?? false })}><span class="check__body"><span class="check__label">${esc(label)}</span><span class="check__detail">${esc(detail)}</span></span></label>`;
const group = (legend: string, body: Html): Html => `<fieldset class="filter-group"><legend class="filter-group__legend">${esc(legend)}</legend>${body}</fieldset>`;

/** The filter rail: one GET form in the kit's own markup, so it applies itself with scripts on and has an Apply button without. */
function rail(ctx: PageCtx, d: FindData): Html {
  const s = d.search;
  const applied = [s.specialty, s.city, s.visitType, s.planId, s.newPatients, s.noReferral, s.for, s.language, s.weekday, s.partOfDay, s.name, s.clinicId].filter((v) => v !== undefined && v !== false).length;
  const hidden = [s.name ? `<input type="hidden" name="name" value="${esc(s.name)}">` : "", s.clinicId ? `<input type="hidden" name="clinicId" value="${esc(s.clinicId)}">` : "", s.sort !== "name" ? `<input type="hidden" name="sort" value="${esc(s.sort)}">` : ""].join("");
  const groups = [
    group("Specialty", radios("specialty", [{ value: "", label: "Any specialty" }, ...CARE_SPECIALTIES.map((x) => ({ value: x, label: SPECIALTY[x].label }))], s.specialty)),
    group("City", selectField("city", "City", [{ value: "", label: "Any city" }, ...d.cities.map((c) => ({ value: c, label: c }))], s.city)),
    group("Visit type", radios("visitType", [{ value: "", label: "Either" }, { value: "in-person", label: "In person" }, { value: "video", label: "Video" }], s.visitType, "cv-radios--row")),
    group("Insurance plan", `${selectField("planId", "Insurance plan", [{ value: "", label: "Any plan, or none" }, ...d.plans.map((p) => ({ value: p.id, label: p.name }))], s.planId)}<p class="cv-filter-note">Only clinicians in the plan's network.</p>`),
    group("New patients and referrals", `${toggle("newPatients", "Taking new patients", "Clinicians you have not seen before", s.newPatients)}${toggle("noReferral", "No referral needed", "Bookable without a referral on file", s.noReferral)}`),
    group("Who is the visit for", `${selectField("for", "Who is the visit for", whoOptions(d.people), s.for)}<p class="cv-filter-note">Only clinicians who see patients of that age.</p>`),
    group("Language", selectField("language", "Language", [{ value: "", label: "Any language" }, ...d.languages.map((l) => ({ value: l, label: l }))], s.language)),
    group("Day and time", `${selectField("weekday", "Day of the week", [{ value: "", label: "Any day" }, ...CARE_WEEKDAYS.map((w) => ({ value: w, label: WEEKDAY[w].long }))], s.weekday)}${radios("partOfDay", [{ value: "", label: "Any time of day" }, ...careRules.CARE_DAY_PARTS.map((p) => ({ value: p, label: DAY_PART[p] }))], s.partOfDay)}`),
  ];
  return `<aside class="filters" aria-label="Filters" data-ui="filters"><details class="filters__details" open><summary class="filters__summary">${icon("filter", "icon icon--sm")}<span>Filters</span>${applied ? `<span class="filters__count">${applied}</span>` : ""}</summary>
<form class="filters__form" method="get" action="${esc(href(ctx.prefix, "/find"))}" data-ui="live-filter">${hidden}${groups.join("")}
<div class="filters__actions"><button class="btn btn--primary btn--sm" type="submit">Apply filters</button><a class="link" href="${esc(href(ctx.prefix, "/find"))}">Clear all</a></div></form></details></aside>`;
}

/** The filters in force, each with the words a chip says and the address without it. */
function inForce(ctx: PageCtx, d: FindData): { label: string; removeHref: string }[] {
  const s = d.search;
  const without = (change: Params) => findUrl(ctx, s, change);
  return [
    ...(s.specialty ? [{ label: SPECIALTY[s.specialty].label, removeHref: without({ specialty: undefined }) }] : []),
    ...(s.name ? [{ label: `Name: ${s.name}`, removeHref: without({ name: undefined }) }] : []),
    ...(s.city ? [{ label: s.city, removeHref: without({ city: undefined }) }] : []),
    ...(s.clinicId ? [{ label: `At ${d.clinic?.name.replace(/^Calvenor Health /, "") ?? "one clinic"}`, removeHref: without({ clinicId: undefined }) }] : []),
    ...(s.visitType ? [{ label: VISIT[s.visitType].label, removeHref: without({ visitType: undefined }) }] : []),
    ...(s.planId ? [{ label: d.plans.find((p) => p.id === s.planId)?.name ?? s.planId, removeHref: without({ planId: undefined }) }] : []),
    ...(s.newPatients ? [{ label: "Taking new patients", removeHref: without({ newPatients: undefined }) }] : []),
    ...(s.noReferral ? [{ label: "No referral needed", removeHref: without({ noReferral: undefined }) }] : []),
    ...(s.for && d.who ? [{ label: `For ${d.who.label}`, removeHref: without({ for: undefined }) }] : []),
    ...(s.language ? [{ label: `Speaks ${s.language}`, removeHref: without({ language: undefined }) }] : []),
    ...(s.weekday ? [{ label: `${WEEKDAY[s.weekday].long}s`, removeHref: without({ weekday: undefined }) }] : []),
    ...(s.partOfDay ? [{ label: DAY_PART[s.partOfDay].split(",")[0] as string, removeHref: without({ partOfDay: undefined }) }] : []),
  ];
}

export function findTitle(s: Search): string {
  const what = s.specialty ? `${SPECIALTY[s.specialty].label} clinicians` : s.name ? `Clinicians named "${s.name}"` : "Clinicians";
  return `${what}${s.city ? ` in ${s.city}` : ""}${s.visitType === "video" ? " offering video visits" : ""}`;
}

export function findPage(ctx: PageCtx, d: FindData): Html {
  const s = d.search;
  const chips = inForce(ctx, d);
  const count = d.slice.total === 0 ? "No clinicians" : d.slice.pages > 1 ? `${d.slice.from}–${d.slice.to} of ${plural(d.slice.total, "clinician")}` : plural(d.slice.total, "clinician");
  const intro = d.who ? `Showing clinicians who see ${d.who.sees}.` : s.specialty ? `${SPECIALTY[s.specialty].line}.` : "Everyone who practises with us, with their next free time in person and by video.";
  const head = `<div class="cv-searchband"><div class="container">${findCareBar(ctx, { cities: d.cities, people: d.people, looking: { q: s.name ?? (s.specialty ? SPECIALTY[s.specialty].label : ""), city: s.city, visitType: s.visitType, for: s.for }, compact: true, submit: "Search" })}</div></div>
<header class="container listing__head"><h1 class="listing__title">${esc(findTitle(s))}</h1><p class="listing__intro">${esc(intro)}</p></header>`;
  const hidden: Record<string, string> = {};
  for (const [k, v] of Object.entries({ ...paramsOf(s), sort: undefined })) if (v !== undefined && v !== false && v !== "") hidden[k] = v === true ? "1" : String(v);
  const tryWithout = chips.slice(0, 4).map((c) => `<li><a class="link" href="${esc(c.removeHref)}">Without "${esc(c.label)}"</a></li>`).join("");
  const results = d.problem
    ? `<div class="notice notice--warn" role="status">${icon("alert")}<div class="notice__body"><p class="notice__title">We could not read that search</p><p>${esc(d.problem)}</p></div></div>`
    : d.slice.total === 0
      ? `${emptyState({ icon: "search", title: "No clinician matches all of that", text: chips.length ? `Nobody fits every filter at once: ${chips.map((c) => c.label.toLowerCase()).join(", ")}. Take one off and the list opens up.` : "No clinician fits that search. Try a specialty or part of a name.", action: button({ label: "Clear all filters", href: href(ctx.prefix, "/find"), variant: "secondary" }) })}${tryWithout ? `<div class="cv-try"><p>Try the same search:</p><ul>${tryWithout}</ul></div>` : ""}`
      : `<div class="results cv-docs">${d.slice.items.map((c) => card(ctx, c, d)).join("")}</div>${pager({ page: d.slice.page, pages: d.slice.pages, hrefFor: (n) => findUrl(ctx, s, { page: n > 1 ? n : undefined }), label: "Pages of clinicians" })}`;
  return `${head}<div class="container listing">${rail(ctx, d)}<div class="listing__main" data-live-region="results">${sortBar({ action: href(ctx.prefix, "/find"), count, name: "sort", options: SORTS, value: s.sort, hidden })}${appliedFilters(chips)}${results}</div></div>`;
}
