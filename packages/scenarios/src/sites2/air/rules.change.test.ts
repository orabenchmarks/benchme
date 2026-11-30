import { describe, expect, it } from "vitest";
import { cujV2 } from "../../cuj-v2/index.js";
import { atClock, withOperation, withSold } from "./fixtures.js";
import { cancelled, paidFor, refundOf, refundsByCharge } from "./rules/cancel.js";
import { changed, priceChange, type TripChangeRequest } from "./rules/change.js";
import { AirRefusal, isoOf, momentOf, momentOfIso } from "./rules/clock.js";
import { NO_SALES, salesOf } from "./rules/inventory.js";
import { itineraryId } from "./rules/itineraries.js";
import type { PassengerInput } from "./rules/passengers.js";
import { priceTrip, tripOf } from "./rules/quote.js";
import { tripView } from "./rules/trip.js";
import type { AirRows, ExtraId, FareFamilyId, Trip } from "./types.js";

/**
 * Changing and cancelling a trip, one thing varied per case. The trips are on the worked example's flight (the 06:05
 * Velmora to Ostrand of Monday 22 March, $81 on Basic); the flights they move to are the 08:20 that day, which costs
 * more, and the 21:40, which costs less. Each has ten seats sold, so no bucket moves under a case.
 */
const DATE = "2027-03-22";
const seeded = cujV2.generate(4242).air;
const rows = ["TM101", "TM103", "TM117"].reduce((r, flight) => withSold(withSold(r, flight, DATE, 10), flight, "2027-03-26", 10), seeded);
const [EARLY, PEAK, LATE] = ["TM101", "TM103", "TM117"].map((f) => itineraryId([f], DATE)) as [string, string, string];
const ADULT: PassengerInput = { name: "Ada Quill", birthDate: "1990-04-02" };
const CHILD: PassengerInput = { name: "Bo Quill", birthDate: "2019-06-11" };

/** A trip on the example flight, booked `hoursAgo` on the scenario's clock: two days ago unless told, so outside the 24 hours. */
function booked(fareFamily: FareFamilyId, opts: { passengers?: PassengerInput[]; extras?: ExtraId[]; hoursAgo?: number; on?: AirRows; credit?: number } = {}): Trip {
  const on = opts.on ?? rows;
  // Priced as history is: the cases move the clock up to the flight, where a new booking would be closed.
  const draft = priceTrip(on, { outboundItineraryId: EARLY, fareFamily, passengers: opts.passengers ?? [ADULT], extras: opts.extras ?? [], applyCredit: (opts.credit ?? 0) > 0 }, { sales: NO_SALES, member: null, creditBalance: opts.credit ?? 0 }, { history: true });
  return tripOf(draft, { id: "TESTAA", email: "ada@inbox.example", bookedAt: isoOf(momentOfIso(on.clock.now) - (opts.hoursAgo ?? 48) * 60), chargeId: draft.due > 0 ? "ch_test" : null });
}
const change = (trip: Trip, request: TripChangeRequest, on: AirRows = rows) => priceChange(on, trip, request, salesOf([trip], [], trip.id));
const moveTo = (itineraryId: string): TripChangeRequest => ({ rebook: { direction: "outbound", itineraryId } });
const codeOf = (fn: () => unknown): string => {
  try {
    fn();
  } catch (err) {
    if (err instanceof AirRefusal) return err.code;
    throw err;
  }
  return "ok";
};
const cents = (n: number) => Math.round(n * 100);
/** The rows at the moment the example flight leaves in `minutes`. */
const before = (minutes: number, on: AirRows = rows) => atClock(on, momentOf(DATE, "06:05") - momentOfIso(on.clock.now) - minutes);

describe("the trips the cases are about", () => {
  it("cost what the pricing rules say on each fare, and the flights they move to cost more and less", () => {
    expect([booked("basic").total, booked("standard").total, booked("flex").total]).toEqual([111.48, 146.04, 203.28]);
    const at = (id: string, family: FareFamilyId) => priceTrip(rows, { outboundItineraryId: id, fareFamily: family, passengers: [ADULT] }, { sales: NO_SALES, member: null, creditBalance: 0 }).total;
    // 08:20, the morning peak: $103 + $32. 21:40, the late band: $77 + $32.
    expect([at(PEAK, "standard"), at(LATE, "standard")]).toEqual([169.8, 141.72]);
    expect([at(PEAK, "flex"), at(LATE, "flex")]).toEqual([227.04, 198.96]);
  });
});

describe("changing flights, by fare family", () => {
  it("refuses a Basic fare, whichever flight is asked for", () => {
    expect(codeOf(() => change(booked("basic"), moveTo(PEAK)))).toBe("FARE_NOT_CHANGEABLE");
    expect(codeOf(() => change(booked("basic"), moveTo(LATE)))).toBe("FARE_NOT_CHANGEABLE");
  });

  it("charges Standard the fee and the fare difference when the new flight costs more", () => {
    const draft = change(booked("standard"), moveTo(PEAK));
    // Fee $50; difference $169.80 − $146.04 = $23.76.
    expect(draft).toMatchObject({ due: 73.76, credit: 0, kinds: ["rebook"] });
    expect(draft.lines.map((l) => [l.code, l.amount])).toEqual([["change-fee", 50], ["fare-difference", 23.76]]);
    expect(draft.next.total).toBe(219.8);
    expect(draft.next.itineraries[0]).toMatchObject({ itineraryId: PEAK, departs: "08:20" });
  });

  it("charges Standard the fee alone when the new flight costs less: the difference is not refunded", () => {
    const draft = change(booked("standard"), moveTo(LATE));
    expect(draft).toMatchObject({ due: 50, credit: 0 });
    expect(draft.next.priceLines.filter((l) => l.code === "forfeit").map((l) => l.amount)).toEqual([4.32]);
    // What the trip has cost is what was paid, plus the fee.
    expect(draft.next.total).toBe(196.04);
  });

  it("charges Standard the fee for each passenger with a seat", () => {
    const one = change(booked("standard"), moveTo(LATE));
    const two = change(booked("standard", { passengers: [ADULT, CHILD] }), moveTo(LATE));
    expect([one.due, two.due]).toEqual([50, 100]);
  });

  it("charges Flex the fare difference and no fee when the new flight costs more", () => {
    const draft = change(booked("flex"), moveTo(PEAK));
    expect(draft).toMatchObject({ due: 23.76, credit: 0 });
    expect(draft.lines.map((l) => l.code)).toEqual(["fare-difference"]);
  });

  it("gives Flex the difference back as travel credit when the new flight costs less", () => {
    const draft = change(booked("flex"), moveTo(LATE));
    expect(draft).toMatchObject({ due: 0, credit: 4.32 });
    expect(draft.next.total).toBe(198.96);
  });

  it("treats Business as Flex", () => {
    const draft = change(booked("business"), moveTo(LATE));
    expect([draft.due, draft.credit > 0]).toEqual([0, true]);
  });

  it("keeps the route, and refuses the flights the trip already has", () => {
    const toQuillhaven = itineraryId([rows.flights.find((f) => f.origin === "VLM" && f.destination === "QLH")!.flightNumber], DATE);
    expect(codeOf(() => change(booked("flex"), moveTo(toQuillhaven)))).toBe("ROUTE_CHANGE_NOT_ALLOWED");
    expect(codeOf(() => change(booked("flex"), moveTo(EARLY)))).toBe("SAME_ITINERARY");
    expect(codeOf(() => change(booked("flex"), { rebook: { direction: "return", itineraryId: PEAK } }))).toBe("NO_SUCH_DIRECTION");
    expect(codeOf(() => change(booked("flex"), {}))).toBe("NO_CHANGE");
  });

  it("lets go of the seats on the flights left behind and keeps the bags", () => {
    const empty = withSold(rows, "TM101", DATE, 0);
    const trip = booked("standard", { on: empty, passengers: [{ ...ADULT, checkedBags: 1, seats: [{ flightNumber: "TM101", seat: "20A" }] }] });
    const next = change(trip, moveTo(PEAK), empty).next;
    expect(next.passengers[0]).toMatchObject({ seats: [], checkedBags: 1 });
  });

  it("becomes the trip with its charge and its history once made, and a later quote against the old trip is stale", () => {
    const trip = booked("standard");
    const draft = change(trip, moveTo(PEAK));
    const after = changed(trip, draft, { at: rows.clock.now, chargeId: "ch_change" });
    expect(after.payments).toEqual([{ chargeId: "ch_test", amount: 146.04, for: "booking" }, { chargeId: "ch_change", amount: 73.76, for: "change" }]);
    expect(after.changes).toMatchObject([{ kinds: ["rebook"], charged: 73.76, credited: 0 }]);
    expect([trip.version, draft.version, after.version]).toEqual([1, 1, 2]);
    expect(cents(after.total)).toBe(cents(after.payments.reduce((sum, p) => sum + p.amount, 0)));
  });
});

describe("the two hours before departure", () => {
  it.each([
    [120, "ok"],
    [119, "TOO_CLOSE_TO_DEPARTURE"],
    [0, "ALREADY_DEPARTED"],
  ])("with %i minutes to go, a Flex change answers %s", (minutes, code) => {
    const now = before(minutes);
    // The flight it would move to is hours later the same day, so only the trip's own flight is close.
    expect(codeOf(() => change(booked("flex", { on: now, hoursAgo: 400 }), moveTo(LATE), now))).toBe(code);
  });

  it("holds a cancellation to the same two hours", () => {
    expect(refundOf(before(120), booked("flex", { on: before(120), hoursAgo: 400 })).method).toBe("card");
    expect(codeOf(() => refundOf(before(119), booked("flex", { on: before(119), hoursAgo: 400 })))).toBe("TOO_CLOSE_TO_DEPARTURE");
    expect(codeOf(() => refundOf(before(-5), booked("flex", { on: before(-5), hoursAgo: 400 })))).toBe("ALREADY_DEPARTED");
  });
});

describe("a flight the airline cancelled or badly delayed", () => {
  const delayedBy = (minutes: number) => withOperation(rows, { flightNumber: "TM101", date: DATE, status: "delayed", delayMinutes: minutes, reason: "Air traffic restrictions" });
  const cancelledFlight = withOperation(rows, { flightNumber: "TM101", date: DATE, status: "cancelled", delayMinutes: 0, reason: "Crew unavailable" });

  it("is rebooked free on a Basic fare, onto a dearer flight, with the trip's cost unchanged", () => {
    const trip = booked("basic");
    const draft = change(trip, moveTo(PEAK), cancelledFlight);
    expect(draft).toMatchObject({ due: 0, credit: 0, lines: [] });
    expect(draft.next.total).toBe(trip.total);
    expect(draft.next.priceLines.find((l) => l.code === "waiver")?.amount).toBeLessThan(0);
  });

  it.each([
    [179, "FARE_NOT_CHANGEABLE"],
    [180, "ok"],
  ])("counts a delay of %i minutes as a disruption or not: a Basic change answers %s", (minutes, code) => {
    expect(codeOf(() => change(booked("basic"), moveTo(PEAK), delayedBy(minutes)))).toBe(code);
  });

  it("is free only onto flights leaving within three days of the original date", () => {
    const later = (days: number) => itineraryId(["TM101"], `2027-03-${22 + days}`);
    const on = [3, 4].reduce((r, d) => withSold(r, "TM101", `2027-03-${22 + d}`, 10), cancelledFlight);
    expect(change(booked("standard"), moveTo(later(3)), on).due).toBe(0);
    // A day further, Standard pays its fee again (Thursday to Friday is a dearer day too).
    expect(change(booked("standard"), moveTo(later(4)), on).lines[0]).toMatchObject({ code: "change-fee", amount: 50 });
    expect(codeOf(() => change(booked("basic"), moveTo(later(4)), on))).toBe("FARE_NOT_CHANGEABLE");
  });

  it("refunds everything on a Basic fare, where a flight running to schedule refunds nothing", () => {
    expect(refundOf(rows, booked("basic"))).toMatchObject({ method: "none", amount: 0, rule: "fare-rules" });
    expect(refundOf(cancelledFlight, booked("basic"))).toMatchObject({ method: "card", amount: 111.48, rule: "disruption" });
    expect(tripView(cancelledFlight, booked("basic")).disruptions).toMatchObject([{ flightNumber: "TM101", status: "cancelled" }]);
  });

  it("is not held to the two hours", () => {
    const now = before(30, cancelledFlight);
    expect(refundOf(now, booked("basic", { on: now, hoursAgo: 400 })).rule).toBe("disruption");
  });
});

describe("other changes", () => {
  it.each([
    ["Ada Quil", "ok"],
    ["Adda Quille", "ok"],
    ["Aida Quelle", "ok"],
    ["Adah Quillane", "NAME_CHANGE_NOT_ALLOWED"],
    ["Theo Okafor", "NAME_CHANGE_NOT_ALLOWED"],
    ["Ada Quill", "NO_CHANGE"],
  ])("a name corrected to %s answers %s: three characters at most, and free", (name, code) => {
    const fix = () => change(booked("basic"), { correctName: { passengerId: "p1", name } });
    expect(codeOf(fix)).toBe(code);
    if (code === "ok") expect(fix()).toMatchObject({ due: 0, kinds: ["name"], next: { passengers: [{ name }] } });
  });

  it.each([
    ["basic", 0, 1, 48],
    ["basic", 1, 1, 60],
    ["standard", 1, 1, 60],
    ["standard", 0, 1, 0],
    ["flex", 2, 1, 95],
  ] as const)("a bag added later to %s with %i already costs from the later list: %i more is %i dollars", (fareFamily, already, count, fee) => {
    const draft = change(booked(fareFamily, { passengers: [{ ...ADULT, checkedBags: already }] }), { addBags: [{ passengerId: "p1", count }] });
    expect([draft.due, draft.next.passengers[0]?.checkedBags]).toEqual([fee, already + count]);
  });

  it("refuses a fourth bag, and a bag for a passenger the trip does not have", () => {
    expect(codeOf(() => change(booked("flex", { passengers: [{ ...ADULT, checkedBags: 3 }] }), { addBags: [{ passengerId: "p1", count: 1 }] }))).toBe("TOO_MANY_BAGS");
    expect(codeOf(() => change(booked("flex"), { addBags: [{ passengerId: "p7", count: 1 }] }))).toBe("UNKNOWN_PASSENGER");
  });

  it("adds an extra at its price, but not insurance after booking, and not one the trip has", () => {
    expect(change(booked("basic"), { addExtras: ["priority"] })).toMatchObject({ due: 12, next: { extras: ["priority"] } });
    expect(codeOf(() => change(booked("basic"), { addExtras: ["insurance"] }))).toBe("EXTRA_AT_BOOKING_ONLY");
    expect(codeOf(() => change(booked("basic", { extras: ["priority"] }), { addExtras: ["priority"] }))).toBe("EXTRA_ALREADY_ADDED");
  });

  it("charges a seat change the difference to a dearer seat, and nothing back for a cheaper one", () => {
    const empty = withSold(rows, "TM101", DATE, 0);
    const trip = booked("basic", { on: empty, passengers: [{ ...ADULT, seats: [{ flightNumber: "TM101", seat: "20A" }] }] });
    const up = change(trip, { seats: [{ passengerId: "p1", flightNumber: "TM101", seat: "7A" }] }, empty);
    expect([up.due, up.next.passengers[0]?.seats[0]]).toEqual([18, { flightNumber: "TM101", date: DATE, seat: "7A", kind: "extra-legroom", fee: 32 }]);
    const dear = changed(trip, up, { at: rows.clock.now, chargeId: "ch_seat" });
    const down = change(dear, { seats: [{ passengerId: "p1", flightNumber: "TM101", seat: "21C" }] }, empty);
    expect([down.due, down.credit, down.next.passengers[0]?.seats[0]?.seat]).toEqual([0, 0, "21C"]);
  });

  it("lets two passengers swap seats in one change", () => {
    const empty = withSold(rows, "TM101", DATE, 0);
    const trip = booked("flex", { on: empty, passengers: [{ ...ADULT, seats: [{ flightNumber: "TM101", seat: "20A" }] }, { name: "Jo Quill", birthDate: "1988-01-01", seats: [{ flightNumber: "TM101", seat: "20B" }] }] });
    const swapped = change(trip, { seats: [{ passengerId: "p1", flightNumber: "TM101", seat: "20B" }, { passengerId: "p2", flightNumber: "TM101", seat: "20A" }] }, empty);
    expect(swapped.next.passengers.map((p) => p.seats[0]?.seat)).toEqual(["20B", "20A"]);
  });

  it("applies the parts of one change in turn: the flights first, then seats on the flights the trip ends up with", () => {
    const draft = change(booked("flex"), { ...moveTo(PEAK), seats: [{ passengerId: "p1", flightNumber: "TM103", seat: "7A" }], addExtras: ["lounge"] });
    expect(draft.kinds).toEqual(["rebook", "extras", "seats"]);
    expect(draft.due).toBe(62.76);
    expect(codeOf(() => change(booked("flex"), { ...moveTo(PEAK), seats: [{ passengerId: "p1", flightNumber: "TM101", seat: "7A" }] }))).toBe("FLIGHT_NOT_IN_TRIP");
  });

  it("refuses any change to a cancelled trip", () => {
    const trip = booked("flex");
    const gone = cancelled(rows, trip, refundOf(rows, trip));
    expect(codeOf(() => change(gone, moveTo(PEAK)))).toBe("TRIP_CANCELLED");
    expect(codeOf(() => refundOf(rows, gone))).toBe("ALREADY_CANCELLED");
  });
});

describe("cancelling, by when it was booked", () => {
  it.each([
    [23 * 60 + 59, "card", 111.48, "within-24h"],
    [24 * 60, "none", 0, "fare-rules"],
  ] as const)("a Basic trip booked %i minutes ago refunds by %s: %d dollars (%s)", (minutesAgo, method, amount, rule) => {
    expect(refundOf(rows, booked("basic", { hoursAgo: minutesAgo / 60 }))).toMatchObject({ method, amount, rule });
  });

  it("refunds everything inside the 24 hours, seats, bags and insurance included", () => {
    const empty = withSold(rows, "TM101", DATE, 0);
    const trip = booked("basic", { on: empty, hoursAgo: 3, extras: ["insurance"], passengers: [{ ...ADULT, checkedBags: 1, seats: [{ flightNumber: "TM101", seat: "20A" }] }] });
    expect(trip.total).toBe(187.48);
    expect(refundOf(empty, trip)).toMatchObject({ method: "card", amount: trip.total, toCard: trip.total, toCredit: 0 });
    expect(tripView(empty, trip).freeCancellationUntil).toBe("2027-03-02T06:00:00Z");
  });
});

describe("cancelling outside the 24 hours, by fare family", () => {
  const extras = { extras: ["insurance", "lounge"] as ExtraId[], passengers: [{ ...ADULT, checkedBags: 3 }] };

  it("gives a Basic fare nothing", () => {
    expect(refundOf(rows, booked("basic", extras))).toMatchObject({ method: "none", amount: 0, toCard: 0, toCredit: 0 });
  });

  it("gives Standard its fare and taxes as travel credit, less the fee per passenger, and not its bags or extras", () => {
    const trip = booked("standard", extras);
    expect(paidFor(trip)).toMatchObject({ transport: 14604, bags: 13000, extras: 3900, insurance: 2400 });
    expect(refundOf(rows, trip)).toMatchObject({ method: "credit", amount: 86.04, toCard: 0, toCredit: 86.04, rule: "fare-rules" });
    // Two passengers: twice the fee kept.
    const pair = booked("standard", { passengers: [ADULT, { ...ADULT, name: "Jo Quill" }] });
    expect(refundOf(rows, pair).amount).toBe(172.08);
  });

  it("refunds Flex to the card, everything but the insurance", () => {
    const trip = booked("flex", extras);
    expect(refundOf(rows, trip)).toMatchObject({ method: "card", amount: Math.round((trip.total - 24) * 100) / 100, toCredit: 0 });
  });

  it("refunds Business as Flex", () => {
    const trip = booked("business", { extras: ["insurance"] });
    expect(refundOf(rows, trip)).toMatchObject({ method: "card", amount: Math.round((trip.total - 24) * 100) / 100 });
  });

  it("does not give a Standard fare back its change fee or a fare difference it lost", () => {
    const trip = booked("standard");
    const moved = changed(trip, change(trip, moveTo(LATE)), { at: rows.clock.now, chargeId: "ch_change" });
    // The trip is now worth the cheaper flight: $141.72, less the $60 fee.
    expect(refundOf(rows, moved)).toMatchObject({ method: "credit", amount: 81.72 });
  });
});

describe("where a refund goes", () => {
  it("returns to the card what the card paid, and as credit what credit paid", () => {
    const trip = booked("flex", { credit: 50 });
    expect(trip).toMatchObject({ total: 203.28, creditApplied: 50, payments: [{ amount: 153.28 }] });
    expect(refundOf(rows, trip)).toMatchObject({ method: "card", amount: 203.28, toCard: 153.28, toCredit: 50 });
  });

  it("splits a refund over the charges that paid for the trip, oldest first, never past any of them", () => {
    const trip = booked("flex");
    const moved = changed(trip, change(trip, moveTo(PEAK)), { at: rows.clock.now, chargeId: "ch_change" });
    const refund = refundOf(rows, moved);
    expect(refund.toCard).toBe(227.04);
    expect(refundsByCharge(moved, refund.toCard)).toEqual([{ chargeId: "ch_test", amount: 203.28 }, { chargeId: "ch_change", amount: 23.76 }]);
    expect(refundsByCharge(moved, 100)).toEqual([{ chargeId: "ch_test", amount: 100 }]);
  });
});
