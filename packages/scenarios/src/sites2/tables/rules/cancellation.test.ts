import { describe, expect, it } from "vitest";
import { EMPTY, FRIDAY, QUIET, THURSDAY, ask, at, fixtureRestaurant, reservation } from "../testing.js";
import type { Reservation } from "../types.js";
import { cancellationOutcome, changeTerms, insideWindow, standingProblem } from "./cancellation.js";
import { offerFor, type Offer, type TableRequest } from "./offer.js";

// The fixture cancels free until 48 hours before the table and keeps the deposit after; its tasting menu until 72.
// The reservation every case starts from: six guests at 19:00 on Tuesday 16 March, $120 deposit paid.
const r = fixtureRestaurant();
const six = (over: Partial<Reservation> = {}) => reservation({ partySize: 6, tables: [6], minutes: 150, deposit: 120, depositReason: "party-size", paid: 120, chargeIds: ["ch_1"], ...over });
const offer = (over: Partial<TableRequest>, except = "TC-1"): Offer => {
  const offered = offerFor(r, ask({ partySize: 6, ...over }), { ...EMPTY, reservations: [six()] }, undefined, except);
  if (!offered.ok) throw new Error(offered.problem.code);
  return offered.offer;
};

describe("the cancellation window", () => {
  it.each([
    ["2027-03-14T18:59:00Z", false, 120, 0],
    ["2027-03-14T19:00:00Z", false, 120, 0],
    ["2027-03-14T19:01:00Z", true, 0, 120],
    ["2027-03-16T18:59:00Z", true, 0, 120],
  ])("at %s: inside the window %s, %i dollars back, %i kept", (now, inside, refund, kept) => {
    expect(cancellationOutcome(r, six(), at(now))).toEqual({ freeUntil: "2027-03-14T19:00:00Z", insideWindow: inside, refund, kept });
  });

  it("is as long as the restaurant says: the same booking, the same moment, a 24-hour window", () => {
    const day = fixtureRestaurant({ policy: { ...r.policy, cancellation: { freeUntilHours: 24 } } });
    const now = at("2027-03-15T12:00:00Z");
    expect([insideWindow(r, six(), now), insideWindow(day, six(), now)]).toEqual([true, false]);
  });

  it("is the set menu's own for a prepaid seating: 72 hours, not 48", () => {
    const tasting = reservation({ date: THURSDAY, time: "18:30", menuId: "r-fix-01-m1", minutes: 150, prepaid: 213.75, paid: 213.75 });
    // Fifty hours before: outside the restaurant's window, inside the menu's.
    const now = at("2027-03-02T16:30:00Z");
    expect(cancellationOutcome(r, tasting, now)).toEqual({ freeUntil: "2027-03-01T18:30:00Z", insideWindow: true, refund: 0, kept: 213.75 });
    expect(cancellationOutcome(r, { ...tasting, menuId: null }, now)).toMatchObject({ insideWindow: false, refund: 213.75, kept: 0 });
  });

  it("keeps nothing of a booking that carries nothing, even inside the window", () => {
    expect(cancellationOutcome(r, reservation({ date: "2027-03-02" }), at("2027-03-02T12:00:00Z"))).toMatchObject({ insideWindow: true, refund: 0, kept: 0 });
  });

  it("cancels only a reservation that stands and is still to come", () => {
    expect(standingProblem(six())).toBeNull();
    expect(standingProblem(six({ status: "cancelled" }))?.code).toBe("ALREADY_CANCELLED");
    expect(standingProblem(six({ status: "completed" }))?.code).toBe("ALREADY_PAST");
    expect(standingProblem(six(), at("2027-03-16T19:00:00Z"))?.code).toBe("ALREADY_PAST");
    expect(standingProblem(six(), at("2027-03-16T18:59:00Z"))).toBeNull();
  });
});

describe("the terms of a change", () => {
  const terms = (to: Offer, booking = six(), restaurant = r, now = at("2027-03-01T09:00:00Z")) => {
    const agreed = changeTerms(restaurant, booking, to, now);
    return agreed.ok ? agreed.terms : agreed.problem.code;
  };

  it("moves the money with the booking outside the window: nothing when what is due stays the same", () => {
    expect(terms(offer({ time: "20:00" }))).toEqual({ due: 120, paid: 120, toPay: 0, toRefund: 0, kept: 0 });
  });

  it("takes more when the party grows, and gives back when it shrinks below the rule", () => {
    expect(terms(offer({ partySize: 7 }))).toEqual({ due: 140, paid: 120, toPay: 20, toRefund: 0, kept: 0 });
    expect(terms(offer({ partySize: 5 }))).toEqual({ due: 0, paid: 120, toPay: 0, toRefund: 120, kept: 0 });
  });

  it("newly asks a deposit of a booking that carried none: one more guest, or a prime-time evening", () => {
    const five = reservation({ partySize: 5, tables: [6], minutes: 150 });
    expect(terms(offer({ partySize: 6 }), five)).toEqual({ due: 120, paid: 0, toPay: 120, toRefund: 0, kept: 0 });
    const two = reservation({ date: THURSDAY, time: "19:30" });
    expect(terms(offer({ partySize: 2, date: FRIDAY, time: "19:30" }), two)).toEqual({ due: 30, paid: 0, toPay: 30, toRefund: 0, kept: 0 });
    // The same move to an hour that is not prime time asks nothing.
    expect(terms(offer({ partySize: 2, date: FRIDAY, time: "18:00" }), two)).toEqual({ due: 0, paid: 0, toPay: 0, toRefund: 0, kept: 0 });
  });

  it("refuses a change inside the window where the restaurant takes none", () => {
    const inside = at("2027-03-15T12:00:00Z");
    expect(terms(offer({ time: "20:00" }), six(), r, inside)).toBe("CHANGE_WINDOW_CLOSED");
    // The edge is the cancellation window's own: at exactly 48 hours the change is still taken.
    expect(terms(offer({ time: "20:00" }), six(), r, at("2027-03-14T19:00:00Z"))).toMatchObject({ toPay: 0 });
    expect(terms(offer({ time: "20:00" }), six(), r, at("2027-03-14T19:01:00Z"))).toBe("CHANGE_WINDOW_CLOSED");
  });

  it("takes a change inside the window where the restaurant does, and gives nothing back", () => {
    const lenient = fixtureRestaurant({ policy: { ...r.policy, changes: { insideWindow: "no-refund" } } });
    const inside = at("2027-03-15T12:00:00Z");
    expect(terms(offer({ partySize: 5 }), six(), lenient, inside)).toEqual({ due: 0, paid: 120, toPay: 0, toRefund: 0, kept: 120 });
    // What is newly due is still paid.
    expect(terms(offer({ partySize: 7 }), six(), lenient, inside)).toEqual({ due: 140, paid: 120, toPay: 20, toRefund: 0, kept: 0 });
    // The same shrink a day earlier, outside the window, gives it back.
    expect(terms(offer({ partySize: 5 }), six(), lenient, at("2027-03-14T12:00:00Z"))).toMatchObject({ toRefund: 120, kept: 0 });
  });

  it("refuses a change to the reservation as it already is, and of one that no longer stands", () => {
    expect(terms(offer({}))).toBe("NO_CHANGE");
    expect(terms(offer({ time: "20:00" }), six({ status: "cancelled" }))).toBe("ALREADY_CANCELLED");
    expect(terms(offer({ date: QUIET, time: "20:00" }), six(), r, at("2027-03-16T19:30:00Z"))).toBe("ALREADY_PAST");
  });
});
