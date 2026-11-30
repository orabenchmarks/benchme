import type { Persona } from "../../cuj-v2/personas.js";
import type { World } from "../../cuj-v2/world.js";
import { substream } from "../../prng.js";
import { siteGenerator } from "../registry.js";
import { careClinicians } from "./gen-clinicians.js";
import { careDiary, plantVideoFirst, videoFirstAnchors } from "./gen-diary.js";
import { careFaults } from "./gen-faults.js";
import { careHistory } from "./gen-history.js";
import { careMedications, carePlans, careSelfPay } from "./gen-insurance.js";
import { careClinics, carePharmacies } from "./gen-places.js";
import { HistoryBook } from "./history-book.js";
import { CARE_APPOINTMENT_TYPES, carePolicy, careTopics } from "./policy.js";
import { assignCareRoles } from "./roles.js";
import { occupiedFrom } from "./rules/slots.js";
import type { CareAppointmentType, CareClinician, CareRows } from "./types.js";

/**
 * Calvenor Health's rows for a seed: the places and the clinicians, their diaries for the 42 days from the world's
 * today, the plans and prices, and what each persona with an account already has there. Every part draws from
 * streams of its own (`substream(seed, "care:…")`), so nothing here moves when another site lands.
 *
 * The order matters in one way: the diaries are drawn first, then the planted situations set cells on purpose, then
 * the personas' appointments claim theirs, and the faults are chosen last, from the diaries as they ended up.
 */
export function careRows(seed: number, world: World, personas: readonly Persona[]): CareRows {
  const clock = { today: world.today, now: world.now };
  const region = world.cities.map((c) => c.name);
  const policy = carePolicy(substream(seed, "care:policy"));
  const appointmentTypes: CareAppointmentType[] = CARE_APPOINTMENT_TYPES.map((t) => ({ ...t }));
  const plans = carePlans(seed);
  const planIds = plans.map((p) => p.id);
  const selfPay = careSelfPay(seed);
  const medications = careMedications(seed);
  const clinics = careClinics(seed, world);
  const pharmacies = carePharmacies(seed, world, planIds);
  const { clinicians, anchors, cityPlans } = careClinicians(seed, world, clinics, planIds);
  const byId = new Map<string, CareClinician>(clinicians.map((c) => [c.id, c]));

  const diary = careDiary(seed, clinicians, clock, policy);
  for (const city of region) for (const id of videoFirstAnchors(anchors[city] as (typeof anchors)[string])) plantVideoFirst(seed, diary, byId.get(id) as CareClinician, clock, policy);

  const assignment = assignCareRoles(seed, personas);
  const book = new HistoryBook(clock, policy, appointmentTypes, selfPay);
  careHistory({ seed, personas, assignment, book, diary, clinicians: byId, anchors, cityPlans, plans, pharmacies, medications });
  const history = book.rows();
  const busy = diary.rows();

  const faults = careFaults({
    seed,
    personas,
    assignment,
    coverage: history.coverage,
    clinicians,
    anchors,
    pharmacies,
    prescriptions: history.prescriptions,
    refillRequests: history.refillRequests,
    occupied: occupiedFrom(busy, history.appointments, policy.slotMinutes),
    clock,
    policy,
    newPatientMinutes: appointmentTypes.find((t) => t.id === "new-patient")?.minutes ?? policy.slotMinutes,
  });

  return { clock, region, policy, clinics, clinicians, anchors, appointmentTypes, plans, selfPay, pharmacies, medications, busy, ...history, topics: careTopics(policy, region), faults, personaRoles: assignment.roles };
}

/** The site's generator, as the scenario registers it (../index.ts): its rows are `cujV2.generate(seed).care`. */
export const careSite = siteGenerator("care", (seed, { world, personas }) => careRows(seed, world, personas));
