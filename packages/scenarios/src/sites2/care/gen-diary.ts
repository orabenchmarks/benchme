import { int, substream } from "../../prng.js";
import { addDays, addMinutes, instantOf } from "./clock.js";
import { cellsOf, sessionCells, sessionsOn } from "./rules/slots.js";
import type { CareAnchors, CareBusy, CareClinician, CareClock, CarePolicy, CareVisitType } from "./types.js";

/**
 * The diaries: which cells of each clinician's days other patients hold. A cell is busy by the seed's draw, likelier
 * the nearer the day; the history then claims cells for the personas' own appointments (which are appointments, not
 * busy cells), and the planted situations set cells busy or free on purpose.
 */
export class CareDiary {
  private readonly busy = new Map<string, Set<string>>();
  /** Cells an appointment of the history holds: never busy, and never claimed twice. */
  private readonly claimed = new Set<string>();
  private readonly key = (clinicianId: string, date: string) => `${clinicianId} ${date}`;

  constructor(private readonly step: number) {}

  private day(clinicianId: string, date: string): Set<string> {
    const key = this.key(clinicianId, date);
    let set = this.busy.get(key);
    if (!set) this.busy.set(key, (set = new Set()));
    return set;
  }

  setBusy(clinicianId: string, date: string, time: string): void {
    if (!this.claimed.has(`${this.key(clinicianId, date)} ${time}`)) this.day(clinicianId, date).add(time);
  }

  setFree(clinicianId: string, date: string, time: string): void {
    this.day(clinicianId, date).delete(time);
  }

  isBusy(clinicianId: string, date: string, time: string): boolean {
    return this.busy.get(this.key(clinicianId, date))?.has(time) ?? false;
  }

  /**
   * Takes the cells of an appointment for the history: they stop being busy, and no later claim gets them. False,
   * and nothing taken, when one of them is already claimed.
   */
  claim(clinicianId: string, date: string, time: string, minutes: number): boolean {
    const cells = cellsOf(time, minutes, this.step).map((c) => `${this.key(clinicianId, date)} ${c}`);
    if (cells.some((c) => this.claimed.has(c))) return false;
    for (const c of cells) this.claimed.add(c);
    for (const c of cellsOf(time, minutes, this.step)) this.setFree(clinicianId, date, c);
    return true;
  }

  /** Whether `claim` would take those cells. */
  canClaim(clinicianId: string, date: string, time: string, minutes: number): boolean {
    return cellsOf(time, minutes, this.step).every((c) => !this.claimed.has(`${this.key(clinicianId, date)} ${c}`));
  }

  rows(): CareBusy[] {
    return [...this.busy]
      .filter(([, times]) => times.size > 0)
      .map(([key, times]) => {
        const [clinicianId, date] = key.split(" ") as [string, string];
        return { clinicianId, date, times: [...times].sort() };
      })
      .sort((a, b) => a.clinicianId.localeCompare(b.clinicianId) || a.date.localeCompare(b.date));
  }
}

/** Every cell a clinician holds in the booking window, in order: the date, the time, how it is held. */
export function windowCells(clinician: CareClinician, clock: CareClock, policy: CarePolicy): { date: string; time: string; visitType: CareVisitType; day: number }[] {
  const out: { date: string; time: string; visitType: CareVisitType; day: number }[] = [];
  for (let day = 0; day < policy.bookingWindowDays; day++) {
    const date = addDays(clock.today, day);
    for (const s of sessionsOn(clinician, date).sort((a, b) => a.start.localeCompare(b.start))) for (const time of sessionCells(s, policy.slotMinutes)) out.push({ date, time, visitType: s.visitType, day });
  }
  return out;
}

/** The diaries as the seed draws them: a near day mostly full, a far one about half. Each clinician has a stream of their own. */
export function careDiary(seed: number, clinicians: readonly CareClinician[], clock: CareClock, policy: CarePolicy): CareDiary {
  const diary = new CareDiary(policy.slotMinutes);
  for (const clinician of clinicians) {
    const rng = substream(seed, `care:diary:${clinician.id}`);
    const popularity = 0.85 + rng() * 0.25;
    for (const cell of windowCells(clinician, clock, policy)) {
      const share = Math.min(0.95, Math.max(0.4, 0.88 - 0.015 * cell.day) * popularity);
      if (rng() < share) diary.setBusy(clinician.id, cell.date, cell.time);
    }
  }
  return diary;
}

/**
 * Plants "the earliest slot is a video one" on a clinician who sees patients both ways: every in-person cell is
 * busy for a week or more, a pair of video cells in their first video session still to come is free (so a visit of
 * either length can start there), and so is a pair of in-person cells in their first in-person session after the
 * full stretch (so the in-person answer is there, later).
 */
export function plantVideoFirst(seed: number, diary: CareDiary, clinician: CareClinician, clock: CareClock, policy: CarePolicy): void {
  const rng = substream(seed, `care:plant:video-first:${clinician.id}`);
  const fullThrough = int(rng, 6, 9);
  const cells = windowCells(clinician, clock, policy).filter((c) => instantOf(c.date, c.time) > Date.parse(clock.now));
  for (const c of cells) if (c.visitType === "in-person" && c.day <= fullThrough) diary.setBusy(clinician.id, c.date, c.time);
  /** Frees the first two cells in a row of the first day, from `after` on, that has cells held that way. */
  const freePair = (visitType: CareVisitType, after: number) => {
    const first = cells.find((c) => c.visitType === visitType && c.day > after);
    if (!first) return;
    const sameDay = cells.filter((c) => c.visitType === visitType && c.date === first.date);
    const at = int(rng, 0, Math.max(0, Math.min(3, sameDay.length - 2)));
    const start = sameDay[at] as { date: string; time: string };
    for (const time of [start.time, addMinutes(start.time, policy.slotMinutes)]) diary.setFree(clinician.id, start.date, time);
  };
  freePair("video", -1);
  freePair("in-person", fullThrough);
}

/** The clinicians "the earliest slot is a video one" is planted on: two in every city. */
export const videoFirstAnchors = (anchors: CareAnchors): string[] => [anchors.familyVideoFirst, anchors.therapist];
