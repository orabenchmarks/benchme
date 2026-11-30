import { addDays, addMinutes, bookingWindow, instantOf, minutesOf, timeOf, weekdayOf } from "../clock.js";
import type { CareAppointment, CareBusy, CareClinician, CareClock, CarePolicy, CareSession, CareVisitType } from "../types.js";

/**
 * A clinician's diary. Their week is a set of sessions; a session is cut into cells of `policy.slotMinutes`; an
 * appointment takes as many cells in a row as its type is long, all within one session. A start is free when every
 * cell it would take is: not held by another patient (`busy`), not booked, and not already past.
 */

/** A start that can be booked: when, how, and where. */
export interface CareSlot {
  clinicianId: string;
  date: string;
  time: string;
  endTime: string;
  visitType: CareVisitType;
  /** The clinic of an in-person slot; null for video. */
  clinicId: string | null;
}

/** The cells of one clinician's day that are not free, by start time. */
export type CareOccupied = (clinicianId: string, date: string) => ReadonlySet<string>;

/** The starts of a session's cells: every `step` minutes from its start, each ending by its end. */
export function sessionCells(session: Pick<CareSession, "start" | "end">, step: number): string[] {
  const cells: string[] = [];
  for (let m = minutesOf(session.start); m + step <= minutesOf(session.end); m += step) cells.push(timeOf(m));
  return cells;
}

/** The sessions a clinician holds on a date: none on a day off. */
export function sessionsOn(clinician: Pick<CareClinician, "sessions" | "daysOff">, date: string): CareSession[] {
  if (clinician.daysOff.includes(date)) return [];
  const weekday = weekdayOf(date);
  return clinician.sessions.filter((s) => s.weekday === weekday);
}

/** The cells an appointment of `minutes` starting at `time` takes. */
export function cellsOf(time: string, minutes: number, step: number): string[] {
  return Array.from({ length: Math.ceil(minutes / step) }, (_, i) => addMinutes(time, i * step));
}

/**
 * The slot an appointment of `minutes` at `time` on `date` would be, whether or not it is free: null when the
 * clinician holds no session that day with room for it from that start, or holds it the other way (`visitType`).
 */
export function slotAt(clinician: CareClinician, date: string, time: string, minutes: number, step: number, visitType?: CareVisitType): CareSlot | null {
  for (const session of sessionsOn(clinician, date)) {
    if (visitType && session.visitType !== visitType) continue;
    const cells = sessionCells(session, step);
    if (cellsOf(time, minutes, step).every((c) => cells.includes(c))) {
      return { clinicianId: clinician.id, date, time, endTime: addMinutes(time, minutes), visitType: session.visitType, clinicId: session.clinicId };
    }
  }
  return null;
}

export type FreeSlotQuery = {
  /** First and last date to look at; clipped to the booking window. */
  from?: string;
  to?: string;
  /** The length of the appointment the slots are for. */
  minutes: number;
  visitType?: CareVisitType;
  /** Stop after this many: the earliest ones. */
  limit?: number;
};

/** A clinician's free starts for an appointment of that length, earliest first. */
export function freeSlots(clinician: CareClinician, q: FreeSlotQuery, occupied: CareOccupied, clock: CareClock, policy: CarePolicy): CareSlot[] {
  const window = bookingWindow(clock, policy);
  const first = q.from && q.from > window.first ? q.from : window.first;
  const last = q.to && q.to < window.last ? q.to : window.last;
  const now = Date.parse(clock.now);
  const step = policy.slotMinutes;
  const out: CareSlot[] = [];
  for (let date = first; date <= last; date = addDays(date, 1)) {
    const taken = occupied(clinician.id, date);
    const sessions = sessionsOn(clinician, date)
      .filter((s) => !q.visitType || s.visitType === q.visitType)
      .sort((a, b) => a.start.localeCompare(b.start));
    for (const session of sessions) {
      const cells = sessionCells(session, step);
      for (const time of cells) {
        if (instantOf(date, time) <= now) continue;
        const needed = cellsOf(time, q.minutes, step);
        if (!needed.every((c) => cells.includes(c) && !taken.has(c))) continue;
        out.push({ clinicianId: clinician.id, date, time, endTime: addMinutes(time, q.minutes), visitType: session.visitType, clinicId: session.clinicId });
        if (q.limit !== undefined && out.length >= q.limit) return out;
      }
    }
  }
  return out;
}

/** The earliest free start for an appointment of that length, in person and by video: what a results list shows. */
export function nextAvailable(clinician: CareClinician, minutes: number, occupied: CareOccupied, clock: CareClock, policy: CarePolicy): Record<CareVisitType, CareSlot | null> {
  const first = (visitType: CareVisitType) => (clinician.visitTypes.includes(visitType) ? (freeSlots(clinician, { minutes, visitType, limit: 1 }, occupied, clock, policy)[0] ?? null) : null);
  return { "in-person": first("in-person"), video: first("video") };
}

/**
 * What is not free, from rows: the cells other patients hold and the cells of every booked appointment. `except`
 * leaves one appointment out: the one being moved, whose own cells are not in its way.
 */
export function occupiedFrom(busy: readonly CareBusy[], appointments: readonly Pick<CareAppointment, "id" | "clinicianId" | "date" | "time" | "minutes" | "status">[], step: number, except?: string): CareOccupied {
  const cells = new Map<string, Set<string>>();
  const at = (clinicianId: string, date: string) => {
    const key = `${clinicianId} ${date}`;
    let set = cells.get(key);
    if (!set) cells.set(key, (set = new Set()));
    return set;
  };
  for (const b of busy) for (const t of b.times) at(b.clinicianId, b.date).add(t);
  for (const a of appointments) {
    if (a.status !== "booked" || a.id === except) continue;
    for (const c of cellsOf(a.time, a.minutes, step)) at(a.clinicianId, a.date).add(c);
  }
  const none: ReadonlySet<string> = new Set();
  return (clinicianId, date) => cells.get(`${clinicianId} ${date}`) ?? none;
}
