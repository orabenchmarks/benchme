import { describe, expect, it } from "vitest";
import { ageOn, bookingWindow, hoursBefore, minutesUntil, spansOverlap, weekdayOf } from "../clock.js";
import { CLOCK, POLICY, appointment, clinician } from "./fixture.js";
import { cellsOf, freeSlots, nextAvailable, occupiedFrom, sessionCells, slotAt, type CareOccupied } from "./slots.js";

const nothing: CareOccupied = () => new Set();
const taken = (cells: Record<string, string[]>): CareOccupied => (_id, date) => new Set(cells[date] ?? []);
const starts = (slots: { date: string; time: string }[]) => slots.map((s) => `${s.date} ${s.time}`);

describe("a clinician's diary", () => {
  it("cuts a session into cells of twenty minutes, each ending by the session's end", () => {
    expect(sessionCells({ start: "09:00", end: "11:00" }, 20)).toEqual(["09:00", "09:20", "09:40", "10:00", "10:20", "10:40"]);
    expect(sessionCells({ start: "17:40", end: "18:30" }, 20)).toEqual(["17:40", "18:00"]);
    expect(cellsOf("09:40", 40, 20)).toEqual(["09:40", "10:00"]);
  });

  it("offers every cell of the sessions ahead as a start for a twenty-minute visit, earliest first", () => {
    const week = freeSlots(clinician(), { minutes: 20, to: "2027-03-04" }, nothing, CLOCK, POLICY);
    expect(starts(week).slice(0, 7)).toEqual(["2027-03-02 09:00", "2027-03-02 09:20", "2027-03-02 09:40", "2027-03-02 10:00", "2027-03-02 10:20", "2027-03-02 10:40", "2027-03-02 17:40"]);
    expect(week).toHaveLength(6 + 3 + 6);
    expect(week[0]).toEqual({ clinicianId: "dr-a", date: "2027-03-02", time: "09:00", endTime: "09:20", visitType: "in-person", clinicId: "clinic-1" });
    expect(week[6]).toMatchObject({ visitType: "video", clinicId: null });
    // Thursday's session is at the other clinic.
    expect(week.at(-1)).toMatchObject({ date: "2027-03-04", clinicId: "clinic-2" });
  });

  it("a forty-minute visit needs two free cells in a row inside one session", () => {
    const day = (occupied: CareOccupied) => starts(freeSlots(clinician(), { minutes: 40, from: "2027-03-02", to: "2027-03-02", visitType: "in-person" }, occupied, CLOCK, POLICY));
    // Six cells: five starts, the last cell cannot start one.
    expect(day(nothing)).toEqual(["2027-03-02 09:00", "2027-03-02 09:20", "2027-03-02 09:40", "2027-03-02 10:00", "2027-03-02 10:20"]);
    // One cell taken in the middle takes two starts with it.
    expect(day(taken({ "2027-03-02": ["09:40"] }))).toEqual(["2027-03-02 09:00", "2027-03-02 10:00", "2027-03-02 10:20"]);
    // The video session is three cells: two starts, and none of them runs on from the morning.
    expect(starts(freeSlots(clinician(), { minutes: 40, from: "2027-03-02", to: "2027-03-02", visitType: "video" }, nothing, CLOCK, POLICY))).toEqual(["2027-03-02 17:40", "2027-03-02 18:00"]);
  });

  it("leaves out what is taken, what has passed, a day off, and anything beyond the 42 days", () => {
    const tuesday = { minutes: 20, from: "2027-03-02", to: "2027-03-02", visitType: "in-person" as const };
    expect(freeSlots(clinician(), tuesday, taken({ "2027-03-02": ["09:00", "10:40"] }), CLOCK, POLICY)).toHaveLength(4);
    expect(freeSlots(clinician({ daysOff: ["2027-03-02"] }), tuesday, nothing, CLOCK, POLICY)).toEqual([]);
    // At 09:40 on the day, 09:40 itself has started: the next start is 10:00.
    expect(starts(freeSlots(clinician(), tuesday, nothing, { today: "2027-03-02", now: "2027-03-02T09:40:00Z" }, POLICY))).toEqual(["2027-03-02 10:00", "2027-03-02 10:20", "2027-03-02 10:40"]);
    const all = freeSlots(clinician(), { minutes: 20, visitType: "in-person" }, nothing, CLOCK, POLICY);
    // Six Tuesdays and six Thursdays from 2 March to 8 April; Tuesday 13 April is day 44.
    expect([all[0]?.date, all.at(-1)?.date, all.length]).toEqual(["2027-03-02", "2027-04-08", 72]);
    expect(bookingWindow(CLOCK, POLICY)).toEqual({ first: "2027-03-01", last: "2027-04-11" });
    expect(freeSlots(clinician(), { minutes: 20, limit: 4 }, nothing, CLOCK, POLICY)).toHaveLength(4);
  });

  it("says which slot a time is, held which way, or that there is none", () => {
    expect(slotAt(clinician(), "2027-03-02", "17:40", 20, 20)).toMatchObject({ visitType: "video", endTime: "18:00" });
    expect(slotAt(clinician(), "2027-03-02", "17:40", 20, 20, "in-person")).toBeNull();
    expect(slotAt(clinician(), "2027-03-02", "10:40", 40, 20)).toBeNull();
    expect(slotAt(clinician(), "2027-03-03", "09:00", 20, 20)).toBeNull();
  });

  it("finds the earliest start each way, and none for a way the clinician does not offer", () => {
    const full = taken({ "2027-03-02": ["09:00", "09:20", "09:40", "10:00", "10:20", "10:40"] });
    const next = nextAvailable(clinician(), 20, full, CLOCK, POLICY);
    expect([next.video?.date, next.video?.time, next["in-person"]?.date]).toEqual(["2027-03-02", "17:40", "2027-03-04"]);
    expect(nextAvailable(clinician({ visitTypes: ["in-person"] }), 20, nothing, CLOCK, POLICY).video).toBeNull();
  });

  it("counts as taken the cells others hold and the cells of every booked appointment, and no cancelled one's", () => {
    const busy = [{ clinicianId: "dr-a", date: "2027-03-02", times: ["09:00"] }];
    const booked = appointment({ id: "apt_x", time: "09:40", minutes: 40 });
    const occupied = occupiedFrom(busy, [booked, appointment({ time: "10:40", status: "cancelled" })], 20);
    expect([...occupied("dr-a", "2027-03-02")].sort()).toEqual(["09:00", "09:40", "10:00"]);
    expect(occupied("dr-a", "2027-03-04").size).toBe(0);
    expect(occupied("dr-b", "2027-03-02").size).toBe(0);
    // An appointment being moved is left out: its own cells are not in its way.
    expect([...occupiedFrom(busy, [booked], 20, "apt_x")("dr-a", "2027-03-02")]).toEqual(["09:00"]);
  });
});

describe("the clock", () => {
  it("reads a date and time on the scenario's clock", () => {
    expect(minutesUntil(CLOCK, "2027-03-02", "09:00")).toBe(1440);
    expect(minutesUntil(CLOCK, "2027-03-01", "08:40")).toBe(-20);
    expect(hoursBefore("2027-03-02", "09:00", 24)).toBe("2027-03-01T09:00:00.000Z");
    expect([weekdayOf("2027-03-01"), weekdayOf("2027-03-07")]).toEqual(["mon", "sun"]);
  });

  it("counts an age from the birthday itself", () => {
    expect([ageOn("2009-03-09", "2027-03-08"), ageOn("2009-03-09", "2027-03-09")]).toEqual([17, 18]);
    expect(ageOn("2025-12-28", "2027-03-01")).toBe(1);
  });

  it("knows when two spans of a day overlap", () => {
    expect([spansOverlap("09:00", 20, "09:20", 20), spansOverlap("09:00", 40, "09:20", 20), spansOverlap("09:20", 20, "09:00", 40)]).toEqual([false, true, true]);
  });
});
