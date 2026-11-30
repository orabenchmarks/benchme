import type { Persona } from "../../../cuj-v2/personas.js";
import { ageOn } from "../clock.js";
import { bookingProblem, type CarePatientRef, type CareProblem } from "../rules/booking.js";
import { visitCost, type CareCostBreakdown } from "../rules/cost.js";
import { faultsTouching } from "../rules/faults.js";
import { freeSlots, occupiedFrom, type CareOccupied, type CareSlot } from "../rules/slots.js";
import type { CareAppointment, CareAppointmentType, CareAppointmentTypeId, CareClinic, CareClinician, CareDependant, CarePlan, CareReferral, CareRole, CareRows, CareVisitType } from "../types.js";

/**
 * The rows with the lookups the finders share: a clinician by id, a persona's plan, a patient's appointments, what a
 * visit would cost someone and whether they could book it. Built once per set of rows; nothing in it is new
 * information, only the rows asked the way the site's rules ask them.
 */
export class CareView {
  readonly occupied: CareOccupied;
  private readonly clinicianById: Map<string, CareClinician>;
  private readonly clinicById: Map<string, CareClinic>;
  private readonly anchorIds: Set<string>;

  constructor(
    readonly rows: CareRows,
    readonly personas: readonly Persona[],
  ) {
    this.occupied = occupiedFrom(rows.busy, rows.appointments, rows.policy.slotMinutes);
    this.clinicianById = new Map(rows.clinicians.map((c) => [c.id, c]));
    this.clinicById = new Map(rows.clinics.map((c) => [c.id, c]));
    this.anchorIds = new Set(Object.values(rows.anchors).flatMap((a) => Object.values(a)));
  }

  clinician(id: string): CareClinician {
    const found = this.clinicianById.get(id);
    if (!found) throw new Error(`care: no clinician ${id}`);
    return found;
  }

  clinic(id: string): CareClinic | undefined {
    return this.clinicById.get(id);
  }

  type(id: CareAppointmentTypeId): CareAppointmentType {
    return this.rows.appointmentTypes.find((t) => t.id === id) as CareAppointmentType;
  }

  roleOf(persona: Persona): CareRole {
    return this.rows.personaRoles[persona.id] ?? "no-account";
  }

  /** The personas of a role, in id order. */
  inRole(...roles: CareRole[]): Persona[] {
    return this.personas.filter((p) => roles.includes(this.roleOf(p)));
  }

  /** The personas with an account on the site. */
  accounts(): Persona[] {
    return this.personas.filter((p) => this.roleOf(p) !== "no-account");
  }

  planOf(persona: Persona): CarePlan | null {
    const planId = this.rows.coverage.find((c) => c.accountEmail === persona.email)?.planId ?? null;
    return this.rows.plans.find((p) => p.id === planId) ?? null;
  }

  self(persona: Persona): CarePatientRef {
    return { id: null, name: persona.name, birthDate: persona.birthDate, relation: "self" };
  }

  dependants(persona: Persona): CareDependant[] {
    return this.rows.dependants.filter((d) => d.accountEmail === persona.email);
  }

  child(d: CareDependant): CarePatientRef {
    return { id: d.id, name: d.name, birthDate: d.birthDate, relation: "child" };
  }

  ageToday(patient: CarePatientRef): number {
    return patient.birthDate ? ageOn(patient.birthDate, this.rows.clock.today) : this.rows.policy.adultAge;
  }

  appointmentsOf(persona: Persona, patientId: string | null): CareAppointment[] {
    return this.rows.appointments.filter((a) => a.accountEmail === persona.email && a.patientId === patientId);
  }

  referralsOf(persona: Persona, patientId: string | null): CareReferral[] {
    return this.rows.referrals.filter((r) => r.accountEmail === persona.email && r.patientId === patientId);
  }

  /** The clinicians of a city: every one, or those of one specialty. */
  inCity(city: string, specialty?: CareClinician["specialty"]): CareClinician[] {
    return this.rows.clinicians.filter((c) => c.city === city && (!specialty || c.specialty === specialty));
  }

  /** Whether any declared fault is about this clinician: a journey that is not about a fault keeps clear of them. */
  faulted(clinicianId: string): boolean {
    return faultsTouching(this.rows.faults, { clinicianId }).length > 0;
  }

  isAnchor(clinicianId: string): boolean {
    return this.anchorIds.has(clinicianId);
  }

  /** A clinician's free starts for an appointment type, earliest first. */
  slots(clinician: CareClinician, typeId: CareAppointmentTypeId, visitType?: CareVisitType, limit?: number): CareSlot[] {
    return freeSlots(clinician, { minutes: this.type(typeId).minutes, ...(visitType ? { visitType } : {}), ...(limit ? { limit } : {}) }, this.occupied, this.rows.clock, this.rows.policy);
  }

  /** What a visit would cost a persona's account: the site's own rule. */
  cost(persona: Persona, clinician: CareClinician, typeId: CareAppointmentTypeId, visitType: CareVisitType): CareCostBreakdown {
    return visitCost({ clinician, type: this.type(typeId), visitType, plan: this.planOf(persona), selfPay: this.rows.selfPay, policy: this.rows.policy });
  }

  /** The appointment type a patient would book with a clinician: a new-patient visit until they have been seen, then `otherwise`. */
  typeFor(persona: Persona, patient: CarePatientRef, clinician: CareClinician, otherwise: CareAppointmentTypeId = "follow-up"): CareAppointmentTypeId {
    const seen = this.appointmentsOf(persona, patient.id).some((a) => a.clinicianId === clinician.id && a.status === "completed");
    return seen ? otherwise : "new-patient";
  }

  /** Why a patient could not book that slot as the rows stand, or null: the site's own booking rule. */
  problem(persona: Persona, patient: CarePatientRef, clinician: CareClinician, typeId: CareAppointmentTypeId, slot: Pick<CareSlot, "date" | "time" | "visitType">, joiningFrom: string | null = persona.homeCity): CareProblem | null {
    return bookingProblem({
      clock: this.rows.clock,
      policy: this.rows.policy,
      region: this.rows.region,
      clinician,
      type: this.type(typeId),
      visitType: slot.visitType,
      date: slot.date,
      time: slot.time,
      patient,
      joiningFrom: slot.visitType === "video" ? joiningFrom : null,
      occupied: this.occupied(clinician.id, slot.date),
      patientAppointments: this.appointmentsOf(persona, patient.id),
      referrals: this.referralsOf(persona, patient.id),
    });
  }
}
