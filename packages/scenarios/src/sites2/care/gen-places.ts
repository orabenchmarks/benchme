import type { World } from "../../cuj-v2/world.js";
import { int, pick, shuffle, substream, type Rng } from "../../prng.js";
import type { CareClinic, CareParking, CarePharmacy, CareService, CareWeek } from "./types.js";
import { CARE_STREETS, CARE_STREET_KINDS, CITY_CLINIC_COUNTS, PHARMACY_CHAINS, slug } from "./vocab.js";

/** The places: the network's clinics, and the pharmacies a refill can be sent to. */

const week = (weekdays: [string, string] | null, sat: [string, string] | null, sun: [string, string] | null): CareWeek => {
  const day = (h: [string, string] | null) => (h ? { open: h[0], close: h[1] } : null);
  return { mon: day(weekdays), tue: day(weekdays), wed: day(weekdays), thu: day(weekdays), fri: day(weekdays), sat: day(sat), sun: day(sun) };
};

const address = (rng: Rng): string => `${int(rng, 2, 140)} ${pick(rng, CARE_STREETS)} ${pick(rng, CARE_STREET_KINDS)}`;

/**
 * Two or three clinics a city. The first is the city's main clinic: longest hours, open on Saturday, step-free, with
 * the X-ray and ECG rooms. Exactly one clinic a city has the physiotherapy gym, which is where its physiotherapists
 * work. Every in-person session a clinician holds is inside its clinic's hours (./gen-clinicians.ts keeps to these).
 */
export function careClinics(seed: number, world: World): CareClinic[] {
  const rng = substream(seed, "care:clinics");
  const clinics: CareClinic[] = [];
  for (const city of world.cities) {
    const count = CITY_CLINIC_COUNTS[city.name] ?? 2;
    const neighbourhoods = shuffle(rng, city.neighbourhoods).slice(0, count);
    const gymAt = int(rng, 0, count - 1);
    neighbourhoods.forEach((neighbourhood, i) => {
      const main = i === 0;
      const saturday = main || rng() < 0.4;
      const services: CareService[] = main ? ["blood-tests", "x-ray", "ecg", "vaccinations", "minor-procedures"] : ["vaccinations"];
      if (!main && rng() < 0.6) services.push("blood-tests");
      if (rng() < (main ? 0.6 : 0.25)) services.push("ultrasound");
      if (i === gymAt) services.push("physiotherapy-gym");
      const parking: CareParking = main ? pick(rng, ["on-site-paid", "on-site-free"]) : pick(rng, ["none", "street", "street", "on-site-free"]);
      clinics.push({
        id: `calvenor-${slug(neighbourhood)}`,
        name: `Calvenor Health ${neighbourhood}`,
        city: city.name,
        neighbourhood,
        address: address(rng),
        phone: `555-02${String(clinics.length).padStart(2, "0")}`,
        hours: main ? week(["07:30", "19:30"], ["08:00", "14:00"], null) : week(["08:00", "18:00"], saturday ? ["09:00", "13:00"] : null, null),
        stepFree: main || rng() < 0.6,
        parking,
        services,
        about: main ? `Calvenor Health's main clinic in ${city.name}, in ${neighbourhood}.` : `A neighbourhood clinic in ${neighbourhood}, ${city.name}.`,
      });
    });
  }
  return clinics;
}

/** The three shapes of a pharmacy's week: one in every city keeps each. */
const PHARMACY_WEEKS: readonly CareWeek[] = [
  week(["08:00", "21:00"], ["09:00", "19:00"], ["10:00", "16:00"]),
  week(["08:30", "18:30"], ["09:00", "13:00"], null),
  week(["09:00", "17:30"], null, null),
];

/**
 * Three pharmacies a city, one of each chain, each with a week of its own: one open every day, one closed on
 * Sunday, one closed at weekends. Which plans a pharmacy is in network for is the seed's, held to two things: in
 * every city every plan has a pharmacy in its network, and one outside it.
 */
export function carePharmacies(seed: number, world: World, planIds: readonly string[]): CarePharmacy[] {
  const rng = substream(seed, "care:pharmacies");
  const pharmacies: CarePharmacy[] = [];
  for (const city of world.cities) {
    const neighbourhoods = shuffle(rng, city.neighbourhoods);
    const weeks = shuffle(rng, PHARMACY_WEEKS);
    const local = PHARMACY_CHAINS.map((chain, i): CarePharmacy => {
      const neighbourhood = neighbourhoods[i % neighbourhoods.length] as string;
      return {
        id: slug(`${chain} ${neighbourhood}`),
        name: `${chain}, ${neighbourhood}`,
        city: city.name,
        neighbourhood,
        address: address(rng),
        phone: `555-03${String(pharmacies.length + i).padStart(2, "0")}`,
        hours: weeks[i] as CareWeek,
        networks: planIds.filter(() => rng() < 0.6),
      };
    });
    for (const planId of planIds) {
      const inside = local.filter((p) => p.networks.includes(planId));
      if (inside.length === 0) (pick(rng, local) as CarePharmacy).networks.push(planId);
      if (inside.length === local.length) {
        const out = pick(rng, local) as CarePharmacy;
        out.networks = out.networks.filter((id) => id !== planId);
      }
    }
    // In the plans' own order, whatever order the repairs added them in.
    for (const p of local) p.networks = planIds.filter((id) => p.networks.includes(id));
    pharmacies.push(...local);
  }
  return pharmacies;
}
