import type { CareClinic, CareClinician, CareClock, CarePharmacy, CarePolicy, CareService, CareSpecialty, CareVisitType, CareWeekday } from "../types.js";
import { minutesOf } from "../clock.js";
import { nextAvailable, type CareOccupied, type CareSlot } from "./slots.js";

/**
 * Finding a clinician, a clinic or a pharmacy: every filter given must hold. The filters are a registry, one entry
 * per field of the query, so a filter added is an entry added and no search function grows a branch.
 */

export const CARE_PROVIDER_SORTS = ["name", "earliest"] as const;
export type CareProviderSort = (typeof CARE_PROVIDER_SORTS)[number];

/** The parts of a day a person looks for a session in: before noon, noon to five, from five on. */
export const CARE_DAY_PARTS = ["morning", "afternoon", "evening"] as const;
export type CareDayPart = (typeof CARE_DAY_PARTS)[number];
const DAY_PART_SPANS: Readonly<Record<CareDayPart, readonly [from: number, to: number]>> = { morning: [0, 12 * 60], afternoon: [12 * 60, 17 * 60], evening: [17 * 60, 24 * 60] };

export interface CareProviderQuery {
  city?: string;
  neighbourhood?: string;
  clinicId?: string;
  specialty?: CareSpecialty;
  language?: string;
  visitType?: CareVisitType;
  /** Only clinicians taking new patients. */
  acceptingNewPatients?: boolean;
  /** Only clinicians in this plan's network. */
  planId?: string;
  /** Only clinicians who can be booked without a referral. */
  noReferral?: boolean;
  /** Only clinicians who see a patient of this age. */
  seesAge?: number;
  /** Part of a name. */
  name?: string;
  /** Only clinicians with a free slot on or before this date. */
  availableBy?: string;
  /** Only clinicians who hold a session on this weekday (and, with `partOfDay` or `visitType`, one that is also that). */
  weekday?: CareWeekday;
  /** Only clinicians who hold a session that reaches into this part of the day. */
  partOfDay?: CareDayPart;
  sort?: CareProviderSort;
}

export interface CareProviderHit {
  clinician: CareClinician;
  /** The earliest free 20-minute start, in person and by video. */
  next: Record<CareVisitType, CareSlot | null>;
  /** Whether they are in the asked plan's network; null when no plan was asked about. */
  inNetwork: boolean | null;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
type Filter = (c: CareClinician, q: CareProviderQuery, clinics: ReadonlyMap<string, CareClinic>) => boolean;
const clinicsOf = (c: CareClinician, clinics: ReadonlyMap<string, CareClinic>): CareClinic[] => [...new Set(c.sessions.flatMap((s) => (s.clinicId ? [s.clinicId] : [])))].flatMap((id) => clinics.get(id) ?? []);

/** Whether one session of the clinician's week is on the weekday asked for, in the part of the day asked for and held the way asked for: whichever of the three the query names. */
const hasSession: Filter = (c, q) =>
  c.sessions.some((s) => {
    const span = q.partOfDay ? DAY_PART_SPANS[q.partOfDay] : null;
    return (!q.weekday || s.weekday === q.weekday) && (!span || (minutesOf(s.start) < span[1] && minutesOf(s.end) > span[0])) && (!q.visitType || s.visitType === q.visitType);
  });

const PROVIDER_FILTERS: { readonly [K in keyof CareProviderQuery]?: Filter } = {
  city: (c, q) => same(c.city, q.city as string),
  neighbourhood: (c, q, clinics) => clinicsOf(c, clinics).some((clinic) => same(clinic.neighbourhood, q.neighbourhood as string)),
  clinicId: (c, q) => c.sessions.some((s) => s.clinicId === q.clinicId),
  specialty: (c, q) => c.specialty === q.specialty,
  language: (c, q) => c.languages.some((l) => same(l, q.language as string)),
  visitType: (c, q) => c.visitTypes.includes(q.visitType as CareVisitType),
  acceptingNewPatients: (c, q) => !q.acceptingNewPatients || c.acceptingNewPatients,
  planId: (c, q) => c.networks.includes(q.planId as string),
  noReferral: (c, q) => !q.noReferral || !c.referralRequired,
  seesAge: (c, q) => (q.seesAge as number) >= c.sees.minAge && (c.sees.maxAge === null || (q.seesAge as number) <= c.sees.maxAge),
  name: (c, q) => c.name.toLowerCase().includes((q.name as string).trim().toLowerCase()),
  weekday: hasSession,
  partOfDay: hasSession,
};

/** Whether a clinician meets every filter of the query that is about the clinician alone (not their diary). */
export function matchesProvider(c: CareClinician, q: CareProviderQuery, clinics: ReadonlyMap<string, CareClinic>): boolean {
  return (Object.keys(PROVIDER_FILTERS) as (keyof CareProviderQuery)[]).every((field) => q[field] === undefined || q[field] === "" || (PROVIDER_FILTERS[field] as Filter)(c, q, clinics));
}

const earliestOf = (hit: CareProviderHit, visitType?: CareVisitType): string => {
  const slots = (visitType ? [hit.next[visitType]] : [hit.next["in-person"], hit.next.video]).filter((s): s is CareSlot => s !== null);
  // A clinician with nothing free sorts after every one with something.
  return slots.map((s) => `${s.date} ${s.time}`).sort()[0] ?? "9999";
};

/**
 * The clinicians that fit a query, each with their earliest free starts: by name, or the soonest first (in the way
 * asked for, when the query names a visit type). `slotMinutes` is the length the earliest starts are for.
 */
export function searchProviders(clinicians: readonly CareClinician[], clinics: readonly CareClinic[], q: CareProviderQuery, occupied: CareOccupied, clock: CareClock, policy: CarePolicy): CareProviderHit[] {
  const byId = new Map(clinics.map((c) => [c.id, c]));
  const hits = clinicians
    .filter((c) => matchesProvider(c, q, byId))
    .map((clinician): CareProviderHit => ({ clinician, next: nextAvailable(clinician, policy.slotMinutes, occupied, clock, policy), inNetwork: q.planId ? clinician.networks.includes(q.planId) : null }))
    .filter((hit) => !q.availableBy || earliestOf(hit, q.visitType).slice(0, 10) <= q.availableBy);
  const byName = (a: CareProviderHit, b: CareProviderHit) => a.clinician.name.localeCompare(b.clinician.name) || a.clinician.id.localeCompare(b.clinician.id);
  return q.sort === "earliest" ? hits.sort((a, b) => earliestOf(a, q.visitType).localeCompare(earliestOf(b, q.visitType)) || byName(a, b)) : hits.sort(byName);
}

export interface CareClinicQuery {
  city?: string;
  neighbourhood?: string;
  service?: CareService;
  /** Only clinics open on this weekday. */
  openOn?: CareWeekday;
  stepFree?: boolean;
}

export function searchClinics(clinics: readonly CareClinic[], q: CareClinicQuery): CareClinic[] {
  return clinics
    .filter((c) => (!q.city || same(c.city, q.city)) && (!q.neighbourhood || same(c.neighbourhood, q.neighbourhood)) && (!q.service || c.services.includes(q.service)) && (!q.openOn || c.hours[q.openOn] !== null) && (!q.stepFree || c.stepFree))
    .sort((a, b) => a.city.localeCompare(b.city) || a.name.localeCompare(b.name));
}

export interface CarePharmacyQuery {
  city?: string;
  neighbourhood?: string;
  /** Only pharmacies in this plan's network. */
  planId?: string;
  openOn?: CareWeekday;
}

export function searchPharmacies(pharmacies: readonly CarePharmacy[], q: CarePharmacyQuery): CarePharmacy[] {
  return pharmacies
    .filter((p) => (!q.city || same(p.city, q.city)) && (!q.neighbourhood || same(p.neighbourhood, q.neighbourhood)) && (!q.planId || p.networks.includes(q.planId)) && (!q.openOn || p.hours[q.openOn] !== null))
    .sort((a, b) => a.city.localeCompare(b.city) || a.name.localeCompare(b.name));
}
