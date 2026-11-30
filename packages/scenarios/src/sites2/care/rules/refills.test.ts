import { describe, expect, it } from "vitest";
import { POLICY, plan, prescription } from "./fixture.js";
import { REFILL_ERRORS, REFILL_REFUSALS, earliestRefillOn, refillCost, refillReadyOn, refillRefusalMessage, refillStatus } from "./refills.js";

const today = "2027-03-01";
const status = (over: Parameters<typeof prescription>[0] = {}, openRequest = false, on = today) => refillStatus({ rx: prescription(over), today: on, policy: POLICY, openRequest });

describe("when the next refill is due", () => {
  it("is once three-quarters of the last supply has been used, rounded up to a whole day", () => {
    // 30 days: day 23 (22.5 rounded up). 90 days: day 68. 28 days: day 21, exactly.
    expect(earliestRefillOn({ lastFilledOn: "2027-02-06", supplyDays: 30 }, POLICY)).toBe("2027-03-01");
    expect(earliestRefillOn({ lastFilledOn: "2027-02-06", supplyDays: 90 }, POLICY)).toBe("2027-04-15");
    expect(earliestRefillOn({ lastFilledOn: "2027-02-06", supplyDays: 28 }, POLICY)).toBe("2027-02-27");
    expect(earliestRefillOn({ lastFilledOn: "2027-02-06", supplyDays: 30 }, { refillAfterFraction: 0.5 })).toBe("2027-02-21");
  });

  it("can be asked for on that day and not the day before", () => {
    expect(status()).toEqual({ allowed: true, code: null, reason: null, instead: null, earliestOn: "2027-03-01" });
    expect(status({}, false, "2027-02-28")).toMatchObject({ allowed: false, code: "TOO_EARLY", earliestOn: "2027-03-01", instead: "ask again from 2027-03-01" });
    expect(status({ lastFilledOn: "2027-02-07" })).toMatchObject({ allowed: false, code: "TOO_EARLY", earliestOn: "2027-03-02" });
  });
});

describe("a refill that is refused", () => {
  it("for a controlled medication: never online", () => {
    expect(status({ controlled: true })).toMatchObject({ allowed: false, code: "CONTROLLED_MEDICATION", instead: expect.stringContaining("book a visit with the prescriber") });
  });

  it("for a prescription that has expired, from the day after its last day", () => {
    expect(status({ expiresOn: "2027-03-01" }).allowed).toBe(true);
    expect(status({ expiresOn: "2027-02-28" })).toMatchObject({ allowed: false, code: "PRESCRIPTION_EXPIRED", reason: expect.stringContaining("2027-02-28") });
  });

  it("for a prescription with no refills left", () => {
    expect(status({ refillsLeft: 1 }).allowed).toBe(true);
    expect(status({ refillsLeft: 0 })).toMatchObject({ allowed: false, code: "NO_REFILLS_LEFT", instead: expect.stringContaining("follow-up") });
  });

  it("while a request for it is already open", () => {
    expect(status({}, true)).toMatchObject({ allowed: false, code: "REFILL_ALREADY_REQUESTED" });
  });

  it("says the reason that cannot be waited out before the one that can", () => {
    // Too early and controlled at once: asking again later would not help, so that is not what is said.
    expect(status({ controlled: true, lastFilledOn: "2027-02-25" }).code).toBe("CONTROLLED_MEDICATION");
    expect(status({ refillsLeft: 0, lastFilledOn: "2027-02-25" }).code).toBe("NO_REFILLS_LEFT");
    expect(status({ expiresOn: "2027-01-01", refillsLeft: 0 }).code).toBe("PRESCRIPTION_EXPIRED");
    expect(REFILL_REFUSALS.map((r) => r.code)).toEqual(["CONTROLLED_MEDICATION", "PRESCRIPTION_EXPIRED", "NO_REFILLS_LEFT", "REFILL_ALREADY_REQUESTED", "TOO_EARLY"]);
    expect(REFILL_ERRORS).toHaveLength(5);
  });

  it("says what to do instead, in one message", () => {
    expect(refillRefusalMessage(status({ refillsLeft: 0 }))).toBe("this prescription has no refills left: book a follow-up with the prescriber to have it renewed");
    for (const refusal of REFILL_REFUSALS) expect(refusal.instead({ rx: prescription(), today, policy: POLICY, openRequest: false }).length).toBeGreaterThan(10);
  });
});

describe("what a refill costs, and when it is ready", () => {
  const medication = { listPrice: 36 };
  const closedWeekends = { mon: { open: "09:00", close: "17:30" }, tue: { open: "09:00", close: "17:30" }, wed: { open: "09:00", close: "17:30" }, thu: { open: "09:00", close: "17:30" }, fri: { open: "09:00", close: "17:30" }, sat: null, sun: null };

  it("is the plan's prescription copay at a pharmacy in the plan's network, and the list price anywhere else", () => {
    expect(refillCost(medication, plan(), { networks: ["plan-a"] })).toEqual({ amount: 10, inNetwork: true });
    expect(refillCost(medication, plan(), { networks: ["plan-b"] })).toEqual({ amount: 36, inNetwork: false });
    expect(refillCost(medication, null, { networks: ["plan-a"] })).toEqual({ amount: 36, inNetwork: false });
  });

  it("is ready on the pharmacy's next open day after today", () => {
    expect(refillReadyOn({ hours: closedWeekends }, "2027-03-01")).toBe("2027-03-02");
    // Asked on a Friday at a pharmacy closed at weekends: Monday.
    expect(refillReadyOn({ hours: closedWeekends }, "2027-03-05")).toBe("2027-03-08");
    expect(refillReadyOn({ hours: { ...closedWeekends, sat: { open: "09:00", close: "13:00" } } }, "2027-03-05")).toBe("2027-03-06");
  });
});
