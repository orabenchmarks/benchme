import { CARE_SPECIALTIES, CARE_WEEKDAYS, type CareAppointmentTypeId, type CareParking, type CareService, type CareSpecialty, type CareVisitType, type CareWeek, type CareWeekday } from "@benchme/scenarios";
import { attrs, button, date, esc, href, icon, money, query, type Html, type PageCtx } from "@benchme/site-ui";
import type { PersonView } from "../services/patients.js";

/** The words, links and small assemblies the pages share. Labels are registries: a specialty or a service added is an entry added. */

export const SPECIALTY: Readonly<Record<CareSpecialty, { label: string; icon: string; line: string; also: readonly string[] }>> = {
  "family-medicine": { label: "Family medicine", icon: "stethoscope", line: "A regular clinician for adults and families", also: ["family", "gp", "general practice", "primary care", "family doctor", "doctor"] },
  paediatrics: { label: "Paediatrics", icon: "child", line: "Clinicians who see patients under 18", also: ["pediatrics", "children", "child", "kids", "paediatrician", "pediatrician"] },
  dermatology: { label: "Dermatology", icon: "drop", line: "Skin, hair and nail clinics, by referral", also: ["skin", "dermatologist"] },
  physiotherapy: { label: "Physiotherapy", icon: "motion", line: "Movement, joints and recovery", also: ["physio", "physical therapy", "physiotherapist"] },
  cardiology: { label: "Cardiology", icon: "pulse", line: "Heart clinics, by referral", also: ["heart", "cardiologist"] },
  "mental-health": { label: "Mental health", icon: "talk", line: "Therapists and counsellors, many by video", also: ["therapy", "therapist", "counselling", "counseling", "psychology"] },
  "womens-health": { label: "Women's health", icon: "bloom", line: "Routine, maternity and midlife care", also: ["women", "womens health", "gynaecology", "gynecology", "midwife"] },
};
export const specialtyLabel = (s: CareSpecialty): string => SPECIALTY[s].label;

/** The specialty a person meant by what they typed ("skin", "family doctor"), or null: then it is a name. */
export function specialtyNamed(text: string): CareSpecialty | null {
  const wanted = text.trim().toLowerCase().replace(/[’']/g, "");
  if (!wanted) return null;
  return CARE_SPECIALTIES.find((s) => s === wanted || SPECIALTY[s].label.toLowerCase().replace(/'/g, "") === wanted || SPECIALTY[s].also.includes(wanted)) ?? null;
}

export const VISIT: Readonly<Record<CareVisitType, { label: string; short: string; icon: string }>> = {
  "in-person": { label: "In person", short: "in person", icon: "clinic" },
  video: { label: "Video visit", short: "by video", icon: "video" },
};

export const TYPE_ICON: Readonly<Record<CareAppointmentTypeId, string>> = { "new-patient": "user", "follow-up": "refresh", "annual-check": "shield", vaccination: "syringe", "video-consult": "video" };

export const SERVICE: Readonly<Record<CareService, { label: string; icon: string }>> = {
  "blood-tests": { label: "Blood tests", icon: "drop" },
  "x-ray": { label: "X-ray", icon: "sparkle" },
  ultrasound: { label: "Ultrasound", icon: "wifi" },
  ecg: { label: "ECG", icon: "pulse" },
  vaccinations: { label: "Vaccinations", icon: "syringe" },
  "physiotherapy-gym": { label: "Physiotherapy gym", icon: "dumbbell" },
  "minor-procedures": { label: "Minor procedures room", icon: "door" },
};

export const PARKING: Readonly<Record<CareParking, string>> = { none: "No parking at the clinic", street: "Street parking nearby", "on-site-free": "Free parking on site", "on-site-paid": "Paid parking on site" };

export const WEEKDAY: Readonly<Record<CareWeekday, { short: string; long: string }>> = {
  mon: { short: "Mon", long: "Monday" },
  tue: { short: "Tue", long: "Tuesday" },
  wed: { short: "Wed", long: "Wednesday" },
  thu: { short: "Thu", long: "Thursday" },
  fri: { short: "Fri", long: "Friday" },
  sat: { short: "Sat", long: "Saturday" },
  sun: { short: "Sun", long: "Sunday" },
};

export const COVERAGE: Readonly<Record<"in-network" | "out-of-network" | "self-pay", { label: string; tone: "ok" | "warn" | "neutral" }>> = {
  "in-network": { label: "In network", tone: "ok" },
  "out-of-network": { label: "Out of network", tone: "warn" },
  "self-pay": { label: "Self-pay", tone: "neutral" },
};

/** "Dr Gideon Hawthorne" for a doctor, the plain name for anyone else: how a patient would say it. */
export const titled = (c: { name: string; credentials: string }): string => (/^(MD|DO|PhD|PsyD)$/.test(c.credentials) ? `Dr ${c.name}` : c.name);

/** "0 to 17", "18 and over", "all ages". */
export function agesSeen(sees: { minAge: number; maxAge: number | null }): string {
  if (sees.maxAge === null) return sees.minAge === 0 ? "All ages" : `Ages ${sees.minAge} and over`;
  return sees.minAge === 0 ? `Under ${sees.maxAge + 1}` : `Ages ${sees.minAge} to ${sees.maxAge}`;
}

/** "Tue 9 Mar, 09:20": a date and a time as every page writes them. Times are on the 24-hour clock, as the diary keeps them. */
export const when = (isoDate: string, time: string): string => `${date(isoDate, "short")}, ${time}`;
export const whenFull = (isoDate: string, time: string): string => `${date(isoDate, "full")} at ${time}`;

/** A moment the rules gave as an ISO string ("until when is cancelling free"), on the site's one clock. */
export function moment(iso: string): string {
  const [day, time] = [iso.slice(0, 10), iso.slice(11, 16)];
  return `${time} on ${date(day, "short")}`;
}

export const usd = (amount: number): string => money(amount, { cents: true });

export function hoursLine(week: CareWeek): { day: string; hours: string }[] {
  return CARE_WEEKDAYS.map((d) => ({ day: WEEKDAY[d].long, hours: week[d] ? `${week[d]!.open} to ${week[d]!.close}` : "Closed" }));
}

/** The opening hours as a compact table. */
export function hoursTable(week: CareWeek, todayIso?: string): Html {
  const today = todayIso ? CARE_WEEKDAYS[(new Date(`${todayIso}T00:00:00Z`).getUTCDay() + 6) % 7] : undefined;
  return `<table class="cv-hours"><tbody>${CARE_WEEKDAYS.map((d) => `<tr${d === today ? ' class="is-today"' : ""}><th scope="row">${WEEKDAY[d].long}${d === today ? " <span>today</span>" : ""}</th><td>${week[d] ? `${week[d]!.open} – ${week[d]!.close}` : "Closed"}</td></tr>`).join("")}</tbody></table>`;
}

/** A sentence from a rule's message: a capital first, a full stop last. */
export const sentence = (message: string): string => `${message[0]?.toUpperCase() ?? ""}${message.slice(1)}${/[.!?]$/.test(message) ? "" : "."}`;
/** The dates a rule's message carries, written as the pages write dates. */
export const dated = (message: string): string => message.replace(/\d{4}-\d{2}-\d{2}/g, (iso) => date(iso));

export const findHref = (ctx: PageCtx, params: Record<string, string | number | boolean | undefined> = {}): string => href(ctx.prefix, `/find${query(params)}`);
export const providerHref = (ctx: PageCtx, id: string, params: Record<string, string | number | undefined> = {}): string => href(ctx.prefix, `/clinicians/${encodeURIComponent(id)}${query(params)}`);
export const clinicHref = (ctx: PageCtx, id: string): string => href(ctx.prefix, `/clinics/${encodeURIComponent(id)}`);
export const appointmentHref = (ctx: PageCtx, id: string, rest = ""): string => href(ctx.prefix, `/appointments/${encodeURIComponent(id)}${rest}`);
export const helpHref = (ctx: PageCtx, id = ""): string => href(ctx.prefix, id ? `/help/${encodeURIComponent(id)}` : "/help");

/** How a person on an account is named in a list of who a visit is for: "Me (Birgit)", "Vera, 11". */
export function personLabel(p: PersonView): string {
  const first = p.name.split(" ")[0] ?? p.name;
  return p.relation === "self" ? `Me (${first})` : `${first}${p.age !== null ? `, ${p.age}` : ""}`;
}

/** The age groups a visitor can look for when nobody is signed in: a clinician is asked whether they see someone of that age. */
export const AGE_GROUPS: Readonly<Record<string, { label: string; sees: string; age: number }>> = {
  child: { label: "A child under 13", sees: "children under 13", age: 6 },
  teen: { label: "A teenager, 13 to 17", sees: "teenagers", age: 15 },
  adult: { label: "An adult", sees: "adults", age: 40 },
  senior: { label: "An adult over 65", sees: "adults over 65", age: 70 },
};

/** Who a search is for, read from the address: one of the account's people (by "self" or a dependant's id) or an age group. */
export interface Who {
  value: string;
  /** As a chip says it: "you", "Vera", "a child under 13". */
  label: string;
  /** Whom a clinician must see: "patients your age", "patients Vera's age", "children under 13". */
  sees: string;
  age: number;
  /** The dependant, when the search is for one of the account's children. */
  patientId: string | null;
}
export function whoOf(value: string | undefined, people: readonly PersonView[], adultAge: number): Who | null {
  if (!value) return null;
  const person = people.find((p) => (p.relation === "self" ? value === "self" : p.id === value));
  if (person) {
    const first = person.name.split(" ")[0] ?? person.name;
    return person.relation === "self" ? { value, label: "you", sees: "patients your age", age: person.age ?? adultAge, patientId: null } : { value, label: first, sees: `patients ${first}'s age`, age: person.age ?? 0, patientId: person.id };
  }
  const group = AGE_GROUPS[value];
  return group ? { value, label: group.label.toLowerCase(), sees: group.sees, age: group.age, patientId: null } : null;
}

type SelectOption = { value: string; label: string };
const options = (items: readonly SelectOption[], chosen: string | undefined): string => items.map((o) => `<option${attrs({ value: o.value, selected: o.value === (chosen ?? "") })}>${esc(o.label)}</option>`).join("");

/** The options of "who is the visit for": the account's people when someone is signed in, then the age groups. */
export function whoOptions(people: readonly PersonView[]): SelectOption[] {
  return [{ value: "", label: "Anyone" }, ...people.map((p) => ({ value: p.relation === "self" ? "self" : (p.id as string), label: personLabel(p) })), ...Object.entries(AGE_GROUPS).map(([value, g]) => ({ value, label: g.label }))];
}

export interface Looking {
  q?: string | undefined;
  city?: string | undefined;
  visitType?: string | undefined;
  for?: string | undefined;
}

/**
 * The find-care search: what or who, where, how, for whom. One GET form of native controls in the kit's search-bar
 * markup, so it posts with scripts off; the specialties are a datalist under the first box, which also takes a name.
 */
export function findCareBar(ctx: PageCtx, the: { cities: readonly string[]; people: readonly PersonView[]; looking?: Looking; compact?: boolean; submit?: string }): Html {
  const v = the.looking ?? {};
  const field = (iconName: string, label: string, control: Html) => `<div class="search-bar__field">${icon(iconName, "icon search-bar__icon")}<label><span class="search-bar__label">${esc(label)}</span>${control}</label></div>`;
  return `<form class="search-bar cv-find${the.compact ? " search-bar--compact" : ""}" method="get" action="${esc(href(ctx.prefix, "/find"))}" role="search" aria-label="Find care">
${field("stethoscope", "Specialty or clinician", `<input${attrs({ type: "search", name: "q", value: v.q, placeholder: "Family medicine, a name…", list: "cv-specialties", autocomplete: "off" })}><datalist id="cv-specialties">${CARE_SPECIALTIES.map((s) => `<option value="${esc(SPECIALTY[s].label)}"></option>`).join("")}</datalist>`)}
${field("pin", "City", `<select name="city">${options([{ value: "", label: "Any city" }, ...the.cities.map((c) => ({ value: c, label: c }))], v.city)}</select>`)}
${field("video", "Visit", `<select name="visitType">${options([{ value: "", label: "In person or video" }, { value: "in-person", label: "In person" }, { value: "video", label: "Video visit" }], v.visitType)}</select>`)}
${field("users", "Who is it for", `<select name="for">${options(whoOptions(the.people), v.for)}</select>`)}
<div class="search-bar__submit">${button({ label: the.submit ?? "Find care", icon: "search", size: "lg" })}</div></form>`;
}

/** A page's plain opening: a small label, the title, a line. */
export function pageHead(o: { eyebrow?: string; title: string; text?: string; actions?: Html }): Html {
  return `<header class="container cv-page-head">${o.eyebrow ? `<p class="eyebrow">${esc(o.eyebrow)}</p>` : ""}<h1>${esc(o.title)}</h1>${o.text ? `<p class="cv-page-head__text">${esc(o.text)}</p>` : ""}${o.actions ? `<div class="cv-page-head__actions">${o.actions}</div>` : ""}</header>`;
}
