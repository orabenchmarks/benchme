import { int, shuffle, substream } from "../../prng.js";
import { CARE_APPOINTMENT_TYPES } from "./policy.js";
import { CARE_SPECIALTIES, type CareMedication, type CarePlan, type CareSelfPayPrice, type CareSpecialty, type CareVisitType } from "./types.js";
import { MEDICATIONS, PLAN_NAMES } from "./vocab.js";

/** Insurance and prices: the plans with their copays, the self-pay price list, and what medications cost at list price. */

/** In-person copays by how generous the plan is (0 the most): the primary-care, specialist and mental-health levels. */
const PRIMARY = [15, 20, 25, 30, 35] as const;
const SPECIALIST = [30, 40, 45, 50, 60] as const;
const MENTAL = [20, 25, 30, 35, 40] as const;
const VIDEO_LESS = [5, 5, 10, 10, 10] as const;
const RX_COPAY = [5, 8, 10, 12, 15] as const;

/** A specialty's in-person copay at a generosity level: its level's base, moved a little so no two specialties are alike on every plan. */
const IN_PERSON: Readonly<Record<CareSpecialty, (g: number) => number>> = {
  "family-medicine": (g) => PRIMARY[g] as number,
  paediatrics: (g) => PRIMARY[g] as number,
  "womens-health": (g) => (PRIMARY[g] as number) + 5,
  dermatology: (g) => SPECIALIST[g] as number,
  cardiology: (g) => (SPECIALIST[g] as number) + 10,
  physiotherapy: (g) => (SPECIALIST[g] as number) - 10,
  "mental-health": (g) => MENTAL[g] as number,
};

/** Five plans. Which is the generous one is the seed's; a video copay is always a little less than the in-person one. */
export function carePlans(seed: number): CarePlan[] {
  const rng = substream(seed, "care:plans");
  const generosity = shuffle(rng, [0, 1, 2, 3, 4]);
  return PLAN_NAMES.map((plan, i): CarePlan => {
    const g = generosity[i] as number;
    const copays = Object.fromEntries(
      CARE_SPECIALTIES.map((s) => {
        const inPerson = IN_PERSON[s](g);
        return [s, { "in-person": inPerson, video: Math.max(10, inPerson - (VIDEO_LESS[g] as number)) } satisfies Record<CareVisitType, number>];
      }),
    ) as CarePlan["copays"];
    // The three most generous plans cover preventive care in full.
    return { ...plan, copays, preventiveCovered: g <= 2, prescriptionCopay: RX_COPAY[g] as number };
  });
}

/** What a follow-up costs without insurance, by specialty, before the seed moves it. */
const BASE_PRICE: Readonly<Record<CareSpecialty, number>> = { "family-medicine": 110, paediatrics: 105, dermatology: 150, physiotherapy: 95, cardiology: 190, "mental-health": 140, "womens-health": 135 };
/** How an appointment type's price stands to a follow-up's. */
const TYPE_FACTOR: Readonly<Record<string, number>> = { "new-patient": 1.5, "follow-up": 1, "annual-check": 1.6, vaccination: 0.4, "video-consult": 0.7 };

/** The self-pay price list: a price for every appointment type a specialty offers, in whole five dollars. */
export function careSelfPay(seed: number): CareSelfPayPrice[] {
  const rng = substream(seed, "care:self-pay");
  const prices: CareSelfPayPrice[] = [];
  for (const specialty of CARE_SPECIALTIES) {
    const base = BASE_PRICE[specialty] + int(rng, -2, 3) * 5;
    for (const type of CARE_APPOINTMENT_TYPES) {
      if (type.specialties !== "all" && !type.specialties.includes(specialty)) continue;
      prices.push({ specialty, appointmentType: type.id, price: Math.round((base * (TYPE_FACTOR[type.id] ?? 1)) / 5) * 5 });
    }
  }
  return prices;
}

export function careMedications(seed: number): CareMedication[] {
  const rng = substream(seed, "care:medications");
  return MEDICATIONS.map((m) => ({ ...m, listPrice: int(rng, 6, 16) * 4 + (m.form === "inhaler" || m.form === "nasal spray" ? 18 : 0) }));
}
