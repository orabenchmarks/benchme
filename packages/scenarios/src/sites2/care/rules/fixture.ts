import { CARE_APPOINTMENT_TYPES } from "../policy.js";
import type { CareAppointment, CareAppointmentType, CareAppointmentTypeId, CareClinician, CareClock, CarePlan, CarePolicy, CarePrescription, CareSelfPayPrice } from "../types.js";
import type { BookingContext, CarePatientRef } from "./booking.js";

/**
 * A small hand-made world for the rules' tests: one clock, one policy, a clinician with a known week, a plan with
 * known copays. Every test varies one thing from here, so what it holds is that one thing.
 */

/** The world's Monday morning. */
export const CLOCK: CareClock = { today: "2027-03-01", now: "2027-03-01T09:00:00Z" };
export const POLICY: CarePolicy = { cancelFreeHours: 24, rescheduleHours: 2, lateCancellationFee: 25, noShowFee: 40, maxFuturePerSpecialty: 2, bookingWindowDays: 42, refillAfterFraction: 0.75, adultAge: 18, slotMinutes: 20, selfPayVideoDiscountPct: 10 };
export const REGION = ["Velmora", "Ostrand"];

export const typeOf = (id: CareAppointmentTypeId): CareAppointmentType => CARE_APPOINTMENT_TYPES.find((t) => t.id === id) as CareAppointmentType;

/** A family clinician: Tuesday mornings 09:00 to 11:00 in person (six cells), Tuesday evenings 17:40 to 18:40 by video (three cells), Thursday mornings in person. */
export const clinician = (over: Partial<CareClinician> = {}): CareClinician => ({
  id: "dr-a",
  name: "Avery Example",
  credentials: "MD",
  specialty: "family-medicine",
  city: "Velmora",
  bio: "",
  languages: ["English"],
  visitTypes: ["in-person", "video"],
  sees: { minAge: 0, maxAge: null },
  acceptingNewPatients: true,
  referralRequired: false,
  networks: ["plan-a"],
  sessions: [
    { weekday: "tue", start: "09:00", end: "11:00", visitType: "in-person", clinicId: "clinic-1" },
    { weekday: "tue", start: "17:40", end: "18:40", visitType: "video", clinicId: null },
    { weekday: "thu", start: "09:00", end: "11:00", visitType: "in-person", clinicId: "clinic-2" },
  ],
  daysOff: [],
  ...over,
});

const copay = (inPerson: number, video: number) => ({ "in-person": inPerson, video });
export const plan = (over: Partial<CarePlan> = {}): CarePlan => ({
  id: "plan-a",
  name: "Plan A",
  insurer: "A",
  copays: { "family-medicine": copay(25, 15), paediatrics: copay(25, 15), dermatology: copay(50, 40), physiotherapy: copay(40, 30), cardiology: copay(60, 50), "mental-health": copay(30, 20), "womens-health": copay(30, 20) },
  preventiveCovered: true,
  prescriptionCopay: 10,
  ...over,
});

export const SELF_PAY: CareSelfPayPrice[] = [
  { specialty: "family-medicine", appointmentType: "new-patient", price: 160 },
  { specialty: "family-medicine", appointmentType: "follow-up", price: 110 },
  { specialty: "family-medicine", appointmentType: "annual-check", price: 180 },
  { specialty: "family-medicine", appointmentType: "vaccination", price: 45 },
  { specialty: "family-medicine", appointmentType: "video-consult", price: 80 },
  { specialty: "dermatology", appointmentType: "new-patient", price: 230 },
];

/** An adult, born 1988. */
export const ADULT: CarePatientRef = { id: null, name: "Maren Okafor", birthDate: "1988-05-17", relation: "self" };
/** A child who turns 18 on Tuesday 9 March 2027. */
export const TEEN: CarePatientRef = { id: "dep_1", name: "Theo Okafor", birthDate: "2009-03-09", relation: "child" };

let n = 0;
/** An appointment of the adult's with the fixture's clinician: a follow-up in person on Tuesday 2 March at 09:00 unless said otherwise. */
export const appointment = (over: Partial<CareAppointment> = {}): CareAppointment => ({
  id: `apt_${++n}`,
  accountEmail: "maren.okafor@inbox.example",
  patientId: null,
  patientName: "Maren Okafor",
  clinicianId: "dr-a",
  clinicId: "clinic-1",
  specialty: "family-medicine",
  appointmentType: "follow-up",
  visitType: "in-person",
  date: "2027-03-02",
  time: "09:00",
  minutes: 20,
  status: "booked",
  cost: { coverage: "in-network", planId: "plan-a", total: 25, paidAtBooking: 0, dueAtVisit: 25 },
  chargeId: null,
  fee: null,
  refunded: 0,
  joiningFrom: null,
  bookedAt: "2027-02-20T10:00:00Z",
  ...over,
});

/** A visit the fixture's clinician has completed with the adult: what makes them an existing patient. */
export const seenBefore = (over: Partial<CareAppointment> = {}): CareAppointment => appointment({ date: "2026-11-03", status: "completed", appointmentType: "new-patient", minutes: 40, ...over });

/** A follow-up for the adult, already seen by the clinician, in a free in-person cell on Tuesday 9 March at 10:00: bookable as it stands. */
export const booking = (over: Partial<BookingContext> = {}): BookingContext => ({
  clock: CLOCK,
  policy: POLICY,
  region: REGION,
  clinician: clinician(),
  type: typeOf("follow-up"),
  visitType: "in-person",
  date: "2027-03-09",
  time: "10:00",
  patient: ADULT,
  joiningFrom: null,
  occupied: new Set(),
  patientAppointments: [seenBefore()],
  referrals: [],
  ...over,
});

/** A 30-day prescription last filled on 6 February 2027: refillable from 1 March (day 23), with refills left and a year to run. */
export const prescription = (over: Partial<CarePrescription> = {}): CarePrescription => ({
  id: "rx_1",
  accountEmail: "maren.okafor@inbox.example",
  patientId: null,
  patientName: "Maren Okafor",
  medicationId: "lisinopril",
  medicationName: "Lisinopril",
  form: "tablets",
  controlled: false,
  prescriberId: "dr-a",
  issuedOn: "2026-10-01",
  expiresOn: "2027-10-01",
  supplyDays: 30,
  refillsLeft: 3,
  lastFilledOn: "2027-02-06",
  ...over,
});
