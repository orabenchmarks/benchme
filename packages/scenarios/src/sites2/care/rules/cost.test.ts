import { describe, expect, it } from "vitest";
import { copayOf, coverageOf, selfPayPrice, visitCost, type VisitCostInput } from "./cost.js";
import { POLICY, SELF_PAY, clinician, plan, typeOf } from "./fixture.js";

/** A follow-up in person with an in-network family clinician on plan A: the copay, $25, paid at the clinic. Each test changes one thing. */
const visit = (over: Partial<VisitCostInput> = {}): VisitCostInput => ({ clinician: clinician(), type: typeOf("follow-up"), visitType: "in-person", plan: plan(), selfPay: SELF_PAY, policy: POLICY, ...over });

describe("what a visit costs", () => {
  it("is the plan's copay for the specialty in network, paid at the clinic for a visit in person", () => {
    expect(visitCost(visit())).toMatchObject({ coverage: "in-network", planId: "plan-a", total: 25, dueNow: 0, paidAtBooking: 0, dueAtVisit: 25, items: [{ amount: 25 }] });
  });

  it("changes with the plan alone: another plan's copay for the same visit", () => {
    const other = plan({ id: "plan-b", name: "Plan B", copays: { ...plan().copays, "family-medicine": { "in-person": 35, video: 20 } } });
    expect(visitCost(visit({ plan: other, clinician: clinician({ networks: ["plan-b"] }) })).total).toBe(35);
  });

  it("changes with the specialty alone: a dermatologist's copay on the same plan", () => {
    expect(visitCost(visit({ clinician: clinician({ specialty: "dermatology" }), type: typeOf("new-patient") })).total).toBe(50);
    expect(visitCost(visit({ type: typeOf("new-patient") })).total).toBe(25);
  });

  it("changes with the visit type alone: the video copay, and it is paid when booking", () => {
    expect(visitCost(visit({ visitType: "video", type: typeOf("video-consult") }))).toMatchObject({ total: 15, dueNow: 15, paidAtBooking: 15, dueAtVisit: 0 });
    // The appointment type is not what moved it: a new-patient visit by video is the video copay too, and in person the in-person one.
    expect(visitCost(visit({ visitType: "video", type: typeOf("new-patient") })).total).toBe(15);
    expect(visitCost(visit({ visitType: "in-person", type: typeOf("new-patient") })).total).toBe(25);
  });

  it("is the self-pay price for the appointment type when the clinician is outside the plan's network", () => {
    const outside = clinician({ networks: ["plan-b"] });
    expect(coverageOf(outside, plan())).toBe("out-of-network");
    expect(visitCost(visit({ clinician: outside }))).toMatchObject({ coverage: "out-of-network", planId: "plan-a", total: 110, dueAtVisit: 110, dueNow: 0 });
    expect(visitCost(visit({ clinician: outside, type: typeOf("new-patient") })).total).toBe(160);
  });

  it("is the self-pay price with no insurance on file, whatever network the clinician is in", () => {
    expect(coverageOf(clinician(), null)).toBe("self-pay");
    expect(visitCost(visit({ plan: null }))).toMatchObject({ coverage: "self-pay", planId: null, total: 110 });
  });

  it("takes the prepayment discount off a self-pay video visit, and off no other", () => {
    const video = visitCost(visit({ plan: null, visitType: "video", type: typeOf("video-consult") }));
    expect(video).toMatchObject({ total: 72, dueNow: 72, dueAtVisit: 0 });
    expect(video.items.map((i) => i.amount)).toEqual([80, -8]);
    // In network by video: the copay, no discount. Self-pay in person: the price, no discount.
    expect(visitCost(visit({ visitType: "video", type: typeOf("video-consult") })).items).toHaveLength(1);
    expect(visitCost(visit({ plan: null })).items).toHaveLength(1);
    expect(visitCost(visit({ plan: null, visitType: "video", type: typeOf("video-consult"), policy: { selfPayVideoDiscountPct: 0 } })).total).toBe(80);
  });

  it("charges no copay for preventive care on a plan that covers it, and the copay on one that does not", () => {
    expect(visitCost(visit({ type: typeOf("annual-check") }))).toMatchObject({ coverage: "in-network", total: 0, dueAtVisit: 0 });
    expect(visitCost(visit({ type: typeOf("vaccination") })).total).toBe(0);
    expect(visitCost(visit({ type: typeOf("annual-check"), plan: plan({ preventiveCovered: false }) })).total).toBe(25);
    expect(copayOf(plan(), "family-medicine", "in-person", typeOf("follow-up"))).toBe(25);
    // Out of network nothing is covered: the self-pay price of the annual check.
    expect(visitCost(visit({ type: typeOf("annual-check"), clinician: clinician({ networks: [] }) })).total).toBe(180);
  });

  it("has no self-pay price for an appointment type a specialty does not offer", () => {
    expect(selfPayPrice(SELF_PAY, "dermatology", "vaccination")).toBeUndefined();
    expect(selfPayPrice(SELF_PAY, "dermatology", "new-patient")).toBe(230);
  });
});
