import { describe, expect, it } from "vitest";
import type { CareClinic, CareFault } from "../types.js";
import { cellsLostToFaults, clinicianAfterFaults, faultsMeeting, faultsTouching } from "./faults.js";
import { CLOCK, POLICY, appointment, clinician } from "./fixture.js";
import { dependantProblem, removeDependantProblem } from "./patients.js";
import { matchesProvider, searchClinics, searchPharmacies, searchProviders, type CareProviderQuery } from "./search.js";
import type { CareOccupied } from "./slots.js";

const week = (sat: boolean, sun: boolean) => {
  const open = { open: "08:00", close: "18:00" };
  return { mon: open, tue: open, wed: open, thu: open, fri: open, sat: sat ? open : null, sun: sun ? open : null };
};
const clinic = (id: string, over: Partial<CareClinic> = {}): CareClinic => ({ id, name: id, city: "Velmora", neighbourhood: "Old Quay", address: "", phone: "", hours: week(false, false), stepFree: true, parking: "none", services: ["vaccinations"], about: "", ...over });
const CLINICS = [clinic("clinic-1"), clinic("clinic-2", { neighbourhood: "Marrowgate", services: ["x-ray"], hours: week(true, false), stepFree: false })];
const byId = new Map(CLINICS.map((c) => [c.id, c]));
const nothing: CareOccupied = () => new Set();

describe("finding a clinician", () => {
  const a = clinician();
  const cases: [string, CareProviderQuery, Partial<Parameters<typeof clinician>[0]>][] = [
    ["city", { city: "velmora" }, { city: "Ostrand" }],
    ["specialty", { specialty: "family-medicine" }, { specialty: "dermatology" }],
    ["language", { language: "spanish" }, {}],
    ["visit type", { visitType: "video" }, { visitTypes: ["in-person"] }],
    ["taking new patients", { acceptingNewPatients: true }, { acceptingNewPatients: false }],
    ["plan", { planId: "plan-a" }, { networks: ["plan-b"] }],
    ["no referral", { noReferral: true }, { referralRequired: true }],
    ["age", { seesAge: 9 }, { sees: { minAge: 18, maxAge: null } }],
    ["name", { name: "avery" }, { name: "Blake Example" }],
    ["clinic", { clinicId: "clinic-2" }, { sessions: [a.sessions[0]!] }],
    ["neighbourhood", { neighbourhood: "Marrowgate" }, { sessions: [a.sessions[0]!] }],
  ];
  it.each(cases)("by %s: the one who differs in that alone is left out", (_name, query, differs) => {
    const fits = clinician(_name === "language" ? { languages: ["English", "Spanish"] } : {});
    expect([matchesProvider(fits, query, byId), matchesProvider(clinician(differs), query, byId)]).toEqual([true, false]);
  });

  it("by the day and the part of the day of a session: one session has to be all that is asked of it", () => {
    // The fixture's week: Tuesday 09:00 to 11:00 in person, Tuesday 17:40 to 18:40 by video, Thursday 09:00 to 11:00 in person.
    const fits = (q: CareProviderQuery) => matchesProvider(clinician(), q, byId);
    expect([fits({ weekday: "tue" }), fits({ weekday: "thu" }), fits({ weekday: "wed" })]).toEqual([true, true, false]);
    expect([fits({ partOfDay: "morning" }), fits({ partOfDay: "evening" }), fits({ partOfDay: "afternoon" })]).toEqual([true, true, false]);
    // Thursday has a morning and no evening; Tuesday has both.
    expect([fits({ weekday: "thu", partOfDay: "morning" }), fits({ weekday: "thu", partOfDay: "evening" }), fits({ weekday: "tue", partOfDay: "evening" })]).toEqual([true, false, true]);
    // The evening session is by video, and there is no video in the morning.
    expect([fits({ partOfDay: "evening", visitType: "video" }), fits({ partOfDay: "evening", visitType: "in-person" }), fits({ partOfDay: "morning", visitType: "video" })]).toEqual([true, false, false]);
    // A session that ends at noon is not an afternoon one; one that runs past noon is.
    const untilNoon = clinician({ sessions: [{ weekday: "mon", start: "08:00", end: "12:00", visitType: "in-person", clinicId: "clinic-1" }] });
    const pastNoon = clinician({ sessions: [{ weekday: "mon", start: "08:00", end: "12:20", visitType: "in-person", clinicId: "clinic-1" }] });
    expect([matchesProvider(untilNoon, { partOfDay: "afternoon" }, byId), matchesProvider(pastNoon, { partOfDay: "afternoon" }, byId)]).toEqual([false, true]);
  });

  it("with no filter finds everyone, by name; an age above a limit is not seen", () => {
    const list = [clinician({ id: "b", name: "Blake Example" }), clinician()];
    expect(searchProviders(list, CLINICS, {}, nothing, CLOCK, POLICY).map((h) => h.clinician.name)).toEqual(["Avery Example", "Blake Example"]);
    expect(matchesProvider(clinician({ sees: { minAge: 0, maxAge: 17 } }), { seesAge: 18 }, byId)).toBe(false);
  });

  it("sorts by the earliest free start when asked, in the way asked for", () => {
    // Blake's Tuesday morning is full: in person they are free two days after Avery, by video at the same time.
    const full: CareOccupied = (id, date) => new Set(id === "b" && date === "2027-03-02" ? ["09:00", "09:20", "09:40", "10:00", "10:20", "10:40"] : []);
    const list = [clinician({ id: "b", name: "Blake Example" }), clinician({ id: "c", name: "Casey Example" })];
    const names = (q: CareProviderQuery) => searchProviders(list, CLINICS, q, full, CLOCK, POLICY).map((h) => h.clinician.name);
    expect(names({ sort: "earliest", visitType: "in-person" })).toEqual(["Casey Example", "Blake Example"]);
    expect(names({ sort: "name" })).toEqual(["Blake Example", "Casey Example"]);
    expect(names({ visitType: "in-person", availableBy: "2027-03-03" })).toEqual(["Casey Example"]);
    const hit = searchProviders(list, CLINICS, { planId: "plan-b" }, full, CLOCK, POLICY);
    expect(hit).toEqual([]);
    expect(searchProviders(list, CLINICS, { planId: "plan-a" }, full, CLOCK, POLICY)[0]).toMatchObject({ inNetwork: true, next: { "in-person": { date: "2027-03-04" }, video: { date: "2027-03-02", time: "17:40" } } });
  });
});

describe("finding a clinic or a pharmacy", () => {
  it("filters clinics by city, service, a weekday they open, and step-free access", () => {
    expect(searchClinics(CLINICS, {}).map((c) => c.id)).toEqual(["clinic-1", "clinic-2"]);
    expect(searchClinics(CLINICS, { service: "x-ray" }).map((c) => c.id)).toEqual(["clinic-2"]);
    expect(searchClinics(CLINICS, { openOn: "sat" }).map((c) => c.id)).toEqual(["clinic-2"]);
    expect(searchClinics(CLINICS, { stepFree: true }).map((c) => c.id)).toEqual(["clinic-1"]);
    expect(searchClinics(CLINICS, { city: "Ostrand" })).toEqual([]);
  });

  it("filters pharmacies by city, the plan they are in network for, and a weekday they open", () => {
    const pharmacy = (id: string, networks: string[], sun: boolean) => ({ id, name: id, city: "Velmora", neighbourhood: "Old Quay", address: "", phone: "", hours: week(true, sun), networks });
    const list = [pharmacy("p1", ["plan-a"], true), pharmacy("p2", ["plan-b"], false)];
    expect(searchPharmacies(list, { planId: "plan-a" }).map((p) => p.id)).toEqual(["p1"]);
    expect(searchPharmacies(list, { openOn: "sun" }).map((p) => p.id)).toEqual(["p1"]);
    expect(searchPharmacies(list, { city: "Velmora" })).toHaveLength(2);
  });
});

describe("who an account can act for", () => {
  it("takes a child under 18 as a dependant, and nobody older", () => {
    const ask = (birthDate: string, name = "Theo Okafor") => dependantProblem({ name, birthDate }, [{ name: "Ines Okafor", birthDate: "2015-01-01" }], CLOCK, POLICY)?.code ?? null;
    // 18 today is an adult; 18 tomorrow is still a child today.
    expect([ask("2009-03-02"), ask("2009-03-01"), ask("1988-05-17")]).toEqual([null, "NOT_A_MINOR", "NOT_A_MINOR"]);
    expect([ask("2027-03-02"), ask("not-a-date"), ask("2015-01-01", " ")]).toEqual(["BAD_BIRTH_DATE", "BAD_BIRTH_DATE", "BAD_NAME"]);
    expect([ask("2015-01-01", "ines okafor"), ask("2015-01-02", "Ines Okafor")]).toEqual(["DEPENDANT_EXISTS", null]);
  });

  it("keeps a dependant on the account while appointments are booked for them", () => {
    const d = { id: "dep_1", name: "Theo Okafor" };
    const for_ = (over: object) => appointment({ patientId: "dep_1", date: "2027-03-09", ...over });
    expect(removeDependantProblem(d, [for_({})], CLOCK)?.code).toBe("HAS_UPCOMING_APPOINTMENTS");
    expect(removeDependantProblem(d, [for_({ status: "cancelled" }), for_({ patientId: null }), for_({ date: "2026-11-03", status: "completed" })], CLOCK)).toBeNull();
  });
});

describe("declared faults", () => {
  const faults: CareFault[] = [
    { key: "slot", kind: "sold-out-on-commit", at: "commit-slot", clinicianId: "dr-a", date: "2027-03-09", time: "10:00" },
    { key: "price", kind: "price-changes-on-commit", at: "commit-price", clinicianId: "dr-a", planId: "plan-a" },
    { key: "slots", kind: "fails-once", at: "list-slots", clinicianId: "dr-b" },
    { key: "refill", kind: "fails-once", at: "request-refill", pharmacyId: "p1" },
  ];
  const slot = { clinicianId: "dr-a", date: "2027-03-09", time: "10:00", minutes: 20, step: 20 };

  it("a commit meets the slot fault when its appointment would cover the cell, and not otherwise", () => {
    expect(faultsMeeting(faults, "commit-slot", slot).map((f) => f.key)).toEqual(["slot"]);
    expect(faultsMeeting(faults, "commit-slot", { ...slot, time: "09:40", minutes: 40 })).toHaveLength(1);
    expect(faultsMeeting(faults, "commit-slot", { ...slot, time: "09:40" })).toEqual([]);
    expect(faultsMeeting(faults, "commit-slot", { ...slot, date: "2027-03-16" })).toEqual([]);
    expect(faultsMeeting(faults, "commit-slot", { ...slot, clinicianId: "dr-b" })).toEqual([]);
  });

  it("a commit meets the price fault for that clinician on that plan alone", () => {
    expect(faultsMeeting(faults, "commit-price", { clinicianId: "dr-a", planId: "plan-a" })).toHaveLength(1);
    expect(faultsMeeting(faults, "commit-price", { clinicianId: "dr-a", planId: "plan-b" })).toEqual([]);
    expect(faultsMeeting(faults, "commit-price", { clinicianId: "dr-a", planId: null })).toEqual([]);
    expect(faultsMeeting(faults, "list-slots", { clinicianId: "dr-b" })).toHaveLength(1);
    expect(faultsMeeting(faults, "request-refill", { pharmacyId: "p2" })).toEqual([]);
  });

  it("what a fault did stays done once it has happened, and only then", () => {
    expect(cellsLostToFaults(faults, new Set(), "dr-a", "2027-03-09")).toEqual([]);
    expect(cellsLostToFaults(faults, new Set(["slot"]), "dr-a", "2027-03-09")).toEqual(["10:00"]);
    expect(clinicianAfterFaults(clinician({ networks: ["plan-a", "plan-b"] }), faults, new Set()).networks).toEqual(["plan-a", "plan-b"]);
    expect(clinicianAfterFaults(clinician({ networks: ["plan-a", "plan-b"] }), faults, new Set(["price"])).networks).toEqual(["plan-b"]);
    expect(faultsTouching(faults, { clinicianId: "dr-a" }).map((f) => f.key)).toEqual(["slot", "price"]);
    expect(faultsTouching(faults, { pharmacyId: "p1" }).map((f) => f.key)).toEqual(["refill"]);
  });
});
