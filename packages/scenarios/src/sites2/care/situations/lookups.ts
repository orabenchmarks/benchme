import { CARE_SPECIALTIES, CARE_VISIT_TYPES, type CareWeekday } from "../types.js";
import type { CareView } from "./view.js";

/**
 * Facts the site states that have one answer: what a `look-up` journey asks. Each is a question in the site's own
 * terms and the answer the rows give; the corpus turns one into a person's words.
 */
export interface Lookup {
  kind: "clinic-hours" | "clinic-with-service" | "only-speaker" | "copay" | "self-pay-price" | "policy-number" | "pharmacy-open-sunday";
  about: Record<string, string>;
  answer: string | number | string[];
}

const DAY_NAMES: Readonly<Record<CareWeekday, string>> = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };

export function lookups(view: CareView): Lookup[] {
  const { rows } = view;
  const out: Lookup[] = [];
  for (const clinic of rows.clinics) {
    // When a clinic closes on Saturday, or that it does not open.
    out.push({ kind: "clinic-hours", about: { clinicId: clinic.id, day: DAY_NAMES.sat }, answer: clinic.hours.sat ? clinic.hours.sat.close : "closed" });
  }
  for (const city of rows.region) {
    // The one clinic of a city with a service (the X-ray room, the physiotherapy gym): asked as "where can I get …".
    for (const service of ["x-ray", "physiotherapy-gym", "ultrasound", "ecg"] as const) {
      const having = rows.clinics.filter((c) => c.city === city && c.services.includes(service));
      if (having.length === 1) out.push({ kind: "clinic-with-service", about: { city, service }, answer: (having[0] as { id: string }).id });
    }
    // The one clinician of a specialty in a city who speaks a language.
    for (const specialty of CARE_SPECIALTIES) {
      const local = view.inCity(city, specialty);
      for (const language of new Set(local.flatMap((c) => c.languages.filter((l) => l !== "English")))) {
        const speakers = local.filter((c) => c.languages.includes(language));
        if (speakers.length === 1 && local.length > 1) out.push({ kind: "only-speaker", about: { city, specialty, language }, answer: (speakers[0] as { id: string }).id });
      }
    }
    const sunday = rows.pharmacies.filter((p) => p.city === city && p.hours.sun !== null);
    if (sunday.length === 1) out.push({ kind: "pharmacy-open-sunday", about: { city }, answer: (sunday[0] as { id: string }).id });
  }
  for (const plan of rows.plans) for (const specialty of CARE_SPECIALTIES) for (const visitType of CARE_VISIT_TYPES) out.push({ kind: "copay", about: { planId: plan.id, specialty, visitType }, answer: plan.copays[specialty][visitType] });
  for (const price of rows.selfPay) out.push({ kind: "self-pay-price", about: { specialty: price.specialty, appointmentType: price.appointmentType }, answer: price.price });
  for (const [name, value] of Object.entries(rows.policy)) out.push({ kind: "policy-number", about: { name }, answer: value as number });
  return out;
}
