import type { Persona } from "../../cuj-v2/personas.js";
import { addDays } from "./clock.js";
import { visitCost } from "./rules/cost.js";
import { refillCost, refillReadyOn } from "./rules/refills.js";
import { slotAt } from "./rules/slots.js";
import type {
  CareAppointment,
  CareAppointmentStatus,
  CareAppointmentType,
  CareAppointmentTypeId,
  CareClinician,
  CareClock,
  CareCoverage,
  CareDependant,
  CareFeeKind,
  CareMedication,
  CarePharmacy,
  CarePlan,
  CarePolicy,
  CarePrescription,
  CareReferral,
  CareRefillRequest,
  CareSeedCharge,
  CareSelfPayPrice,
  CareSpecialty,
  CareVisitType,
} from "./types.js";

/** Who a row of the history is about: the account holder (`id` null) or a child of theirs, with the plan the account is on. */
export type Patient = { id: string | null; name: string; email: string; plan: CarePlan | null };

const pad = (n: number, width: number) => String(n).padStart(width, "0");

/** The id of a persona's child as a dependant: "dep_p014_1", derived so a key can name one before any workspace exists. */
export const careDependantId = (personaId: string, nth: number): string => `dep_${personaId.replace(/[^a-z0-9]/gi, "")}_${nth}`;

/**
 * The account rows of the history, as they are written: the generator's helpers put rows in, and `rows()` hands them
 * out with their ids. A visit's cost is worked out by the site's own rule, so a seeded appointment costs what
 * booking it would have.
 */
export class HistoryBook {
  private readonly coverages: CareCoverage[] = [];
  private readonly dependants: CareDependant[] = [];
  private readonly referrals: CareReferral[] = [];
  private readonly appointments: CareAppointment[] = [];
  private readonly prescriptions: CarePrescription[] = [];
  private readonly refills: CareRefillRequest[] = [];
  /** A charge and the appointment it is for: the appointment's id is not known until the end. */
  private readonly charges: { charge: CareSeedCharge; link: (id: string) => void }[] = [];
  private readonly pastTaken = new Set<string>();

  constructor(
    readonly clock: CareClock,
    readonly policy: CarePolicy,
    private readonly types: readonly CareAppointmentType[],
    private readonly selfPay: readonly CareSelfPayPrice[],
  ) {}

  minutesOf(type: CareAppointmentTypeId): number {
    return this.typeOf(type).minutes;
  }

  private typeOf(id: CareAppointmentTypeId): CareAppointmentType {
    return this.types.find((t) => t.id === id) as CareAppointmentType;
  }

  coverage(persona: Persona, plan: CarePlan | null, digits: string): void {
    this.coverages.push({ accountEmail: persona.email, planId: plan?.id ?? null, memberId: plan ? `${plan.insurer.replace(/[^A-Z]/g, "")}-${digits}` : null });
  }

  dependant(persona: Persona, nth: number, name: string, birthDate: string): string {
    const id = careDependantId(persona.id, nth);
    this.dependants.push({ id, accountEmail: persona.email, name, birthDate, relation: "child" });
    return id;
  }

  /** True once per (clinician, date, time): keeps two past visits out of one cell. */
  takePast(clinicianId: string, date: string, time: string): boolean {
    const key = `${clinicianId} ${date} ${time}`;
    if (this.pastTaken.has(key)) return false;
    this.pastTaken.add(key);
    return true;
  }

  /** One appointment, past or upcoming, at the cost the site's rule gives it. Its id is given when the book is closed. */
  visit(patient: Patient, clinician: CareClinician, typeId: CareAppointmentTypeId, visitType: CareVisitType, date: string, time: string, status: CareAppointmentStatus, joiningFrom?: string): CareAppointment {
    const type = this.typeOf(typeId);
    const { coverage, planId, total, paidAtBooking, dueAtVisit } = visitCost({ clinician, type, visitType, plan: patient.plan, selfPay: this.selfPay, policy: this.policy });
    // The clinic of the session that holds this time; a past visit off today's week is put at the clinician's first clinic.
    const held = slotAt({ ...clinician, daysOff: [] }, date, time, type.minutes, this.policy.slotMinutes, visitType);
    const clinicId = held?.clinicId ?? clinician.sessions.find((s) => s.clinicId !== null)?.clinicId ?? null;
    const appointment: CareAppointment = {
      id: "",
      accountEmail: patient.email,
      patientId: patient.id,
      patientName: patient.name,
      clinicianId: clinician.id,
      clinicId: visitType === "in-person" ? clinicId : null,
      specialty: clinician.specialty,
      appointmentType: typeId,
      visitType,
      date,
      time,
      minutes: type.minutes,
      status,
      cost: { coverage, planId, total, paidAtBooking, dueAtVisit },
      chargeId: null,
      fee: null,
      refunded: 0,
      joiningFrom: visitType === "video" ? (joiningFrom ?? null) : null,
      // Booked a fortnight before, or a week ago for one still to come.
      bookedAt: `${addDays(status === "booked" ? this.clock.today : date, status === "booked" ? -7 : -14)}T10:00:00Z`,
    };
    this.appointments.push(appointment);
    return appointment;
  }

  private charge(persona: Persona, cardId: string, amount: number, memo: string, link: (id: string) => void): void {
    this.charges.push({ charge: { id: "", accountEmail: persona.email, cardId, amount, memo }, link });
  }

  /** The charge that paid a video visit when it was booked. */
  prepay(appointment: CareAppointment, persona: Persona, cardId: string, memo: string): void {
    if (appointment.cost.paidAtBooking > 0) this.charge(persona, cardId, appointment.cost.paidAtBooking, memo, (id) => (appointment.chargeId = id));
  }

  /** A fee an appointment came to carry, and the charge that took it. */
  fee(appointment: CareAppointment, kind: CareFeeKind, amount: number, persona: Persona, cardId: string, memo: string): void {
    appointment.fee = { kind, amount, chargeId: null };
    this.charge(persona, cardId, amount, memo, (id) => (appointment.fee = { kind, amount, chargeId: id }));
  }

  referral(patient: Patient, specialty: CareSpecialty, by: CareClinician, expiresInDays: number): void {
    const expiresOn = addDays(this.clock.today, expiresInDays);
    this.referrals.push({ id: `ref_${pad(this.referrals.length + 1, 4)}`, accountEmail: patient.email, patientId: patient.id, specialty, issuedOn: addDays(expiresOn, -90), expiresOn, referredBy: by.id });
  }

  prescription(patient: Patient, medication: CareMedication, prescriber: CareClinician, o: { supplyDays: number; filledDaysAgo: number; refillsLeft: number; issuedDaysAgo: number }): CarePrescription {
    const issuedOn = addDays(this.clock.today, -Math.max(o.issuedDaysAgo, o.filledDaysAgo));
    const rx: CarePrescription = {
      id: `rx_${pad(this.prescriptions.length + 1, 4)}`,
      accountEmail: patient.email,
      patientId: patient.id,
      patientName: patient.name,
      medicationId: medication.id,
      medicationName: medication.name,
      form: medication.form,
      controlled: medication.controlled,
      prescriberId: prescriber.id,
      issuedOn,
      expiresOn: addDays(issuedOn, 365),
      supplyDays: o.supplyDays,
      refillsLeft: o.refillsLeft,
      lastFilledOn: addDays(this.clock.today, -o.filledDaysAgo),
    };
    this.prescriptions.push(rx);
    return rx;
  }

  /** A refill asked for two days ago and ready since yesterday: one request is open on that prescription. */
  refill(rx: CarePrescription, pharmacy: CarePharmacy, plan: CarePlan | null, medication: CareMedication): void {
    const requestedOn = addDays(this.clock.today, -2);
    this.refills.push({
      id: `rfl_${pad(this.refills.length + 1, 4)}`,
      prescriptionId: rx.id,
      accountEmail: rx.accountEmail,
      pharmacyId: pharmacy.id,
      status: "ready",
      requestedOn,
      readyOn: refillReadyOn(pharmacy, requestedOn),
      estimatedCost: refillCost(medication, plan, pharmacy).amount,
    });
    rx.refillsLeft -= 1;
  }

  /** The rows, appointments in the order they happen and numbered in it, each charge linked to what it paid for. */
  rows() {
    const appointments = [...this.appointments].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.clinicianId.localeCompare(b.clinicianId) || a.accountEmail.localeCompare(b.accountEmail));
    appointments.forEach((a, i) => (a.id = `apt_${pad(i + 1, 4)}`));
    this.charges.forEach(({ charge, link }, i) => {
      charge.id = `ch_seed_${pad(i + 1, 3)}`;
      link(charge.id);
    });
    return {
      coverage: this.coverages,
      dependants: this.dependants,
      referrals: this.referrals,
      appointments,
      prescriptions: this.prescriptions,
      refillRequests: this.refills,
      charges: this.charges.map((c) => c.charge),
    };
  }
}
