import { usd } from "../../../cuj-v2/world.js";
import type { CareAppointmentType, CareClinician, CareCost, CareCoverageKind, CarePlan, CarePolicy, CareSelfPayPrice, CareSpecialty, CareVisitType } from "../types.js";

/**
 * What a visit costs the patient. In network, the plan's copay for the clinician's specialty and for how the visit
 * happens (nothing for preventive care on a plan that covers it). Out of network, or with no insurance on file, the
 * site's self-pay price for the specialty and the appointment type. A video visit is paid when it is booked; an
 * in-person visit is paid at the clinic.
 */

export interface CareCostLine {
  label: string;
  amount: number;
}

/** A cost with the lines it is made of: what `estimate_visit_cost` shows before anything is booked. */
export interface CareCostBreakdown extends CareCost {
  items: CareCostLine[];
  /** What is charged when the appointment is booked: the total of a video visit, nothing for one in person. */
  dueNow: number;
}

const SPECIALTY_NAMES: Readonly<Record<CareSpecialty, string>> = {
  "family-medicine": "family medicine",
  paediatrics: "paediatrics",
  dermatology: "dermatology",
  physiotherapy: "physiotherapy",
  cardiology: "cardiology",
  "mental-health": "mental health",
  "womens-health": "women's health",
};
export const specialtyName = (specialty: CareSpecialty): string => SPECIALTY_NAMES[specialty];

/** How a visit is covered: by the plan on file when the clinician is in its network, otherwise not at all. */
export function coverageOf(clinician: Pick<CareClinician, "networks">, plan: Pick<CarePlan, "id"> | null): CareCoverageKind {
  if (!plan) return "self-pay";
  return clinician.networks.includes(plan.id) ? "in-network" : "out-of-network";
}

/** The self-pay price of an appointment type in a specialty; undefined where the specialty does not offer the type. */
export function selfPayPrice(prices: readonly CareSelfPayPrice[], specialty: CareSpecialty, appointmentType: string): number | undefined {
  return prices.find((p) => p.specialty === specialty && p.appointmentType === appointmentType)?.price;
}

/** The copay of an in-network visit: the plan's for the specialty and the visit type, or nothing for covered preventive care. */
export function copayOf(plan: CarePlan, specialty: CareSpecialty, visitType: CareVisitType, type: Pick<CareAppointmentType, "preventive">): number {
  if (type.preventive && plan.preventiveCovered) return 0;
  return plan.copays[specialty][visitType];
}

export type VisitCostInput = {
  clinician: Pick<CareClinician, "specialty" | "networks">;
  type: Pick<CareAppointmentType, "id" | "name" | "preventive">;
  visitType: CareVisitType;
  /** The plan on the account, or null. */
  plan: CarePlan | null;
  selfPay: readonly CareSelfPayPrice[];
  policy: Pick<CarePolicy, "selfPayVideoDiscountPct">;
};

/** The cost of one visit to the patient, itemised, and when each part is paid. */
export function visitCost(input: VisitCostInput): CareCostBreakdown {
  const { clinician, type, visitType, plan } = input;
  const coverage = coverageOf(clinician, plan);
  const items: CareCostLine[] = [];
  if (coverage === "in-network" && plan) {
    const copay = copayOf(plan, clinician.specialty, visitType, type);
    const covered = type.preventive && plan.preventiveCovered;
    items.push({ label: covered ? `${type.name}: preventive care, covered in full by ${plan.name}` : `Copay, ${plan.name} (${specialtyName(clinician.specialty)}, ${visitType === "video" ? "video" : "in person"})`, amount: copay });
  } else {
    const price = selfPayPrice(input.selfPay, clinician.specialty, type.id) ?? 0;
    items.push({ label: `${type.name}, ${specialtyName(clinician.specialty)}: ${coverage === "out-of-network" ? "out-of-network price" : "self-pay price"}`, amount: price });
    // A self-pay video visit is paid in full when booking, and is cheaper for it.
    const pct = visitType === "video" ? input.policy.selfPayVideoDiscountPct : 0;
    if (pct > 0 && price > 0) items.push({ label: `Paid when booking: ${pct}% off`, amount: -usd((price * pct) / 100) });
  }
  const total = usd(items.reduce((sum, line) => sum + line.amount, 0));
  const dueNow = visitType === "video" ? total : 0;
  return { coverage, planId: plan?.id ?? null, total, paidAtBooking: dueNow, dueAtVisit: usd(total - dueNow), items, dueNow };
}
