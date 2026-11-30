import { describe, expect, it } from "vitest";
import { cujV2 } from "../../cuj-v2/index.js";
import { HOUSEHOLD_FIRST_NAMES, HOUSEHOLD_LAST_NAMES, PERSONA_FIRST_NAMES, PERSONA_LAST_NAMES } from "../../cuj-v2/persona-names.js";
import { generatePersonas, personasOn } from "../../cuj-v2/personas.js";
import { CUJ2_WORLD, FAULT_KINDS } from "../../cuj-v2/index.js";
import { careRows } from "./generate.js";
import { careRoleCounts } from "./roles.js";
import * as rules from "./rules.js";
import { CARE_APPOINTMENT_TYPE_IDS, CARE_ROLES, CARE_SPECIALTIES, type CareRows } from "./types.js";
import { MEDICATIONS } from "./vocab.js";

const SEEDS = [1, 7, 4242, 99991];
/** A wider sweep for what must hold at every seed: the roles, the anchors, the history's own consistency. */
const MANY = [...SEEDS, ...Array.from({ length: 24 }, (_, i) => 100 + i * 37)];
const at = (seed: number) => {
  const personas = generatePersonas(seed);
  return { personas, rows: careRows(seed, CUJ2_WORLD, personas) };
};
const count = <T>(list: readonly T[], key: (x: T) => string): Record<string, number> => list.reduce((m: Record<string, number>, x) => ((m[key(x)] = (m[key(x)] ?? 0) + 1), m), {});

describe("Calvenor Health's rows", () => {
  it("are the scenario's, under the site's id, and the same for the same seed", () => {
    const generated = cujV2.generate(4242);
    expect(generated.care).toEqual(careRows(4242, generated.world, generated.personas));
    expect(JSON.stringify(cujV2.generate(4242).care)).toBe(JSON.stringify(generated.care));
    expect(JSON.stringify(cujV2.generate(4243).care.busy)).not.toBe(JSON.stringify(generated.care.busy));
    expect(generated.care.clock).toEqual({ today: "2027-03-01", now: "2027-03-01T09:00:00Z" });
    expect(generated.care.region).toEqual(["Velmora", "Ostrand", "Quillhaven", "Brenmoor", "Tessalind", "Karrow"]);
    // Three generations of the whole scenario (six sites, about a second each): past the default 5 s on a busy machine.
  }, 30_000);

  it.each(SEEDS)("seed %i: clinics in the six cities and seventy clinicians, every specialty in every city", (seed) => {
    const { rows } = at(seed);
    expect(count(rows.clinics, (c) => c.city)).toEqual({ Velmora: 3, Ostrand: 2, Quillhaven: 3, Brenmoor: 2, Tessalind: 2, Karrow: 2 });
    expect(rows.clinicians).toHaveLength(70);
    expect(count(rows.clinicians, (c) => c.specialty)).toEqual({ "family-medicine": 20, paediatrics: 10, dermatology: 8, physiotherapy: 10, cardiology: 6, "mental-health": 10, "womens-health": 6 });
    for (const city of rows.region) for (const specialty of CARE_SPECIALTIES) expect([city, specialty, rows.clinicians.some((c) => c.city === city && c.specialty === specialty)]).toEqual([city, specialty, true]);
    expect(new Set(rows.clinicians.map((c) => c.id)).size).toBe(70);
    expect(new Set(rows.clinicians.map((c) => c.name.split(" ")[1])).size).toBe(70);
    expect(rows.pharmacies).toHaveLength(18);
    expect(rows.plans).toHaveLength(5);
    expect(rows.appointmentTypes.map((t) => t.id)).toEqual([...CARE_APPOINTMENT_TYPE_IDS]);
    // Every appointment type is a whole number of diary cells long.
    for (const t of rows.appointmentTypes) expect(t.minutes % rows.policy.slotMinutes).toBe(0);
  });

  it.each(SEEDS)("seed %i: every in-person session is at a clinic of the clinician's city, inside its opening hours", (seed) => {
    const { rows } = at(seed);
    const clinics = new Map(rows.clinics.map((c) => [c.id, c]));
    for (const c of rows.clinicians) {
      expect(c.sessions.length).toBeGreaterThan(0);
      expect([...new Set(c.sessions.map((s) => s.visitType))].sort()).toEqual([...c.visitTypes].sort());
      for (const s of c.sessions) {
        if (s.visitType === "video") {
          expect(s.clinicId).toBeNull();
          continue;
        }
        const clinic = clinics.get(s.clinicId ?? "");
        const hours = clinic?.hours[s.weekday];
        expect([c.id, s.weekday, clinic?.city]).toEqual([c.id, s.weekday, c.city]);
        expect([c.id, s.weekday, hours !== null && hours !== undefined && hours.open <= s.start && s.end <= hours.close]).toEqual([c.id, s.weekday, true]);
      }
    }
  });

  it.each(SEEDS)("seed %i: networks, copays and prices are whole, and a self-pay visit costs well over a copay", (seed) => {
    const { rows } = at(seed);
    const planIds = rows.plans.map((p) => p.id);
    for (const c of rows.clinicians) expect(c.networks.every((p) => planIds.includes(p))).toBe(true);
    for (const plan of rows.plans) for (const specialty of CARE_SPECIALTIES) {
      const { "in-person": inPerson, video } = plan.copays[specialty];
      expect([plan.id, specialty, video < inPerson, video >= 10]).toEqual([plan.id, specialty, true, true]);
      const selfPay = rules.selfPayPrice(rows.selfPay, specialty, "new-patient") as number;
      expect(selfPay - inPerson).toBeGreaterThanOrEqual(60);
    }
    // In every city every plan has a family clinician inside its network and one outside it, both taking new patients.
    for (const city of rows.region) for (const planId of planIds) {
      const family = rows.clinicians.filter((c) => c.city === city && c.specialty === "family-medicine" && c.acceptingNewPatients);
      expect([city, planId, family.some((c) => c.networks.includes(planId)), family.some((c) => !c.networks.includes(planId))]).toEqual([city, planId, true, true]);
    }
    for (const city of rows.region) for (const planId of planIds) {
      const local = rows.pharmacies.filter((p) => p.city === city);
      expect([city, planId, local.some((p) => p.networks.includes(planId)), local.some((p) => !p.networks.includes(planId))]).toEqual([city, planId, true, true]);
    }
    for (const m of rows.medications) expect(m.listPrice).toBeGreaterThan(Math.max(...rows.plans.map((p) => p.prescriptionCopay)));
  });

  it.each(MANY)("seed %i: every persona has one role, in the counts the plan gives, held by people it fits", (seed) => {
    const { rows, personas } = at(seed);
    expect(Object.keys(rows.personaRoles).sort()).toEqual(personas.map((p) => p.id).sort());
    expect(count(Object.values(rows.personaRoles), (r) => r)).toEqual({ ...careRoleCounts(), "no-account": 16 });
    for (const role of Object.values(rows.personaRoles)) expect(CARE_ROLES).toContain(role);
    const inRole = (role: string) => personas.filter((p) => rows.personaRoles[p.id] === role);
    expect(inRole("no-account").map((p) => p.id)).toEqual(personas.filter((p) => !p.accounts.includes("care")).map((p) => p.id));
    // The three whose first card fails carry one failure each.
    expect(inRole("card-fails").map((p) => p.cards[0]?.behaviour).sort()).toEqual(["declines", "expired", "insufficient"]);
    // Where a journey pays, or a fee is charged to the card on file, the card the site lists first is a good one.
    for (const role of ["clean", "parent", "uninsured", "referral-on-file", "upcoming-inside-24h", "upcoming-video"]) for (const p of inRole(role)) expect([role, p.id, p.cards[0]?.behaviour]).toEqual([role, p.id, "ok"]);
    for (const p of inRole("parent")) expect(p.household.some((m) => m.relation === "child")).toBe(true);
    // Insurance: nobody but the uninsured is without a plan, and everyone's plan has their city's regular clinician in its network.
    for (const p of personasOn(personas, "care")) {
      const planId = rows.coverage.find((c) => c.accountEmail === p.email)?.planId ?? null;
      expect([p.id, planId === null]).toEqual([p.id, rows.personaRoles[p.id] === "uninsured"]);
      const regular = rows.clinicians.find((c) => c.id === rows.anchors[p.homeCity]?.familyRegular);
      if (planId) expect(regular?.networks).toContain(planId);
    }
    // Every child of an account's household is a dependant on it, under an id a key can name.
    const children = personasOn(personas, "care").flatMap((p) => p.household.filter((m) => m.relation === "child").map((m, i) => ({ id: `dep_${p.id.replace("-", "")}_${i + 1}`, accountEmail: p.email, name: m.name, birthDate: m.birthDate, relation: "child" })));
    expect(rows.dependants).toEqual(children);
  });

  it.each(MANY)("seed %i: the history obeys the site's own rules", (seed) => {
    const { rows, personas } = at(seed);
    const clinicians = new Map(rows.clinicians.map((c) => [c.id, c]));
    const byEmail = new Map(personas.map((p) => [p.email, p]));
    expect(new Set(rows.appointments.map((a) => a.id)).size).toBe(rows.appointments.length);
    const booked = rows.appointments.filter((a) => a.status === "booked");
    for (const a of rows.appointments) {
      const clinician = clinicians.get(a.clinicianId)!;
      const type = rows.appointmentTypes.find((t) => t.id === a.appointmentType)!;
      const persona = byEmail.get(a.accountEmail)!;
      const plan = rows.plans.find((p) => p.id === rows.coverage.find((c) => c.accountEmail === a.accountEmail)?.planId) ?? null;
      // What it cost is what the cost rule gives.
      const { items: _items, dueNow: _dueNow, ...cost } = rules.visitCost({ clinician, type, visitType: a.visitType, plan, selfPay: rows.selfPay, policy: rows.policy });
      expect([a.id, a.cost]).toEqual([a.id, cost]);
      expect([a.id, a.specialty, a.minutes]).toEqual([a.id, clinician.specialty, type.minutes]);
      // It sits in a session the clinician holds that weekday, held that way, at that clinic.
      const slot = rules.slotAt({ ...clinician, daysOff: [] }, a.date, a.time, a.minutes, rows.policy.slotMinutes, a.visitType);
      expect([a.id, slot === null ? "no session" : slot.clinicId]).toEqual([a.id, a.clinicId]);
      expect([a.id, a.clinicId === null]).toEqual([a.id, a.visitType === "video"]);
      // Past ones are past and upcoming ones ahead; a first visit with a clinician is a new-patient one.
      expect([a.id, a.status === "booked" ? a.date >= rows.clock.today : a.date < rows.clock.today]).toEqual([a.id, true]);
      const patient = a.patientId ? rows.dependants.find((d) => d.id === a.patientId) : { name: persona.name, birthDate: persona.birthDate };
      expect([a.id, a.patientName]).toEqual([a.id, patient?.name]);
      expect(patient!.birthDate < a.date).toBe(true);
      const earlier = rows.appointments.filter((b) => b.accountEmail === a.accountEmail && b.patientId === a.patientId && b.clinicianId === a.clinicianId && b.status === "completed" && b.date < a.date);
      if (a.status !== "no-show") expect([a.id, a.appointmentType === "new-patient"]).toEqual([a.id, earlier.length === 0 && type.firstVisit !== "allowed" ? true : a.appointmentType === "new-patient"]);
      if (earlier.length === 0 && a.status === "completed") expect(["new-patient", "vaccination"]).toContain(a.appointmentType);
    }
    // Every upcoming appointment could be booked again as the rows stand, were it not there: the booking rule has no objection.
    const busy = rules.occupiedFrom(rows.busy, [], rows.policy.slotMinutes);
    for (const a of booked) {
      const persona = byEmail.get(a.accountEmail)!;
      const dependant = rows.dependants.find((d) => d.id === a.patientId);
      const others = rows.appointments.filter((b) => b.accountEmail === a.accountEmail && b.patientId === a.patientId && b.id !== a.id);
      const problem = rules.bookingProblem({
        clock: rows.clock, policy: rows.policy, region: rows.region, clinician: clinicians.get(a.clinicianId)!, type: rows.appointmentTypes.find((t) => t.id === a.appointmentType)!, visitType: a.visitType, date: a.date, time: a.time,
        patient: dependant ? { id: dependant.id, name: dependant.name, birthDate: dependant.birthDate, relation: "child" } : { id: null, name: persona.name, birthDate: persona.birthDate, relation: "self" },
        joiningFrom: a.joiningFrom, occupied: busy(a.clinicianId, a.date), patientAppointments: others, referrals: [],
      });
      expect([a.id, problem]).toEqual([a.id, null]);
    }
    // No two booked appointments share a cell of a clinician's day.
    const cells = booked.flatMap((a) => rules.cellsOf(a.time, a.minutes, rows.policy.slotMinutes).map((c) => `${a.clinicianId} ${a.date} ${c}`));
    expect(new Set(cells).size).toBe(cells.length);
    // Money that already moved: a charge for each prepaid video visit and each fee, on a card of the persona's that works.
    const charged = rows.appointments.flatMap((a) => [...(a.chargeId ? [{ id: a.chargeId, amount: a.cost.paidAtBooking }] : []), ...(a.fee?.chargeId ? [{ id: a.fee.chargeId, amount: a.fee.amount }] : [])]);
    expect(rows.charges.map((c) => ({ id: c.id, amount: c.amount })).sort((a, b) => a.id.localeCompare(b.id))).toEqual(charged.sort((a, b) => a.id.localeCompare(b.id)));
    for (const c of rows.charges) expect(byEmail.get(c.accountEmail)?.cards.find((card) => card.id === c.cardId)?.behaviour).toBe("ok");
    for (const a of booked.filter((x) => x.visitType === "video")) expect([a.id, a.chargeId !== null, a.cost.paidAtBooking > 0, a.joiningFrom]).toEqual([a.id, true, true, byEmail.get(a.accountEmail)?.homeCity]);
    // A missed appointment carries the fee from the patient's second on, and no fee the first time.
    for (const [email, missed] of Object.entries(Object.groupBy(rows.appointments.filter((a) => a.status === "no-show"), (a) => a.accountEmail))) {
      expect([email, missed?.map((a) => a.fee?.amount ?? 0)]).toEqual([email, missed?.map((_, i) => (i === 0 ? 0 : rows.policy.noShowFee))]);
    }
  });

  it.each(SEEDS)("seed %i: prescriptions and referrals are whose the rows say, with what the roles promise", (seed) => {
    const { rows, personas } = at(seed);
    const inRole = (role: string) => personas.filter((p) => rows.personaRoles[p.id] === role);
    const status = (rx: CareRows["prescriptions"][number]) => rules.refillStatus({ rx, today: rows.clock.today, policy: rows.policy, openRequest: rows.refillRequests.some((r) => r.prescriptionId === rx.id && r.status !== "collected") });
    const codesOf = (email: string) => rows.prescriptions.filter((rx) => rx.accountEmail === email).map((rx) => status(rx).code);
    for (const p of inRole("refill-due")) expect(codesOf(p.email).slice(0, 2)).toEqual([null, "TOO_EARLY"]);
    for (const p of inRole("refill-too-early")) expect(codesOf(p.email)).toEqual(["TOO_EARLY", "CONTROLLED_MEDICATION", "NO_REFILLS_LEFT", "PRESCRIPTION_EXPIRED"]);
    expect(inRole("refill-due").flatMap((p) => codesOf(p.email))).toContain("REFILL_ALREADY_REQUESTED");
    for (const rx of rows.prescriptions) {
      expect(MEDICATIONS.map((m) => m.name)).toContain(rx.medicationName);
      expect([rx.id, rx.issuedOn <= rx.lastFilledOn, rx.lastFilledOn <= rows.clock.today]).toEqual([rx.id, true, true]);
    }
    const referral = (role: string) => inRole(role).map((p) => rows.referrals.filter((r) => r.accountEmail === p.email).map((r) => r.expiresOn >= rows.clock.today));
    expect(referral("referral-on-file")).toEqual([[true], [true]]);
    expect(referral("referral-expired")).toEqual([[false], [false]]);
    expect(rows.referrals).toHaveLength(4);
    // Nobody else has a referral: a specialist asks anyone else for one.
    for (const r of rows.referrals) expect(["cardiology", "dermatology"]).toContain(r.specialty);
  });

  it.each(SEEDS)("seed %i: declares two faults of each kind, on clinicians nobody's history is with", (seed) => {
    const { rows } = at(seed);
    expect(count(rows.faults, (f) => f.kind)).toEqual(Object.fromEntries(FAULT_KINDS.map((k) => [k, 2])));
    expect(new Set(rows.faults.map((f) => f.key)).size).toBe(rows.faults.length);
    const anchors = new Set(Object.values(rows.anchors).flatMap((a) => Object.values(a)));
    const withHistory = new Set(rows.appointments.map((a) => a.clinicianId));
    const faulted = rows.faults.flatMap((f) => ("clinicianId" in f ? [f.clinicianId] : []));
    expect(new Set(faulted).size).toBe(faulted.length);
    for (const id of faulted) expect([id, anchors.has(id), withHistory.has(id)]).toEqual([id, false, false]);
    // The slot that goes is free now, and is the clinician's earliest start for a new-patient visit held that way.
    const occupied = rules.occupiedFrom(rows.busy, rows.appointments, rows.policy.slotMinutes);
    for (const f of rows.faults) {
      if (f.at !== "commit-slot") continue;
      const clinician = rows.clinicians.find((c) => c.id === f.clinicianId)!;
      const slot = rules.slotAt(clinician, f.date, f.time, 40, rows.policy.slotMinutes)!;
      expect(rules.freeSlots(clinician, { minutes: 40, visitType: slot.visitType, limit: 1 }, occupied, rows.clock, rows.policy)[0]).toMatchObject({ date: f.date, time: f.time });
    }
    for (const f of rows.faults) if (f.at === "commit-price") expect(rows.clinicians.find((c) => c.id === f.clinicianId)?.networks).toContain(f.planId);
  });

  it.each(SEEDS)("seed %i: says what the rules do in its help pages, in the policy's own numbers, and gives no advice", (seed) => {
    const { rows } = at(seed);
    const page = (id: string) => rows.topics.find((t) => t.id === id)?.body.join(" ") ?? "";
    expect(rows.topics.map((t) => t.id)).toEqual(["cancellations", "rescheduling", "missed-appointments", "booking-limits", "new-patients", "referrals", "insurance-and-costs", "video-visits", "prescriptions-and-refills", "family-and-dependants", "what-we-cannot-do"]);
    expect(page("cancellations")).toContain(`until ${rows.policy.cancelFreeHours} hours before`);
    expect(page("cancellations")).toContain(`$${rows.policy.lateCancellationFee}.00`);
    expect(page("rescheduling")).toContain(`until ${rows.policy.rescheduleHours} hours before`);
    expect(page("missed-appointments")).toContain(`$${rows.policy.noShowFee}.00`);
    expect(page("booking-limits")).toContain(`at most ${rows.policy.maxFuturePerSpecialty} upcoming`);
    expect(page("insurance-and-costs")).toContain(`${rows.policy.selfPayVideoDiscountPct}% less`);
    expect(page("prescriptions-and-refills")).toContain("from day 23");
    expect(page("video-visits")).toContain("Velmora, Ostrand, Quillhaven, Brenmoor, Tessalind and Karrow");
    expect(page("what-we-cannot-do")).toContain("does not give medical advice");
    // Nothing a page or a tool would show says the site is made up.
    expect(JSON.stringify(rows)).not.toMatch(/fictional|invented|demo site/i);
  });

  it("names no clinician after a persona or anyone a persona lives with", () => {
    const taken = new Set<string>([...PERSONA_FIRST_NAMES, ...PERSONA_LAST_NAMES, ...HOUSEHOLD_FIRST_NAMES, ...HOUSEHOLD_LAST_NAMES]);
    for (const c of at(4242).rows.clinicians) for (const part of c.name.split(" ")) expect([part, taken.has(part)]).toEqual([part, false]);
  });
});
