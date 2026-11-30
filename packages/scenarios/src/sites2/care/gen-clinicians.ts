import type { World } from "../../cuj-v2/world.js";
import { int, pick, shuffle, substream, type Rng } from "../../prng.js";
import { addDays } from "./clock.js";
import { CARE_SPECIALTIES, CARE_WEEKDAYS, type CareAnchorRole, type CareAnchors, type CareClinic, type CareClinician, type CareSession, type CareSpecialty, type CareVisitType, type CareWeekday } from "./types.js";
import { CLINICIAN_FIRST_NAMES, CLINICIAN_LAST_NAMES, SECOND_LANGUAGES, SPECIALTY_COUNTS, SPECIALTY_CREDENTIALS, SPECIALTY_INTERESTS, slug } from "./vocab.js";

/**
 * The clinicians. Most are the seed's; five in every city are **anchors**, built to a fixed shape so that what the
 * journeys need is there at every seed (./plant.ts and ./gen-history.ts lean on them):
 *
 * - `familyAllAges`: family medicine, every age, in person only, taking new patients, speaks the city's second language;
 * - `familyRegular`: family medicine, adults only, in person and by video (Tuesday evenings): the clinician the city's
 *   personas have been seeing, in network for four of the five plans;
 * - `familyVideoFirst`: family medicine, both ways, speaks the city's second language: the one whose first free slot
 *   is a video one;
 * - `paediatrician`: paediatrics, in person, taking new patients: who the city's children have been seeing;
 * - `therapist`: mental health, both ways, adults.
 */

export interface CareClinicianSet {
  clinicians: CareClinician[];
  /** The anchors' ids, by city. */
  anchors: Record<string, CareAnchors>;
  /** The four plans a persona of a city may hold: the ones the city's regular clinician is in network for. */
  cityPlans: Record<string, string[]>;
}

type Block = readonly [start: string, end: string];
const AM: readonly Block[] = [["08:00", "12:00"], ["08:40", "12:00"], ["09:00", "12:20"]];
const PM: readonly Block[] = [["13:20", "16:40"], ["14:00", "17:20"], ["13:00", "17:00"]];
const EVENING: Block = ["17:40", "19:40"];
const SATURDAY: Block = ["09:00", "12:20"];
const WORKDAYS: readonly CareWeekday[] = ["mon", "tue", "wed", "thu", "fri"];

const session = (weekday: CareWeekday, block: Block, clinicId: string | null): CareSession => ({ weekday, start: block[0], end: block[1], visitType: clinicId ? "in-person" : "video", clinicId });
const inOrder = (sessions: CareSession[]): CareSession[] => sessions.sort((a, b) => CARE_WEEKDAYS.indexOf(a.weekday) - CARE_WEEKDAYS.indexOf(b.weekday) || a.start.localeCompare(b.start));

/** The anchors' weeks: fixed, so the history and the planted situations can count on a session being there. */
const ANCHOR_WEEKS: Readonly<Record<CareAnchorRole, (clinic: string) => CareSession[]>> = {
  familyAllAges: (c) => [session("mon", AM[0] as Block, c), session("tue", PM[0] as Block, c), session("wed", AM[2] as Block, c), session("wed", PM[1] as Block, c), session("fri", AM[1] as Block, c)],
  familyRegular: (c) => [session("mon", PM[0] as Block, c), session("tue", AM[0] as Block, c), session("tue", EVENING, null), session("thu", AM[1] as Block, c), session("thu", PM[0] as Block, c), session("fri", AM[2] as Block, c)],
  familyVideoFirst: (c) => [session("mon", AM[2] as Block, c), session("tue", PM[1] as Block, null), session("wed", AM[0] as Block, c), session("wed", EVENING, null), session("fri", PM[0] as Block, c)],
  paediatrician: (c) => [session("mon", PM[1] as Block, c), session("tue", AM[2] as Block, c), session("wed", PM[0] as Block, c), session("thu", AM[0] as Block, c), session("fri", PM[0] as Block, c)],
  therapist: (c) => [session("mon", EVENING, null), session("tue", AM[2] as Block, c), session("wed", PM[1] as Block, null), session("thu", PM[0] as Block, c), session("fri", AM[0] as Block, c)],
};

/** How likely a clinician of each specialty is to offer video, the anchors apart. */
const VIDEO_SHARE: Readonly<Record<CareSpecialty, number>> = { "family-medicine": 0.5, paediatrics: 0.4, dermatology: 0.5, physiotherapy: 0.2, cardiology: 0.34, "mental-health": 0.9, "womens-health": 0.4 };

type Ages = CareClinician["sees"];
const ALL_AGES: Ages = { minAge: 0, maxAge: null };
const ADULTS: Ages = { minAge: 18, maxAge: null };
/** The ages a clinician may see, by specialty: the seed picks one. */
const AGES: Readonly<Record<CareSpecialty, readonly Ages[]>> = {
  "family-medicine": [ALL_AGES, ADULTS, { minAge: 16, maxAge: null }],
  paediatrics: [{ minAge: 0, maxAge: 17 }],
  dermatology: [ALL_AGES, ALL_AGES, ADULTS, { minAge: 12, maxAge: null }],
  physiotherapy: [{ minAge: 12, maxAge: null }, { minAge: 16, maxAge: null }, ADULTS],
  cardiology: [ADULTS],
  "mental-health": [ADULTS, ADULTS, { minAge: 13, maxAge: 24 }],
  "womens-health": [{ minAge: 16, maxAge: null }, ADULTS],
};

/** A week for a clinician who is no anchor: three to five weekdays, mornings, afternoons or both, some of it by video. */
function randomWeek(rng: Rng, visitTypes: readonly CareVisitType[], primary: CareClinic, secondary: CareClinic | null): CareSession[] {
  const days = shuffle(rng, WORKDAYS).slice(0, int(rng, 3, 5));
  const awayDay = secondary && rng() < 0.4 ? pick(rng, days) : null;
  const sessions: CareSession[] = [];
  for (const day of days) {
    const clinic = day === awayDay && secondary ? secondary.id : primary.id;
    const shape = pick(rng, ["am", "pm", "both", "both"] as const);
    if (shape !== "pm") sessions.push(session(day, pick(rng, AM), clinic));
    if (shape !== "am") sessions.push(session(day, pick(rng, PM), clinic));
  }
  if (visitTypes.includes("in-person") && primary.hours.sat && rng() < 0.25) sessions.push(session("sat", SATURDAY, primary.id));
  if (!visitTypes.includes("video")) return inOrder(sessions);
  if (!visitTypes.includes("in-person")) return inOrder(sessions.map((s) => ({ ...s, visitType: "video", clinicId: null })));
  // Both ways: one or two of the blocks are held by video, and never so many that fewer than two stay in person.
  const toVideo = shuffle(rng, sessions.map((_, i) => i)).slice(0, Math.min(int(rng, 1, 2), sessions.length - 2));
  for (const i of toVideo) sessions[i] = { ...(sessions[i] as CareSession), visitType: "video", clinicId: null };
  if (toVideo.length === 0 || rng() < 0.4) sessions.push(session(pick(rng, days), EVENING, null));
  return inOrder(sessions);
}

const bioOf = (rng: Rng, specialty: CareSpecialty, where: string): string => {
  const [a, b] = shuffle(rng, SPECIALTY_INTERESTS[specialty]) as [string, string];
  return `${where} Areas of practice include ${a} and ${b}.`;
};

/** Seventy clinicians, in the six cities, every specialty in every city, with the anchors among them. */
export function careClinicians(seed: number, world: World, clinics: readonly CareClinic[], planIds: readonly string[]): CareClinicianSet {
  const rng = substream(seed, "care:clinicians");
  const firsts = shuffle(rng, CLINICIAN_FIRST_NAMES);
  const lasts = shuffle(rng, CLINICIAN_LAST_NAMES);
  const cities = world.cities.map((c) => c.name);
  const cityLanguage = Object.fromEntries(shuffle(rng, SECOND_LANGUAGES).slice(0, cities.length).map((language, i) => [cities[i], language])) as Record<string, string>;
  const cityPlanOrder = Object.fromEntries(cities.map((city) => [city, shuffle(rng, planIds)])) as Record<string, string[]>;
  const anchors = Object.fromEntries(cities.map((city) => [city, {} as Partial<CareAnchors>])) as Record<string, Partial<CareAnchors>>;
  const clinicians: CareClinician[] = [];

  for (const specialty of CARE_SPECIALTIES) {
    const offset = int(rng, 0, cities.length - 1);
    for (let k = 0; k < SPECIALTY_COUNTS[specialty]; k++) {
      const city = cities[(k + offset) % cities.length] as string;
      const local = clinics.filter((c) => c.city === city);
      const main = local[0] as CareClinic;
      const gym = local.find((c) => c.services.includes("physiotherapy-gym")) ?? main;
      // The first of a specialty in a city may be an anchor: the first three family clinicians, the first paediatrician, the first therapist.
      const nth = clinicians.filter((c) => c.city === city && c.specialty === specialty).length;
      const anchor: CareAnchorRole | null =
        specialty === "family-medicine" ? ((["familyAllAges", "familyRegular", "familyVideoFirst"] as const)[nth] ?? null) : nth === 0 && specialty === "paediatrics" ? "paediatrician" : nth === 0 && specialty === "mental-health" ? "therapist" : null;
      const name = `${firsts[clinicians.length] as string} ${lasts[clinicians.length] as string}`;
      const id = slug(name);
      // Cardiologists work where the ECG room is and physiotherapists where the gym is; the others at any clinic of the city.
      const primary = specialty === "cardiology" ? main : specialty === "physiotherapy" ? gym : anchor ? main : pick(rng, local);
      const secondary = local.find((c) => c.id !== primary.id) ?? null;
      const order = cityPlanOrder[city] as string[];
      const random = { languages: rng(), second: pick(rng, SECOND_LANGUAGES), third: pick(rng, SECOND_LANGUAGES), video: rng(), videoOnly: rng(), accepting: rng(), ages: pick(rng, AGES[specialty]) };
      const local2 = cityLanguage[city] as string;

      let visitTypes: CareVisitType[] = random.video < VIDEO_SHARE[specialty] ? ["in-person", "video"] : ["in-person"];
      if (specialty === "mental-health" && !anchor && visitTypes.includes("video") && random.videoOnly < 0.25) visitTypes = ["video"];
      let sees = random.ages;
      let languages = ["English", ...(random.languages < 0.45 ? [random.second] : random.languages < 0.57 ? [...new Set([random.second, random.third])] : [])];
      let networks = planIds.filter(() => rng() < 0.7);
      if (anchor === "familyAllAges") [visitTypes, sees, languages, networks] = [["in-person"], ALL_AGES, ["English", local2], planIds.filter((p) => p !== order[0] && p !== order[2])];
      if (anchor === "familyRegular") [visitTypes, sees, languages, networks] = [["in-person", "video"], ADULTS, ["English"], planIds.filter((p) => p !== order[4])];
      if (anchor === "familyVideoFirst") [visitTypes, languages, networks] = [["in-person", "video"], ["English", local2], planIds.filter((p) => p !== order[1] && p !== order[3])];
      if (anchor === "paediatrician") [visitTypes, networks] = [["in-person"], planIds.filter((p) => p !== order[int(rng, 0, 4)])];
      if (anchor === "therapist") [visitTypes, sees] = [["in-person", "video"], ADULTS];

      const sessions = anchor ? ANCHOR_WEEKS[anchor](primary.id) : randomWeek(rng, visitTypes, primary, secondary);
      const where = visitTypes.includes("in-person") ? `Sees patients at ${primary.name}.` : "Sees patients by video.";
      clinicians.push({
        id,
        name,
        credentials: pick(rng, SPECIALTY_CREDENTIALS[specialty]),
        specialty,
        city,
        bio: bioOf(rng, specialty, where),
        languages,
        visitTypes,
        sees,
        acceptingNewPatients: anchor !== null || random.accepting < 0.75,
        // Cardiology and dermatology always; every second physiotherapist.
        referralRequired: specialty === "cardiology" || specialty === "dermatology" || (specialty === "physiotherapy" && k % 2 === 0),
        networks,
        sessions,
        daysOff: [],
      });
      if (anchor) (anchors[city] as Partial<CareAnchors>)[anchor] = id;
    }
  }

  // Every specialty has someone taking new patients in every city; and wherever a city has two or more of a specialty,
  // every plan has one of them in its network.
  for (const city of cities) {
    for (const specialty of CARE_SPECIALTIES) {
      const group = clinicians.filter((c) => c.city === city && c.specialty === specialty);
      if (!group.some((c) => c.acceptingNewPatients)) (group[0] as CareClinician).acceptingNewPatients = true;
      if (group.length < 2) continue;
      // An anchor's network is part of its shape, so the plan goes to one who is no anchor wherever there is one.
      const free = group.filter((c) => !Object.values(anchors[city] ?? {}).includes(c.id));
      for (const planId of planIds) if (!group.some((c) => c.networks.includes(planId))) pick(rng, free.length > 0 ? free : group).networks.push(planId);
    }
  }
  for (const c of clinicians) c.networks = planIds.filter((p) => c.networks.includes(p));

  // Time away, for those who are no anchor: a quarter take a week in the booking window, another quarter a single day.
  const anchorIds = new Set(Object.values(anchors).flatMap((a) => Object.values(a)));
  for (const c of clinicians) {
    const draw = rng();
    const start = addDays(world.today, 7 * int(rng, 1, 3));
    const day = addDays(world.today, int(rng, 2, 35));
    if (anchorIds.has(c.id)) continue;
    if (draw < 0.25) c.daysOff = Array.from({ length: 7 }, (_, i) => addDays(start, i));
    else if (draw < 0.5) c.daysOff = [day];
  }

  return {
    clinicians,
    anchors: anchors as Record<string, CareAnchors>,
    cityPlans: Object.fromEntries(cities.map((city) => [city, (cityPlanOrder[city] as string[]).slice(0, 4)])),
  };
}
