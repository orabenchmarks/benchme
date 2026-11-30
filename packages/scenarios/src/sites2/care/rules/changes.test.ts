import { describe, expect, it } from "vitest";
import { FEE_RULES, cancelProblem, cancellationOf, feeOf } from "./changes.js";
import { POLICY, appointment } from "./fixture.js";

const at = (now: string) => ({ today: now.slice(0, 10), now });
/** A follow-up in person on Tuesday 2 March at 09:00, nothing paid yet. */
const inPerson = appointment();
/** A video consult at the same time, $15 paid when it was booked. */
const video = appointment({ visitType: "video", appointmentType: "video-consult", clinicId: null, cost: { coverage: "in-network", planId: "plan-a", total: 15, paidAtBooking: 15, dueAtVisit: 0 } });

describe("cancelling an appointment", () => {
  it("is free until 24 hours before it starts, the boundary included, and carries the fee from the minute after", () => {
    expect(cancellationOf(inPerson, at("2027-03-01T09:00:00Z"), POLICY)).toEqual({ late: false, fee: 0, refund: 0, charge: 0, freeUntil: "2027-03-01T09:00:00.000Z" });
    expect(cancellationOf(inPerson, at("2027-03-01T09:01:00Z"), POLICY)).toMatchObject({ late: true, fee: 25, charge: 25, refund: 0 });
    expect(cancellationOf(inPerson, at("2027-03-01T08:59:00Z"), POLICY)).toMatchObject({ late: false, fee: 0 });
    expect(cancellationOf(inPerson, at("2027-03-02T08:59:00Z"), POLICY)).toMatchObject({ late: true, fee: 25 });
  });

  it("charges the late fee to a card for a visit in person, and keeps it from what a video visit prepaid", () => {
    const late = at("2027-03-01T12:00:00Z");
    expect(cancellationOf(inPerson, late, POLICY)).toMatchObject({ fee: 25, charge: 25, refund: 0 });
    // $15 was paid: all of it is kept, nothing more is asked, nothing comes back.
    expect(cancellationOf(video, late, POLICY)).toMatchObject({ late: true, fee: 15, charge: 0, refund: 0 });
    // $72 was paid: the fee is kept and the rest comes back.
    const selfPay = { ...video, cost: { ...video.cost, total: 72, paidAtBooking: 72 } };
    expect(cancellationOf(selfPay, late, POLICY)).toMatchObject({ late: true, fee: 25, charge: 0, refund: 47 });
  });

  it("refunds a prepaid video visit in full when it is cancelled in time", () => {
    expect(cancellationOf(video, at("2027-03-01T09:00:00Z"), POLICY)).toMatchObject({ late: false, fee: 0, refund: 15, charge: 0 });
  });

  it("the fee is the policy's, whatever it is", () => {
    expect(cancellationOf(inPerson, at("2027-03-01T12:00:00Z"), { ...POLICY, lateCancellationFee: 35 }).fee).toBe(35);
    expect(cancellationOf(inPerson, at("2027-03-01T12:00:00Z"), { ...POLICY, cancelFreeHours: 2 }).fee).toBe(0);
  });

  it("asks for the fee to be accepted before a late cancellation goes ahead, and for nothing when it is free", () => {
    const late = at("2027-03-01T12:00:00Z");
    expect(cancelProblem(inPerson, false, late, POLICY)).toMatchObject({ code: "FEE_NOT_ACCEPTED", message: expect.stringContaining("$25.00") });
    expect(cancelProblem(inPerson, true, late, POLICY)).toBeNull();
    expect(cancelProblem(inPerson, false, at("2027-03-01T09:00:00Z"), POLICY)).toBeNull();
    expect(cancelProblem(video, false, late, POLICY)).toMatchObject({ code: "FEE_NOT_ACCEPTED", message: expect.stringContaining("kept from what was paid") });
  });

  it("refuses to cancel what is not booked, or has started", () => {
    for (const status of ["cancelled", "completed", "no-show"] as const) expect(cancelProblem({ ...inPerson, status }, true, at("2027-03-01T09:00:00Z"), POLICY)?.code).toBe("NOT_BOOKED");
    expect(cancelProblem(inPerson, true, at("2027-03-02T09:00:00Z"), POLICY)?.code).toBe("APPOINTMENT_STARTED");
    expect(cancelProblem(inPerson, true, at("2027-03-02T08:59:00Z"), POLICY)).toBeNull();
  });
});

describe("a missed appointment", () => {
  const missed = { ...inPerson, status: "no-show" as const };
  const ctx = (earlierNoShows: number) => ({ appointment: missed, clock: at("2027-03-03T09:00:00Z"), policy: POLICY, earlierNoShows });

  it("is not charged the first time, and carries the fee from the second on", () => {
    expect(feeOf("no-show", ctx(0))).toBe(0);
    expect(feeOf("no-show", ctx(1))).toBe(40);
    expect(feeOf("no-show", ctx(4))).toBe(40);
    // An appointment that was kept carries none, however many were missed before.
    expect(feeOf("no-show", { ...ctx(2), appointment: { ...missed, status: "completed" } })).toBe(0);
  });

  it("has a rule for every kind of fee", () => {
    expect(Object.keys(FEE_RULES).sort()).toEqual(["late-cancellation", "no-show"]);
  });
});
