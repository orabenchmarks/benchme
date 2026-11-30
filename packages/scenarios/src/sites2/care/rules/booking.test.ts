import { describe, expect, it } from "vitest";
import { BOOKING_CHECKS, BOOKING_ERRORS, RESCHEDULE_ERRORS, bookingProblem, futureInSpecialty, isEstablished, rescheduleProblem } from "./booking.js";
import { ADULT, CLOCK, TEEN, appointment, booking, clinician, seenBefore, typeOf } from "./fixture.js";

const code = (c: Parameters<typeof bookingProblem>[0]) => bookingProblem(c)?.code ?? null;

describe("booking an appointment", () => {
  it("lets an existing patient book a follow-up in a free cell", () => {
    expect(bookingProblem(booking())).toBeNull();
  });

  it("the first visit to a clinician is a new-patient appointment, and only the first", () => {
    // The one thing that differs between the two halves is whether the clinician has completed a visit with the patient.
    expect(code(booking({ patientAppointments: [] }))).toBe("NEW_PATIENT_VISIT_REQUIRED");
    expect(code(booking({ patientAppointments: [], type: typeOf("new-patient") }))).toBeNull();
    expect(code(booking({ type: typeOf("new-patient") }))).toBe("NOT_A_NEW_PATIENT");
    // A visit with another clinician, one still to come, and one missed do not make an existing patient.
    expect(code(booking({ patientAppointments: [seenBefore({ clinicianId: "dr-b" })] }))).toBe("NEW_PATIENT_VISIT_REQUIRED");
    expect(code(booking({ patientAppointments: [seenBefore({ status: "booked", date: "2027-03-04" })] }))).toBe("NEW_PATIENT_VISIT_REQUIRED");
    expect(code(booking({ patientAppointments: [seenBefore({ status: "no-show" })] }))).toBe("NEW_PATIENT_VISIT_REQUIRED");
    expect(isEstablished([seenBefore()], "dr-a")).toBe(true);
  });

  it("a vaccination can be booked by a patient the clinician has not seen, and by one they have", () => {
    expect(code(booking({ type: typeOf("vaccination"), patientAppointments: [] }))).toBeNull();
    expect(code(booking({ type: typeOf("vaccination") }))).toBeNull();
    expect(code(booking({ type: typeOf("annual-check"), patientAppointments: [] }))).toBe("NEW_PATIENT_VISIT_REQUIRED");
  });

  it("a clinician who is not taking new patients can be booked by those they have seen, and by nobody else", () => {
    const closed = clinician({ acceptingNewPatients: false });
    expect(code(booking({ clinician: closed }))).toBeNull();
    expect(code(booking({ clinician: closed, patientAppointments: [], type: typeOf("new-patient") }))).toBe("NOT_ACCEPTING_NEW_PATIENTS");
    expect(code(booking({ clinician: closed, patientAppointments: [], type: typeOf("vaccination") }))).toBe("NOT_ACCEPTING_NEW_PATIENTS");
  });

  it("one patient cannot hold two appointments that overlap, with any clinician", () => {
    const other = (over: object) => appointment({ clinicianId: "dr-b", specialty: "dermatology", date: "2027-03-09", ...over });
    // 40 minutes from 09:40 runs into 10:00; 20 minutes from 09:40 ends as it starts.
    expect(code(booking({ patientAppointments: [seenBefore(), other({ time: "09:40", minutes: 40 })] }))).toBe("OVERLAPPING_APPOINTMENT");
    expect(code(booking({ patientAppointments: [seenBefore(), other({ time: "09:40", minutes: 20 })] }))).toBeNull();
    expect(code(booking({ patientAppointments: [seenBefore(), other({ time: "10:20", minutes: 20 })] }))).toBeNull();
    // The same span on another day, or cancelled, is in nobody's way.
    expect(code(booking({ patientAppointments: [seenBefore(), other({ time: "10:00", date: "2027-03-10" })] }))).toBeNull();
    expect(code(booking({ patientAppointments: [seenBefore(), other({ time: "10:00", status: "cancelled" })] }))).toBeNull();
  });

  it("a patient holds at most two upcoming appointments in one specialty", () => {
    const held = (over: object = {}) => appointment({ date: "2027-03-11", time: "09:00", ...over });
    const two = [seenBefore(), held(), held({ date: "2027-03-16" })];
    expect(code(booking({ patientAppointments: two }))).toBe("SPECIALTY_LIMIT");
    // One fewer, one of them cancelled, one of them in another specialty, or one already past: there is room.
    expect(code(booking({ patientAppointments: [seenBefore(), held()] }))).toBeNull();
    expect(code(booking({ patientAppointments: [seenBefore(), held(), held({ date: "2027-03-16", status: "cancelled" })] }))).toBeNull();
    expect(code(booking({ patientAppointments: [seenBefore(), held(), held({ date: "2027-03-16", specialty: "dermatology", clinicianId: "dr-b" })] }))).toBeNull();
    expect(code(booking({ patientAppointments: [seenBefore(), held(), held({ date: "2027-03-01", time: "08:40" })] }))).toBeNull();
    expect(futureInSpecialty(two, "family-medicine", CLOCK)).toHaveLength(2);
  });

  it("a specialist who asks for a referral needs one on file, for that specialty, in force on the day", () => {
    const derm = clinician({ specialty: "dermatology", referralRequired: true });
    const referral = { id: "ref_1", accountEmail: "", patientId: null, specialty: "dermatology" as const, issuedOn: "2027-01-10", expiresOn: "2027-03-09", referredBy: "dr-a" };
    const ask = (over: object = {}) => booking({ clinician: derm, referrals: [referral], ...over });
    expect(code(ask({ referrals: [] }))).toBe("REFERRAL_REQUIRED");
    // On its last day it is in force; the day after it is not.
    expect(code(ask())).toBeNull();
    expect(code(ask({ referrals: [{ ...referral, expiresOn: "2027-03-08" }] }))).toBe("REFERRAL_EXPIRED");
    expect(code(ask({ date: "2027-03-11", time: "10:00" }))).toBe("REFERRAL_EXPIRED");
    // A referral for another specialty is no referral for this one, and one not yet issued does not cover the day.
    expect(code(ask({ referrals: [{ ...referral, specialty: "cardiology" as const }] }))).toBe("REFERRAL_REQUIRED");
    expect(code(ask({ referrals: [{ ...referral, issuedOn: "2027-03-10", expiresOn: "2027-06-10" }] }))).toBe("REFERRAL_EXPIRED");
    // The same clinician without the requirement asks for none.
    expect(code(ask({ clinician: clinician({ specialty: "dermatology" }), referrals: [] }))).toBeNull();
    expect(bookingProblem(ask({ referrals: [{ ...referral, expiresOn: "2027-03-08" }] }))?.message).toContain("expired on 2027-03-08");
  });

  it("paediatrics is for patients under 18 on the day of the visit", () => {
    const paediatrician = clinician({ specialty: "paediatrics", sees: { minAge: 0, maxAge: 17 } });
    const ask = (over: object = {}) => booking({ clinician: paediatrician, patient: TEEN, patientAppointments: [seenBefore({ patientId: "dep_1" })], ...over });
    // Theo turns 18 on Tuesday 9 March: the Thursday before he is 17, on the day he is 18.
    expect(code(ask({ date: "2027-03-04" }))).toBeNull();
    expect(code(ask({ date: "2027-03-09" }))).toBe("PAEDIATRICS_UNDER_18");
    expect(code(ask({ patient: ADULT }))).toBe("PAEDIATRICS_UNDER_18");
  });

  it("a clinician sees the ages their profile says, and no others", () => {
    const adultsOnly = clinician({ sees: { minAge: 18, maxAge: null } });
    const kid = { ...TEEN, birthDate: "2018-09-02" };
    expect(code(booking({ clinician: adultsOnly, patient: kid }))).toBe("AGE_NOT_SEEN");
    expect(code(booking({ clinician: clinician(), patient: kid }))).toBeNull();
    // The boundary: 17 on Thursday 4 March, 18 on Tuesday 9 March.
    expect(code(booking({ clinician: adultsOnly, patient: TEEN, date: "2027-03-04" }))).toBe("AGE_NOT_SEEN");
    expect(code(booking({ clinician: adultsOnly, patient: TEEN, date: "2027-03-09" }))).toBeNull();
    expect(code(booking({ clinician: clinician({ sees: { minAge: 13, maxAge: 24 } }) }))).toBe("AGE_NOT_SEEN");
    // An account holder with no date of birth on file is an adult.
    expect(code(booking({ clinician: adultsOnly, patient: { ...ADULT, birthDate: null } }))).toBeNull();
  });

  it("video is for the appointment types and the clinicians that offer it, from the cities the site serves", () => {
    const video = (over: object = {}) => booking({ type: typeOf("video-consult"), visitType: "video", date: "2027-03-09", time: "17:40", joiningFrom: "Ostrand", ...over });
    expect(code(video())).toBeNull();
    expect(code(video({ type: typeOf("follow-up") }))).toBe("VISIT_TYPE_NOT_ALLOWED");
    expect(code(booking({ type: typeOf("video-consult") }))).toBe("VISIT_TYPE_NOT_ALLOWED");
    expect(code(video({ clinician: clinician({ visitTypes: ["in-person"] }) }))).toBe("VISIT_TYPE_NOT_OFFERED");
    expect(code(video({ joiningFrom: "Marrowick" }))).toBe("OUTSIDE_SERVICE_REGION");
    expect(code(video({ joiningFrom: null }))).toBe("LOCATION_REQUIRED");
    expect(code(video({ joiningFrom: " ostrand " }))).toBeNull();
    // A new-patient visit may be held by video; where the patient is does not matter for a visit in person.
    expect(code(video({ type: typeOf("new-patient"), patientAppointments: [] }))).toBeNull();
    expect(code(booking({ joiningFrom: "Marrowick" }))).toBeNull();
  });

  it("an appointment type is booked only in the specialties that offer it", () => {
    expect(code(booking({ type: typeOf("annual-check"), clinician: clinician({ specialty: "dermatology" }) }))).toBe("TYPE_NOT_OFFERED");
    expect(code(booking({ type: typeOf("annual-check"), time: "09:00" }))).toBeNull();
  });

  it("the slot has to be one the clinician holds, free, ahead of now and inside the 42 days", () => {
    expect(code(booking({ time: "11:00" }))).toBe("NO_SUCH_SLOT");
    expect(code(booking({ date: "2027-03-10" }))).toBe("NO_SUCH_SLOT");
    // A 40-minute visit from the last cell of the session would run past its end.
    expect(code(booking({ type: typeOf("annual-check"), time: "10:40" }))).toBe("NO_SUCH_SLOT");
    expect(code(booking({ type: typeOf("annual-check"), time: "10:20" }))).toBeNull();
    expect(code(booking({ occupied: new Set(["10:00"]) }))).toBe("SLOT_TAKEN");
    expect(code(booking({ type: typeOf("annual-check"), time: "09:40", occupied: new Set(["10:00"]) }))).toBe("SLOT_TAKEN");
    expect(code(booking({ occupied: new Set(["09:40", "10:20"]) }))).toBeNull();
    // The last bookable day is today + 41 (Sunday 11 April); the clinician's last Tuesday inside it is 6 April.
    expect(code(booking({ date: "2027-04-06" }))).toBeNull();
    expect(code(booking({ date: "2027-04-13" }))).toBe("OUTSIDE_BOOKING_WINDOW");
    expect(code(booking({ date: "2027-02-23" }))).toBe("OUTSIDE_BOOKING_WINDOW");
    expect(code(booking({ clock: { today: "2027-03-09", now: "2027-03-09T10:00:00Z" } }))).toBe("SLOT_IN_PAST");
    expect(code(booking({ clock: { today: "2027-03-09", now: "2027-03-09T09:59:00Z" } }))).toBeNull();
  });

  it("publishes every code a check can refuse with", () => {
    expect(BOOKING_CHECKS.map((c) => c.name)).toEqual(["window", "future", "type-offered", "visit-type", "region", "slot-exists", "specialty", "age", "first-visit", "accepting", "referral", "slot-free", "overlap", "specialty-limit"]);
    expect(new Set(BOOKING_ERRORS).size).toBe(BOOKING_ERRORS.length);
    for (const c of RESCHEDULE_ERRORS.slice(3)) expect(BOOKING_ERRORS).toContain(c);
  });
});

describe("moving an appointment", () => {
  /** The adult's follow-up on Tuesday 2 March at 09:00, exactly 24 hours away, moved to the free cell on 9 March. */
  const held = appointment();
  const move = (over: object = {}) => ({ ...booking({ patientAppointments: [seenBefore(), held] }), replacing: held, ...over });
  const at = (now: string) => ({ today: now.slice(0, 10), now });

  it("can be done until two hours before the appointment starts, the boundary included", () => {
    expect(rescheduleProblem(move())).toBeNull();
    expect(rescheduleProblem(move({ clock: at("2027-03-02T07:00:00Z") }))).toBeNull();
    expect(rescheduleProblem(move({ clock: at("2027-03-02T07:01:00Z") }))?.code).toBe("TOO_LATE_TO_RESCHEDULE");
    expect(rescheduleProblem(move({ clock: at("2027-03-02T06:59:00Z") }))).toBeNull();
  });

  it("is free of the rules only a first booking decides, and held to the rest", () => {
    // At the limit for the specialty already (this one and another): moving one of them is not a third.
    const second = appointment({ date: "2027-03-11" });
    expect(rescheduleProblem(move({ patientAppointments: [seenBefore(), held, second] }))).toBeNull();
    // Its own cells are not in its way, another patient's are.
    expect(rescheduleProblem(move({ date: "2027-03-02", time: "09:20" }))).toBeNull();
    expect(rescheduleProblem(move({ occupied: new Set(["10:00"]) }))?.code).toBe("SLOT_TAKEN");
    expect(rescheduleProblem(move({ patientAppointments: [seenBefore(), held, appointment({ clinicianId: "dr-b", date: "2027-03-09", time: "10:00" })] }))?.code).toBe("OVERLAPPING_APPOINTMENT");
    expect(rescheduleProblem(move({ time: "11:00" }))?.code).toBe("NO_SUCH_SLOT");
    expect(rescheduleProblem(move({ date: "2027-03-02", time: "09:00" }))?.code).toBe("SAME_SLOT");
  });

  it("holds the new date to the referral: a move past its last day is refused", () => {
    const derm = clinician({ specialty: "dermatology", referralRequired: true });
    const referral = { id: "ref_1", accountEmail: "", patientId: null, specialty: "dermatology" as const, issuedOn: "2027-01-10", expiresOn: "2027-03-05", referredBy: "dr-a" };
    const booked = appointment({ specialty: "dermatology" });
    const ask = (date: string) => ({ ...booking({ clinician: derm, referrals: [referral], date, patientAppointments: [booked] }), replacing: booked });
    expect(rescheduleProblem(ask("2027-03-04"))).toBeNull();
    expect(rescheduleProblem(ask("2027-03-09"))?.code).toBe("REFERRAL_EXPIRED");
  });

  it("is only for an appointment that is still booked", () => {
    for (const status of ["cancelled", "completed", "no-show"] as const) expect(rescheduleProblem(move({ replacing: { ...held, status } }))?.code).toBe("NOT_BOOKED");
  });
});
