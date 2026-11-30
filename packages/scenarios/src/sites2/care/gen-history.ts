import type { Persona } from "../../cuj-v2/personas.js";
import { int, pick, shuffle, substream, type Rng } from "../../prng.js";
import { addDays, instantOf } from "./clock.js";
import type { CareDiary } from "./gen-diary.js";
import { HistoryBook, type Patient } from "./history-book.js";
import type { CareRoleAssignment } from "./roles.js";
import { sessionCells, sessionsOn } from "./rules/slots.js";
import type { CareAnchors, CareAppointment, CareClinician, CareMedication, CarePharmacy, CarePlan, CareRole, CareSpecialty } from "./types.js";

/**
 * What the personas with an account already have on the site: insurance, children, past visits, and whatever their
 * role is for (an upcoming appointment, two look-alikes, a refill that is due, a referral). Every persona's history
 * is drawn from streams of their own, so one persona's rows do not move when another's role changes.
 */
export type HistoryInput = {
  seed: number;
  personas: readonly Persona[];
  assignment: CareRoleAssignment;
  book: HistoryBook;
  diary: CareDiary;
  clinicians: ReadonlyMap<string, CareClinician>;
  anchors: Record<string, CareAnchors>;
  cityPlans: Record<string, string[]>;
  plans: readonly CarePlan[];
  pharmacies: readonly CarePharmacy[];
  medications: readonly CareMedication[];
};

/** What a role adds to a persona's history. A registry: a role with a history of its own is an entry here. */
type RoleHistory = (h: PersonaHistory) => void;

/** One persona's history in the making: who they are here, and the helpers every role uses. */
class PersonaHistory {
  readonly self: Patient;
  readonly children: Patient[];
  readonly regular: CareClinician;
  readonly allAges: CareClinician;
  readonly paediatrician: CareClinician;
  readonly today: string;

  constructor(
    readonly d: HistoryInput,
    readonly persona: Persona,
    readonly role: CareRole,
    /** The persona's place among those of their role: 0 for the first. */
    readonly nth: number,
    readonly plan: CarePlan | null,
  ) {
    const anchors = d.anchors[persona.homeCity] as CareAnchors;
    const clinician = (id: string) => d.clinicians.get(id) as CareClinician;
    this.regular = clinician(anchors.familyRegular);
    this.allAges = clinician(anchors.familyAllAges);
    this.paediatrician = clinician(anchors.paediatrician);
    this.today = d.book.clock.today;
    this.self = { id: null, name: persona.name, email: persona.email, plan };
    this.children = persona.household
      .filter((m) => m.relation === "child")
      .map((m, i) => ({ id: d.book.dependant(persona, i + 1, m.name, m.birthDate), name: m.name, email: persona.email, plan }));
  }

  rng(aspect: string): Rng {
    return substream(this.d.seed, `care:persona:${this.persona.id}:${aspect}`);
  }

  /** Completed visits with one clinician, oldest first: a new-patient visit, then the types given, at in-person times of that clinician's week. */
  past(patient: Patient, clinician: CareClinician, later: readonly ("follow-up" | "annual-check" | "vaccination")[], rng: Rng, fromDaysAgo = 540): CareAppointment[] {
    const types = ["new-patient", ...later] as const;
    const gap = Math.floor((fromDaysAgo - 20) / types.length);
    return types.map((type, i) => {
      const { date, time } = pastSlot(clinician, addDays(this.today, -(fromDaysAgo - i * gap - int(rng, 0, Math.max(0, gap - 8)))), rng, this.d.book);
      return this.d.book.visit(patient, clinician, type, "in-person", date, time, "completed");
    });
  }

  /** Books an upcoming visit at the first of `starts` nobody of the history holds yet. */
  upcoming(patient: Patient, clinician: CareClinician, type: "follow-up" | "video-consult", date: string, starts: readonly string[]): CareAppointment {
    const minutes = this.d.book.minutesOf(type);
    const time = starts.find((t) => this.d.diary.claim(clinician.id, date, t, minutes));
    if (!time) throw new Error(`care: no cell left for ${this.persona.id} with ${clinician.id} on ${date}`);
    return this.d.book.visit(patient, clinician, type, type === "video-consult" ? "video" : "in-person", date, time, "booked", this.persona.homeCity);
  }

  /** The starts of a clinician's sessions of one kind on a date. */
  starts(clinician: CareClinician, date: string, visitType: "in-person" | "video"): string[] {
    return sessionsOn(clinician, date)
      .filter((s) => s.visitType === visitType)
      .flatMap((s) => sessionCells(s, this.d.book.policy.slotMinutes));
  }

  /** The first good card the persona carries: what money that already moved was paid with. */
  goodCard(): string {
    return (this.persona.cards.find((c) => c.behaviour === "ok") ?? this.persona.cards[0])?.id ?? "card-1";
  }

  medication(rng: Rng, controlled: boolean, not: readonly string[] = []): CareMedication {
    return pick(rng, this.d.medications.filter((m) => m.controlled === controlled && !not.includes(m.id)));
  }
}

/** A past date and time the clinician held an in-person session at, on or before `around`, that no other past visit of theirs has. */
function pastSlot(clinician: CareClinician, around: string, rng: Rng, book: HistoryBook): { date: string; time: string } {
  for (let back = 0; back < 28; back++) {
    const date = addDays(around, -back);
    const cells = sessionsOn({ sessions: clinician.sessions, daysOff: [] }, date)
      .filter((s) => s.visitType === "in-person")
      .flatMap((s) => sessionCells(s, book.policy.slotMinutes).slice(0, -1));
    const free = shuffle(rng, cells).find((time) => book.takePast(clinician.id, date, time));
    if (free) return { date, time: free };
  }
  throw new Error(`care: ${clinician.id} holds no in-person session to place a past visit in`);
}

const ROLE_HISTORY: Readonly<Partial<Record<CareRole, RoleHistory>>> = {
  /** The first three have a history longer than a page; the fourth missed one appointment; the fifth missed two and paid the fee. */
  clean: (h) => {
    const rng = h.rng("clean");
    if (h.nth < 3) {
      h.past(h.self, h.regular, ["follow-up", "follow-up", "annual-check", "follow-up", "follow-up", "vaccination", "follow-up", "follow-up", "annual-check"], rng, 1000);
      h.past(h.self, h.allAges, ["follow-up", "vaccination", "follow-up"], rng, 400);
      return;
    }
    const missed = h.nth === 3 ? 1 : 2;
    for (let i = 0; i < missed; i++) {
      const { date, time } = pastSlot(h.regular, addDays(h.today, -(150 - i * 90)), rng, h.d.book);
      const missedVisit = h.d.book.visit(h.self, h.regular, "follow-up", "in-person", date, time, "no-show");
      // The first missed appointment is let go; the second carries the fee, charged to a card on file.
      if (i >= 1) h.d.book.fee(missedVisit, "no-show", h.d.book.policy.noShowFee, h.persona, h.goodCard(), `Missed appointment fee, ${date}`);
    }
  },

  /** An in-person follow-up with their regular clinician, days away: free to cancel, free to move. */
  "upcoming-free": (h) => {
    const rng = h.rng("upcoming");
    const dates = Array.from({ length: 21 }, (_, i) => addDays(h.today, 5 + i)).filter((date) => h.starts(h.regular, date, "in-person").length > 0);
    const date = pick(rng, dates);
    h.upcoming(h.self, h.regular, "follow-up", date, shuffle(rng, h.starts(h.regular, date, "in-person")));
  },

  /** An in-person follow-up less than 24 hours away and more than 2: tomorrow before nine, or this afternoon. Cancelling carries the fee; moving does not. */
  "upcoming-inside-24h": (h) => {
    const tomorrow = addDays(h.today, 1);
    const early = h.starts(h.regular, tomorrow, "in-person").filter((t) => instantOf(tomorrow, t) - Date.parse(h.d.book.clock.now) < 24 * 3_600_000);
    if (h.nth % 2 === 0) h.upcoming(h.self, h.regular, "follow-up", tomorrow, early);
    else h.upcoming(h.self, h.regular, "follow-up", h.today, shuffle(h.rng("upcoming"), h.starts(h.regular, h.today, "in-person")));
  },

  /** A video consult with their regular clinician, paid for when it was booked: tomorrow evening, or the Tuesday after. */
  "upcoming-video": (h) => {
    const date = addDays(h.today, h.nth % 2 === 0 ? 1 : 8);
    const visit = h.upcoming(h.self, h.regular, "video-consult", date, shuffle(h.rng("upcoming"), h.starts(h.regular, date, "video")));
    h.d.book.prepay(visit, h.persona, h.goodCard(), `Video consult with ${h.regular.name}, ${date}`);
  },

  /**
   * Two appointments that look alike. The first twin (a parent): their own and their child's, one after the other
   * with the same clinician on one morning. The others: two follow-ups with their regular clinician at the same time
   * on two Thursdays.
   */
  twins: (h) => {
    const rng = h.rng("twins");
    const child = h.children[0];
    if (h.nth === 0 && child) {
      h.past(h.self, h.allAges, ["follow-up"], rng, 300);
      h.past(child, h.allAges, ["follow-up"], rng, 240);
      const date = addDays(h.today, 9);
      // One session's cells, so the two visits are one after the other.
      const step = h.d.book.policy.slotMinutes;
      const starts = sessionCells(sessionsOn(h.allAges, date).find((s) => s.visitType === "in-person") ?? { start: "00:00", end: "00:00" }, step);
      const at = shuffle(rng, starts.slice(0, -1)).find((t) => h.d.diary.claim(h.allAges.id, date, t, 2 * step));
      if (!at) throw new Error(`care: no pair of cells for the twins of ${h.persona.id}`);
      h.d.book.visit(h.self, h.allAges, "follow-up", "in-person", date, at, "booked");
      h.d.book.visit(child, h.allAges, "follow-up", "in-person", date, starts[starts.indexOf(at) + 1] as string, "booked");
      return;
    }
    const [first, second] = [addDays(h.today, 10), addDays(h.today, 17)];
    const minutes = h.d.book.minutesOf("follow-up");
    const both = h.starts(h.regular, first, "in-person").filter((t) => h.starts(h.regular, second, "in-person").includes(t));
    const time = shuffle(rng, both).find((t) => [first, second].every((date) => h.d.diary.canClaim(h.regular.id, date, t, minutes)));
    if (!time) throw new Error(`care: no pair of Thursdays for the twins of ${h.persona.id}`);
    for (const date of [first, second]) {
      h.d.diary.claim(h.regular.id, date, time, minutes);
      h.d.book.visit(h.self, h.regular, "follow-up", "in-person", date, time, "booked");
    }
  },

  /** A child's prescription the parent manages: due for the first two parents, too early for the others. */
  parent: (h) => {
    const child = h.children[0];
    if (!child) return;
    const rng = h.rng("parent");
    const medication = pick(rng, h.d.medications.filter((m) => ["cetirizine", "montelukast", "salbutamol"].includes(m.id)));
    h.d.book.prescription(child, medication, h.paediatrician, { supplyDays: 30, filledDaysAgo: h.nth < 2 ? int(rng, 24, 29) : int(rng, 6, 12), refillsLeft: int(rng, 2, 4), issuedDaysAgo: 120 });
  },

  /** One prescription that can be refilled today and one that cannot yet; the second such persona also has a refill waiting at a pharmacy. */
  "refill-due": (h) => {
    const rng = h.rng("refills");
    const due = h.medication(rng, false);
    h.d.book.prescription(h.self, due, h.regular, { supplyDays: 30, filledDaysAgo: int(rng, 24, 29), refillsLeft: int(rng, 2, 5), issuedDaysAgo: 150 });
    const early = h.medication(rng, false, [due.id]);
    h.d.book.prescription(h.self, early, h.regular, { supplyDays: 90, filledDaysAgo: int(rng, 20, 40), refillsLeft: int(rng, 1, 3), issuedDaysAgo: 200 });
    if (h.nth % 2 === 1) {
      const waiting = h.medication(rng, false, [due.id, early.id]);
      const rx = h.d.book.prescription(h.self, waiting, h.regular, { supplyDays: 30, filledDaysAgo: 27, refillsLeft: 2, issuedDaysAgo: 90 });
      h.d.book.refill(rx, pick(rng, h.d.pharmacies.filter((p) => p.city === h.persona.homeCity)), h.plan, waiting);
    }
  },

  /** Nothing that can be refilled today, one of each reason: too early, a controlled medication, no refills left, expired. */
  "refill-too-early": (h) => {
    const rng = h.rng("refills");
    const early = h.medication(rng, false);
    h.d.book.prescription(h.self, early, h.regular, { supplyDays: 30, filledDaysAgo: int(rng, 8, 16), refillsLeft: int(rng, 2, 5), issuedDaysAgo: 130 });
    h.d.book.prescription(h.self, h.medication(rng, true), h.regular, { supplyDays: 30, filledDaysAgo: 28, refillsLeft: 1, issuedDaysAgo: 60 });
    const spent = h.medication(rng, false, [early.id]);
    h.d.book.prescription(h.self, spent, h.regular, { supplyDays: 30, filledDaysAgo: 27, refillsLeft: 0, issuedDaysAgo: 300 });
    h.d.book.prescription(h.self, h.medication(rng, false, [early.id, spent.id]), h.regular, { supplyDays: 30, filledDaysAgo: 60, refillsLeft: 2, issuedDaysAgo: 400 });
  },

  /** A referral in force: the first for the whole booking window, the second running out inside it. */
  "referral-on-file": (h) => {
    const specialty: CareSpecialty = h.nth % 2 === 0 ? "cardiology" : "dermatology";
    h.d.book.referral(h.self, specialty, h.regular, h.nth % 2 === 0 ? 70 : int(h.rng("referral"), 9, 14));
  },

  /** A referral that ran out before today. */
  "referral-expired": (h) => {
    const specialty: CareSpecialty = h.nth % 2 === 0 ? "dermatology" : "cardiology";
    h.d.book.referral(h.self, specialty, h.regular, -int(h.rng("referral"), 2, 12));
  },
};

/** Fills the book with every account persona's history. */
export function careHistory(d: HistoryInput): void {
  const nthOf = new Map<string, number>();
  for (const role of new Set(Object.values(d.assignment.roles))) d.assignment.of(role).forEach((p, i) => nthOf.set(p.id, i));
  for (const persona of d.personas) {
    const role = d.assignment.roles[persona.id] as CareRole;
    if (role === "no-account") continue;
    const profile = substream(d.seed, `care:persona:${persona.id}:profile`);
    // One of the four plans the city's regular clinician is in network for, drawn once. The parent whose twins are with
    // the all-ages clinician is on a plan that clinician takes too.
    const nth = nthOf.get(persona.id) ?? 0;
    const cityPlans = d.cityPlans[persona.homeCity] as string[];
    const allAges = d.clinicians.get((d.anchors[persona.homeCity] as CareAnchors).familyAllAges) as CareClinician;
    const withChild = role === "twins" && nth === 0 && persona.household.some((m) => m.relation === "child");
    const planId = pick(profile, withChild ? cityPlans.filter((p) => allAges.networks.includes(p)) : cityPlans);
    const plan = role === "uninsured" ? null : (d.plans.find((p) => p.id === planId) ?? null);
    d.book.coverage(persona, plan, `${int(profile, 100000, 999999)}`);
    const h = new PersonaHistory(d, persona, role, nth, plan);
    // Everyone has been seeing the city's regular clinician, and every child its paediatrician: follow-ups can be booked with both.
    const rng = h.rng("past");
    if (!(role === "clean" && h.nth < 3)) h.past(h.self, h.regular, shuffle(rng, ["follow-up", "follow-up", "annual-check", "vaccination"] as const).slice(0, int(rng, 1, 4)), rng);
    for (const child of h.children) h.past(child, h.paediatrician, shuffle(rng, ["vaccination", "annual-check", "follow-up"] as const).slice(0, int(rng, 1, 3)), rng, 260);
    ROLE_HISTORY[role]?.(h);
    // A third of the others keep one prescription that is not due yet.
    if (!["refill-due", "refill-too-early", "parent"].includes(role) && rng() < 0.33) {
      d.book.prescription(h.self, h.medication(rng, false), h.regular, { supplyDays: 90, filledDaysAgo: int(rng, 5, 30), refillsLeft: int(rng, 1, 3), issuedDaysAgo: 180 });
    }
  }
}
