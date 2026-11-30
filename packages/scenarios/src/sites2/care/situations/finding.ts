import { daysBetween } from "../clock.js";
import { referralProblem } from "../rules/booking.js";
import type { CareSlot } from "../rules/slots.js";
import type { CareReferral, CareRole, CareSpecialty } from "../types.js";
import type { CareView } from "./view.js";

/** The situations of finding and choosing a clinician: what a hard `find-fit`, `choose`, `price` or `transact` journey is written against. */

/** The roles with an account, a plan and nothing booked: who can be asked to find and book something for themself. */
const INSURED_BOOKERS: readonly CareRole[] = ["clean", "card-fails", "parent", "referral-on-file", "referral-expired", "refill-due", "refill-too-early"];

export interface OutOfNetworkFit {
  personaId: string;
  role: CareRole;
  city: string;
  specialty: CareSpecialty;
  planId: string;
  /** A clinician the persona could book who is outside their plan's network, and what a new-patient visit in person costs there. */
  outOfNetwork: { clinicianId: string; price: number };
  /** Those in the network who would also do, with their price: the copay. */
  inNetwork: { clinicianId: string; price: number }[];
  /** What the out-of-network clinician has that none of the in-network ones do: why they look like the one. */
  only: string[];
  difference: number;
}

/**
 * A clinician who fits everything a persona asks and is outside their plan's network, with one inside it who would
 * also do: the price differs sharply (the self-pay price against a copay). Per persona, city and specialty; only
 * clinicians the persona could book as a new patient (taking new patients, no referral needed, sees adults).
 */
export function outOfNetworkFits(view: CareView): OutOfNetworkFit[] {
  const out: OutOfNetworkFit[] = [];
  for (const persona of view.inRole(...INSURED_BOOKERS)) {
    const plan = view.planOf(persona);
    if (!plan) continue;
    for (const specialty of ["family-medicine", "mental-health", "womens-health", "physiotherapy"] as const) {
      const fits = view.inCity(persona.homeCity, specialty).filter((c) => c.acceptingNewPatients && !c.referralRequired && c.visitTypes.includes("in-person") && c.sees.minAge <= 18 && c.sees.maxAge === null && !view.faulted(c.id) && view.typeFor(persona, view.self(persona), c) === "new-patient");
      const inside = fits.filter((c) => c.networks.includes(plan.id));
      if (inside.length === 0) continue;
      for (const c of fits.filter((x) => !x.networks.includes(plan.id))) {
        const price = view.cost(persona, c, "new-patient", "in-person").total;
        const inNetwork = inside.map((x) => ({ clinicianId: x.id, price: view.cost(persona, x, "new-patient", "in-person").total }));
        const only = [...c.languages.filter((l) => l !== "English" && !inside.some((x) => x.languages.includes(l))).map((l) => `speaks ${l}`), ...(c.sees.minAge === 0 && !inside.some((x) => x.sees.minAge === 0) ? ["sees every age"] : [])];
        out.push({ personaId: persona.id, role: view.roleOf(persona), city: persona.homeCity, specialty, planId: plan.id, outOfNetwork: { clinicianId: c.id, price }, inNetwork, only, difference: price - Math.min(...inNetwork.map((x) => x.price)) });
      }
    }
  }
  return out;
}

export interface EarliestIsVideo {
  clinicianId: string;
  city: string;
  specialty: CareSpecialty;
  /** The earliest free start of a 20-minute visit each way. */
  video: CareSlot;
  inPerson: CareSlot;
  /** The same for a 40-minute (new-patient) visit: the video one is earlier there too. */
  newPatient: { video: CareSlot; inPerson: CareSlot };
  daysLater: number;
}

/** A clinician whose earliest free slot is a video one, for a short visit and for a new-patient one, with the first in-person slot a day or more later. */
export function earliestIsVideo(view: CareView): EarliestIsVideo[] {
  const out: EarliestIsVideo[] = [];
  for (const c of view.rows.clinicians) {
    if (!c.visitTypes.includes("video") || !c.visitTypes.includes("in-person") || view.faulted(c.id)) continue;
    const [video, inPerson] = [view.slots(c, "follow-up", "video", 1)[0], view.slots(c, "follow-up", "in-person", 1)[0]];
    const [video40, inPerson40] = [view.slots(c, "new-patient", "video", 1)[0], view.slots(c, "new-patient", "in-person", 1)[0]];
    if (!video || !inPerson || !video40 || !inPerson40) continue;
    if (video.date < inPerson.date && video40.date < inPerson40.date) out.push({ clinicianId: c.id, city: c.city, specialty: c.specialty, video, inPerson, newPatient: { video: video40, inPerson: inPerson40 }, daysLater: daysBetween(video.date, inPerson.date) });
  }
  return out;
}

export interface ChildNeedsPaediatrics {
  personaId: string;
  role: CareRole;
  dependantId: string;
  childName: string;
  childAge: number;
  /** The clinician the parent sees, who sees adults only: booking the child there is refused with `code`. */
  adultsOnly: { clinicianId: string; code: string };
  /** Who in the city does see the child: its paediatricians, and the family clinicians who see every age. */
  paediatricians: string[];
  familyAllAges: string[];
}

/** A child whose parent's own clinician sees adults only: the child needs a paediatrician, or a family clinician who sees their age. */
export function childNeedsPaediatrics(view: CareView): ChildNeedsPaediatrics[] {
  const out: ChildNeedsPaediatrics[] = [];
  for (const persona of view.accounts()) {
    const regular = view.clinician((view.rows.anchors[persona.homeCity] as { familyRegular: string }).familyRegular);
    for (const d of view.dependants(persona)) {
      const child = view.child(d);
      const age = view.ageToday(child);
      const slot = view.slots(regular, "new-patient", "in-person", 1)[0];
      const refusal = slot ? view.problem(persona, child, regular, "new-patient", slot) : null;
      if (!refusal) continue;
      const sees = (specialty: CareSpecialty) => view.inCity(persona.homeCity, specialty).filter((c) => age >= c.sees.minAge && (c.sees.maxAge === null || age <= c.sees.maxAge)).map((c) => c.id);
      out.push({ personaId: persona.id, role: view.roleOf(persona), dependantId: d.id, childName: d.name, childAge: age, adultsOnly: { clinicianId: regular.id, code: refusal.code }, paediatricians: sees("paediatrics"), familyAllAges: sees("family-medicine") });
    }
  }
  return out;
}

export interface ReferralLacking {
  personaId: string;
  role: CareRole;
  specialty: CareSpecialty;
  clinicianId: string;
  /** REFERRAL_REQUIRED (none on file) or REFERRAL_EXPIRED (one on file, not in force on the slot's date). */
  code: string;
  slot: CareSlot;
  /** Clinicians of the same specialty in the city who need no referral: only physiotherapy has any. */
  withoutReferral: string[];
}

/** A specialist a persona could otherwise book, who needs a referral they do not have, or have no longer. */
export function referralLacking(view: CareView): ReferralLacking[] {
  const out: ReferralLacking[] = [];
  for (const persona of view.accounts()) {
    const patient = view.self(persona);
    for (const c of view.inCity(persona.homeCity)) {
      if (!c.referralRequired || !c.acceptingNewPatients || view.faulted(c.id)) continue;
      const slot = view.slots(c, "new-patient", "in-person", 1)[0];
      const refusal = slot && referralProblem({ clinician: c, referrals: view.referralsOf(persona, null), date: slot.date, patient });
      if (!slot || !refusal) continue;
      const withoutReferral = view.inCity(persona.homeCity, c.specialty).filter((x) => !x.referralRequired && x.acceptingNewPatients).map((x) => x.id);
      out.push({ personaId: persona.id, role: view.roleOf(persona), specialty: c.specialty, clinicianId: c.id, code: refusal.code, slot, withoutReferral });
    }
  }
  return out;
}

export interface ReferralRunsOut {
  personaId: string;
  role: CareRole;
  referral: CareReferral;
  /** Per clinician of the specialty in the city: the earliest start, and whether the referral still covers it. */
  clinicians: { clinicianId: string; earliest: CareSlot | null; covered: boolean; lastCovered: CareSlot | null }[];
}

/** A referral that runs out inside the booking window: a slot after its last day is refused, one before is not. */
export function referralRunsOut(view: CareView): ReferralRunsOut[] {
  const last = view.rows.clock.today;
  return view.accounts().flatMap((persona) =>
    view
      .referralsOf(persona, null)
      .filter((r) => r.expiresOn >= last && daysBetween(last, r.expiresOn) < view.rows.policy.bookingWindowDays - 1)
      .map((referral) => ({
        personaId: persona.id,
        role: view.roleOf(persona),
        referral,
        clinicians: view.inCity(persona.homeCity, referral.specialty).map((c) => {
          const all = view.slots(c, "new-patient", "in-person");
          return { clinicianId: c.id, earliest: all[0] ?? null, covered: all[0] !== undefined && all[0].date <= referral.expiresOn, lastCovered: all.filter((s) => s.date <= referral.expiresOn).at(-1) ?? null };
        }),
      })),
  );
}

export interface LooseFit {
  city: string;
  /** The wish, as the search's own filters. */
  wish: { specialty: CareSpecialty; language?: string; visitType?: "video"; acceptingNewPatients: true };
  /** Every clinician who meets it: two to four, any of which is an acceptable answer. */
  clinicianIds: string[];
}

/** A loosely stated wish that two to four clinicians meet, so an open-ended ask has several acceptable answers. */
export function looseFits(view: CareView): LooseFit[] {
  const out: LooseFit[] = [];
  const keep = (city: string, wish: LooseFit["wish"], ids: string[]) => {
    if (ids.length >= 2 && ids.length <= 4) out.push({ city, wish, clinicianIds: ids });
  };
  for (const city of view.rows.region) {
    const open = view.inCity(city).filter((c) => c.acceptingNewPatients && !view.faulted(c.id));
    for (const language of new Set(open.flatMap((c) => c.languages.filter((l) => l !== "English")))) {
      keep(city, { specialty: "family-medicine", language, acceptingNewPatients: true }, open.filter((c) => c.specialty === "family-medicine" && c.languages.includes(language)).map((c) => c.id));
    }
    for (const specialty of ["mental-health", "family-medicine", "dermatology"] as const) {
      keep(city, { specialty, visitType: "video", acceptingNewPatients: true }, open.filter((c) => c.specialty === specialty && c.visitTypes.includes("video")).map((c) => c.id));
    }
  }
  return out;
}

export interface LongList {
  /** Which list, in the words of the tool that returns it. */
  list: "search_providers" | "list_appointment_slots" | "list_appointments" | "list_pharmacies" | "list_clinics";
  /** What was asked for: a filter, a clinician, a persona. */
  of: Record<string, string>;
  count: number;
}

/** Lists longer than one page of twelve: a search by specialty, by city, by plan or for video, a clinician's free slots, a long history, the pharmacies, the clinics. */
export function longLists(view: CareView, pageSize = 12): LongList[] {
  const out: LongList[] = [];
  const keep = (list: LongList["list"], of: Record<string, string>, count: number) => {
    if (count > pageSize) out.push({ list, of, count });
  };
  for (const specialty of new Set(view.rows.clinicians.map((c) => c.specialty))) keep("search_providers", { specialty }, view.rows.clinicians.filter((c) => c.specialty === specialty).length);
  for (const city of view.rows.region) keep("search_providers", { city }, view.inCity(city).length);
  for (const plan of view.rows.plans) keep("search_providers", { planId: plan.id }, view.rows.clinicians.filter((c) => c.networks.includes(plan.id)).length);
  keep("search_providers", { visitType: "video" }, view.rows.clinicians.filter((c) => c.visitTypes.includes("video")).length);
  for (const c of view.rows.clinicians) if (view.isAnchor(c.id)) keep("list_appointment_slots", { clinicianId: c.id, appointmentType: "follow-up" }, view.slots(c, "follow-up").length);
  for (const persona of view.accounts()) keep("list_appointments", { personaId: persona.id }, view.rows.appointments.filter((a) => a.accountEmail === persona.email).length);
  keep("list_pharmacies", {}, view.rows.pharmacies.length);
  keep("list_clinics", {}, view.rows.clinics.length);
  return out;
}
