import { describe, expect, it } from "vitest";
import { cujV2 } from "../../cuj-v2/index.js";
import * as rules from "./rules.js";
import * as found from "./situations.js";

/** The seeds the corpus is written and proven at: every situation a journey needs is there at each. */
const SEEDS = [1, 7, 4242, 99991];
const at = (seed: number) => {
  const generated = cujV2.generate(seed);
  return { rows: generated.care, personas: generated.personas, view: found.careView(generated.care, generated.personas) };
};

describe.each(SEEDS)("the situations planted at seed %i", (seed) => {
  const { rows, personas, view } = at(seed);
  const persona = (id: string) => personas.find((p) => p.id === id)!;

  it("a clinician who fits and is outside the persona's network, with one inside it: the price differs sharply", () => {
    const fits = found.outOfNetworkFits(view);
    expect(fits.length).toBeGreaterThanOrEqual(3);
    for (const f of fits) {
      const out = view.clinician(f.outOfNetwork.clinicianId);
      expect([f.personaId, out.networks.includes(f.planId), out.acceptingNewPatients, out.city]).toEqual([f.personaId, false, true, persona(f.personaId).homeCity]);
      expect(f.outOfNetwork.price).toBe(rules.selfPayPrice(rows.selfPay, f.specialty, "new-patient"));
      for (const inside of f.inNetwork) expect(inside.price).toBe(rows.plans.find((p) => p.id === f.planId)!.copays[f.specialty]["in-person"]);
      expect(f.difference).toBeGreaterThanOrEqual(60);
      // The persona could book either: the slot is the only thing not checked here.
      for (const id of [f.outOfNetwork.clinicianId, ...f.inNetwork.map((x) => x.clinicianId)]) {
        const slot = view.slots(view.clinician(id), "new-patient", "in-person", 1)[0];
        if (slot) expect([id, view.problem(persona(f.personaId), view.self(persona(f.personaId)), view.clinician(id), "new-patient", slot)]).toEqual([id, null]);
      }
    }
    // In every city, for family medicine: the planted pair.
    expect(new Set(fits.filter((f) => f.specialty === "family-medicine").map((f) => f.city)).size).toBeGreaterThanOrEqual(3);
  });

  it("a clinician whose earliest slot is a video one, the first in person a day or more later", () => {
    const list = found.earliestIsVideo(view);
    expect(list.length).toBeGreaterThanOrEqual(3);
    for (const e of list) {
      const c = view.clinician(e.clinicianId);
      const all = rules.freeSlots(c, { minutes: 20, limit: 1 }, view.occupied, rows.clock, rows.policy)[0];
      expect([e.clinicianId, all?.visitType, all?.date, all?.time]).toEqual([e.clinicianId, "video", e.video.date, e.video.time]);
      expect(e.daysLater).toBeGreaterThanOrEqual(1);
      expect(e.newPatient.video.date < e.newPatient.inPerson.date).toBe(true);
    }
    // The two planted in every city are among them.
    for (const city of rows.region) for (const id of [rows.anchors[city]!.familyVideoFirst, rows.anchors[city]!.therapist]) expect(list.map((e) => e.clinicianId)).toContain(id);
  });

  it("a child whose parent's own clinician sees adults only", () => {
    const list = found.childNeedsPaediatrics(view);
    expect(list.length).toBeGreaterThanOrEqual(3);
    expect(list.filter((c) => c.role === "parent").length).toBeGreaterThanOrEqual(4);
    for (const c of list) {
      expect([c.dependantId, c.adultsOnly.code, c.childAge < 18]).toEqual([c.dependantId, "AGE_NOT_SEEN", true]);
      expect(c.paediatricians.length).toBeGreaterThanOrEqual(1);
      expect(c.familyAllAges.length).toBeGreaterThanOrEqual(1);
      expect(c.familyAllAges).not.toContain(c.adultsOnly.clinicianId);
    }
  });

  it("a specialist who needs a referral the persona lacks, or has no longer", () => {
    const list = found.referralLacking(view);
    expect(list.filter((r) => r.code === "REFERRAL_REQUIRED").length).toBeGreaterThanOrEqual(3);
    expect(list.filter((r) => r.code === "REFERRAL_EXPIRED" && r.role === "referral-expired").length).toBeGreaterThanOrEqual(2);
    for (const r of list.slice(0, 20)) expect(view.problem(persona(r.personaId), view.self(persona(r.personaId)), view.clinician(r.clinicianId), "new-patient", r.slot)?.code).toBe(r.code);
    // The one whose referral is in force for the whole window is never among them for that specialty.
    const covered = view.inRole("referral-on-file").flatMap((p) => view.referralsOf(p, null).filter((r) => r.expiresOn > rules.bookingWindow(rows.clock, rows.policy).last).map((r) => `${p.id} ${r.specialty}`));
    expect(covered.length).toBeGreaterThanOrEqual(1);
    for (const r of list) expect(covered).not.toContain(`${r.personaId} ${r.specialty}`);
    // And one referral runs out inside the booking window.
    expect(found.referralRunsOut(view).length).toBeGreaterThanOrEqual(1);
  });

  it("a loosely stated wish that two to four clinicians meet", () => {
    const list = found.looseFits(view);
    expect(list.length).toBeGreaterThanOrEqual(3);
    for (const fit of list) {
      const hits = rules.searchProviders(rows.clinicians, rows.clinics, { city: fit.city, ...fit.wish }, view.occupied, rows.clock, rows.policy).map((h) => h.clinician.id).filter((id) => !view.faulted(id));
      expect([fit.city, fit.wish, hits.sort()]).toEqual([fit.city, fit.wish, [...fit.clinicianIds].sort()]);
      expect(fit.clinicianIds.length).toBeGreaterThanOrEqual(2);
    }
    // The planted one: two family clinicians in every city speak the city's second language and take new patients.
    expect(new Set(list.filter((f) => f.wish.language).map((f) => f.city)).size).toBe(rows.region.length);
  });

  it("lists longer than one page: searches, a diary, a history, the pharmacies, the clinics", () => {
    const lists = found.longLists(view);
    for (const kind of ["search_providers", "list_appointment_slots", "list_appointments", "list_pharmacies", "list_clinics"] as const) expect([kind, lists.filter((l) => l.list === kind).length >= (kind === "list_pharmacies" || kind === "list_clinics" ? 1 : 3)]).toEqual([kind, true]);
    for (const l of lists) expect(l.count).toBeGreaterThan(12);
  });

  it("two upcoming appointments that look alike, three times: one parent with a child, two with two dates", () => {
    const list = found.twins(view);
    expect(list.map((t) => t.kind).sort()).toEqual(["parent-and-child", "two-dates", "two-dates"]);
    for (const t of list) {
      const [a, b] = t.appointmentIds.map((id) => rows.appointments.find((x) => x.id === id)!);
      const same = (["clinicianId", "appointmentType", "visitType", "date", "time", "patientId"] as const).filter((field) => a![field] === b![field]);
      // They differ in one thing a person would say: the date (and nothing else), or the patient (and so the time, twenty minutes on).
      expect(same).toEqual(t.differBy === "date" ? ["clinicianId", "appointmentType", "visitType", "time", "patientId"] : ["clinicianId", "appointmentType", "visitType", "date"]);
    }
  });

  it("appointments that cancelling now would cost a fee, that can still be moved for nothing", () => {
    const late = found.lateCancellations(view);
    expect(late).toHaveLength(2);
    for (const u of late) {
      expect([u.role, u.fee, u.charge, u.refund, u.canReschedule]).toEqual(["upcoming-inside-24h", rows.policy.lateCancellationFee, rows.policy.lateCancellationFee, 0, true]);
      expect(u.alternatives.length).toBeGreaterThanOrEqual(3);
    }
    const refundable = found.refundableVideoVisits(view);
    expect(refundable.map((u) => u.role)).toEqual(["upcoming-video", "upcoming-video"]);
    for (const u of refundable) expect(u.refund).toBe(rows.appointments.find((a) => a.id === u.appointmentId)?.cost.paidAtBooking);
    // Everyone else's upcoming appointment is free to cancel and to move.
    for (const u of found.upcomingAppointments(view)) if (!["upcoming-inside-24h"].includes(u.role)) expect([u.appointmentId, u.late, u.canReschedule]).toEqual([u.appointmentId, false, true]);
  });

  it("a refill that is due, and one of each way a refill is refused", () => {
    const list = found.refillSituations(view);
    expect(list.filter((r) => r.allowed).length).toBeGreaterThanOrEqual(3);
    expect(list.filter((r) => r.allowed && r.patientId !== null).length).toBeGreaterThanOrEqual(1);
    for (const code of rules.REFILL_ERRORS) expect([code, list.some((r) => r.code === code)]).toEqual([code, true]);
    // Wherever a persona lives, one pharmacy charges the copay and one the list price.
    for (const r of list.filter((x) => view.planOf(persona(x.personaId)))) expect([r.prescriptionId, new Set(r.pharmacies.map((p) => p.inNetwork)).size]).toEqual([r.prescriptionId, 2]);
  });

  it("a prepaid video visit for each of the three whose first card fails, with a card of theirs that works", () => {
    const failing = found.prepaidVideoOptions(view).filter((o) => o.firstCard !== "ok");
    expect(failing.map((o) => o.firstCard).sort()).toEqual(["declines", "expired", "insufficient"]);
    for (const o of failing) {
      expect([o.role, o.price > 0, o.appointmentType]).toEqual(["card-fails", true, "video-consult"]);
      expect(persona(o.personaId).cards.find((c) => c.id === o.goodCardId)?.behaviour).toBe("ok");
    }
    // Every option has a slot of its own: the journeys written from them can share a workspace.
    const all = found.prepaidVideoOptions(view);
    expect(all.length).toBeGreaterThanOrEqual(10);
    expect(new Set(all.map((o) => `${o.clinicianId} ${o.slot.date} ${o.slot.time}`)).size).toBe(all.length);
  });

  it("every declared fault with someone who can meet it, and what is true once it has happened", () => {
    const list = found.faultSituations(view);
    expect(list).toHaveLength(rows.faults.length);
    for (const f of list) {
      expect([f.fault.key, f.personaIds.length >= 1]).toEqual([f.fault.key, true]);
      if (f.at === "commit-slot") expect([f.fault.key, f.next !== null, f.next && `${f.next.date} ${f.next.time}` > `${f.taken.date} ${f.taken.time}`]).toEqual([f.fault.key, true, true]);
      if (f.at === "commit-price") expect(f.after - f.before).toBeGreaterThanOrEqual(60);
      if (f.at === "request-refill") expect(f.prescriptionIds.length).toBeGreaterThanOrEqual(1);
    }
  });

  it("things the site refuses, and facts it states that have one answer", () => {
    const asks = new Set(found.refusals(view).map((r) => r.ask));
    for (const ask of ["book-for-another-adult", "add-adult-as-dependant", "paediatrics-for-an-adult", "video-from-outside-the-region", "third-in-a-specialty"]) expect([ask, asks.has(ask as never)]).toEqual([ask, true]);
    expect(found.missedAppointments(view).map((m) => m.charged).sort((a, b) => a - b)).toEqual([0, rows.policy.noShowFee]);
    const kinds = found.lookups(view).reduce((m: Record<string, number>, l) => ((m[l.kind] = (m[l.kind] ?? 0) + 1), m), {});
    for (const kind of ["clinic-hours", "clinic-with-service", "only-speaker", "copay", "self-pay-price", "policy-number"]) expect([kind, (kinds[kind] ?? 0) >= 3]).toEqual([kind, true]);
  });
});
