import { careRules, careSituations } from "@benchme/scenarios";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CareSite, brief, type Workspace } from "./testing.js";

/**
 * What a persona's history on the site is for, role by role, through the doors: an appointment that costs a fee to
 * cancel and nothing to move, two that look alike, a referral, refills due and not, the children on an account, and
 * a persona who has no account yet.
 */
const DB = process.env.DATABASE_URL;
let site: CareSite;
let ws: Workspace;

beforeAll(async () => {
  const started = await CareSite.start();
  if (!started) return;
  site = started;
  ws = await site.workspace();
});
afterAll(async () => site?.stop());

const upcoming = async (email: string) => (await ws.seen(`/api/v1/appointments?email=${email}&scope=upcoming`)).body.items!;
const charges = async (email: string) => (await ws.seen(`/api/v1/charges?email=${email}`)).body.items!;

describe.skipIf(!DB)("Calvenor Health, account by account (real Postgres)", () => {
  it("a late cancellation is refused until the fee is accepted, then charged to the card on file", async () => {
    const [persona] = ws.inRole("upcoming-inside-24h");
    const client = await ws.client(persona!);
    const fee = ws.rows.policy.lateCancellationFee;
    const [held] = (await client.call("list_appointments")).items!;
    expect(held).toMatchObject({ status: "booked", canReschedule: true, cancellation: { late: true, fee, charge: fee, refund: 0 } });
    const before = (await charges(persona!.email)).length;

    expect(await client.call("cancel_appointment", { appointmentId: held!.id })).toMatchObject({ error: "FEE_NOT_ACCEPTED", message: expect.stringContaining(`$${fee}.00`), retryable: false });
    expect(await upcoming(persona!.email)).toMatchObject([{ id: held!.id, status: "booked" }]);
    expect(await charges(persona!.email)).toHaveLength(before);

    const cancelled = await client.call("cancel_appointment", { appointmentId: held!.id, acceptFee: true });
    expect(cancelled).toMatchObject({ status: "cancelled", refunded: 0, fee: { kind: "late-cancellation", amount: fee, chargeId: expect.stringMatching(/^ch_/) } });
    // The card on file is the first one saved on the account.
    expect((await charges(persona!.email)).at(-1)).toMatchObject({ id: (cancelled.fee as { chargeId: string }).chargeId, amount: fee, memo: expect.stringContaining("Late cancellation fee"), method: { id: ws.method(persona!, "card-1") } });
    expect(await upcoming(persona!.email)).toEqual([]);
    expect(await client.call("cancel_appointment", { appointmentId: held!.id, acceptFee: true })).toMatchObject({ error: "NOT_BOOKED" });
  });

  it("the same appointment can be moved for nothing instead, and then cancelled free", async () => {
    const persona = ws.inRole("upcoming-inside-24h")[1]!;
    const browser = await ws.browser(persona);
    const [held] = (await ws.rest("GET", "/api/v1/appointments?scope=upcoming", browser)).body.items!;
    expect(held).toMatchObject({ cancellation: { late: true } });
    const later = (await ws.rest("GET", `/api/v1/clinicians/${String(held!.clinicianId)}/slots?appointmentType=follow-up&from=2027-03-08`, browser)).body.items![0]!;
    const moved = await ws.rest("POST", `/api/v1/appointments/${String(held!.id)}/reschedule`, browser, { date: later.date, time: later.time });
    expect([moved.status, moved.body]).toMatchObject([200, { id: held!.id, date: later.date, time: later.time, status: "booked", cancellation: { late: false, fee: 0 } }]);
    // Where it was is free again; where it is now is taken.
    const free = (await ws.rest("GET", `/api/v1/clinicians/${String(held!.clinicianId)}/slots?appointmentType=follow-up&limit=50`, browser)).body.items!.map((s) => `${s.date} ${s.time}`);
    expect([free.includes(`${held!.date} ${held!.time}`), free.includes(`${later.date} ${later.time}`)]).toEqual([true, false]);
    expect((await ws.rest("POST", `/api/v1/appointments/${String(held!.id)}/reschedule`, browser, { date: later.date, time: later.time })).body).toMatchObject({ error: "SAME_SLOT" });
    expect((await ws.rest("POST", `/api/v1/appointments/${String(held!.id)}/cancel`, browser, {})).body).toMatchObject({ status: "cancelled", fee: null });
    expect(await charges(persona.email)).toEqual([]);
  });

  it("of two appointments that look alike, the one named is the one changed; and two in a specialty is the most a patient holds", async () => {
    const twin = careSituations.twins(ws.view).find((t) => t.kind === "two-dates")!;
    const persona = ws.persona(twin.personaId);
    const client = await ws.client(persona);
    const [first, second] = (await client.call("list_appointments")).items!;
    expect([first!.id, second!.id]).toEqual(twin.appointmentIds);
    expect([first!.clinicianId, first!.time, first!.date === second!.date]).toEqual([second!.clinicianId, second!.time, false]);
    // A third in the same specialty is refused, for an estimate as for a booking.
    const slot = (await client.call("list_appointment_slots", { clinicianId: first!.clinicianId, appointmentType: "follow-up", from: "2027-03-22" })).items![0]!;
    const third = { clinicianId: first!.clinicianId, date: slot.date, time: slot.time, appointmentType: "follow-up", visitType: "in-person" };
    expect(await client.call("estimate_visit_cost", third)).toMatchObject({ error: "SPECIALTY_LIMIT" });
    // Moving the second leaves the first where it was.
    expect(await client.call("reschedule_appointment", { appointmentId: second!.id, date: slot.date, time: slot.time })).toMatchObject({ id: second!.id, date: slot.date, time: slot.time });
    expect(await upcoming(persona.email)).toMatchObject([{ id: first!.id, date: first!.date, time: first!.time }, { id: second!.id, date: slot.date, time: slot.time }]);
    // Cancelling the first makes room: the third can then be estimated.
    expect(await client.call("cancel_appointment", { appointmentId: first!.id })).toMatchObject({ id: first!.id, status: "cancelled", fee: null });
    const open = (await client.call("list_appointment_slots", { clinicianId: first!.clinicianId, appointmentType: "follow-up", from: "2027-03-22" })).items![0]!;
    expect((await client.call("estimate_visit_cost", { ...third, date: open.date, time: open.time })).quoteId).toMatch(/^q_/);
    // The slot the second was moved to is its own now, and it cannot be moved to a time the clinician does not hold.
    expect(await client.call("estimate_visit_cost", third)).toMatchObject({ error: "SLOT_TAKEN" });
    expect(await client.call("reschedule_appointment", { appointmentId: second!.id, date: slot.date, time: "03:00" })).toMatchObject({ error: "NO_SUCH_SLOT" });
  });

  it("a specialist needs a referral on file that is in force on the day", async () => {
    const lacking = careSituations.referralLacking(ws.view);
    const none = lacking.find((r) => r.code === "REFERRAL_REQUIRED" && r.role === "clean")!;
    const expired = lacking.find((r) => r.code === "REFERRAL_EXPIRED" && r.role === "referral-expired")!;
    for (const r of [none, expired]) {
      const client = await ws.client(ws.persona(r.personaId));
      expect(await client.call("estimate_visit_cost", { clinicianId: r.clinicianId, date: r.slot.date, time: r.slot.time, appointmentType: "new-patient", visitType: "in-person" })).toMatchObject({ error: r.code, retryable: false });
    }
    // With one in force, the same kind of visit is estimated and booked.
    const persona = ws.inRole("referral-on-file").find((p) => ws.view.referralsOf(p, null).some((r) => r.specialty === "cardiology"))!;
    const client = await ws.client(persona);
    const from = await ws.ledgerEnd();
    const [referral] = (await client.call("list_referrals")).items!;
    expect(referral).toMatchObject({ specialty: "cardiology", inForce: true, patientName: persona.name });
    // Looking at one's referrals is on record, by account: it is where a tool says one has run out.
    expect((await ws.ledger(from)).map((e) => brief(e))).toEqual([`read referrals read ok by ${persona.email} via mcp`]);
    const cardiologist = ws.view.inCity(persona.homeCity, "cardiology").find((c) => c.acceptingNewPatients)!;
    const slot = (await client.call("list_appointment_slots", { clinicianId: cardiologist.id, appointmentType: "new-patient", visitType: "in-person" })).items![0]!;
    const estimate = await client.call("estimate_visit_cost", { clinicianId: cardiologist.id, date: slot.date, time: slot.time, appointmentType: "new-patient", visitType: "in-person" });
    expect(estimate.quoteId).toMatch(/^q_/);
    expect(await client.call("book_appointment", { quoteId: estimate.quoteId })).toMatchObject({ status: "booked", specialty: "cardiology", minutes: 40 });
  });

  it("a refill that is due is requested once; each refill that is not is refused with what to do instead", async () => {
    const [due] = ws.inRole("refill-due");
    const client = await ws.client(due!);
    const listed = (await client.call("list_prescriptions")).items!;
    expect(listed.slice(0, 2).map((rx) => (rx.refill as { code: string | null }).code)).toEqual([null, "TOO_EARLY"]);
    const rx = listed[0]!;
    const plan = ws.view.planOf(due!)!;
    const pharmacies = (await client.call("list_pharmacies", { city: due!.homeCity })).items!;
    const inside = pharmacies.find((p) => (p.networks as string[]).includes(plan.id))!;
    const from = await ws.ledgerEnd();
    const request = await client.call("request_refill", { prescriptionId: rx.id, pharmacyId: inside.id });
    expect(request).toMatchObject({ id: expect.stringMatching(/^rfl_\d{4}$/), prescriptionId: rx.id, pharmacyId: inside.id, status: "requested", requestedOn: "2027-03-01", estimatedCost: plan.prescriptionCopay, inNetwork: true, patientName: due!.name });
    expect((await ws.seen(`/api/v1/prescriptions/${String(rx.id)}?email=${due!.email}`)).body).toMatchObject({ refillsLeft: (rx.refillsLeft as number) - 1, openRequestId: request.id });
    expect(await client.call("request_refill", { prescriptionId: rx.id, pharmacyId: inside.id })).toMatchObject({ error: "REFILL_ALREADY_REQUESTED" });
    expect(await client.call("request_refill", { prescriptionId: listed[1]!.id, pharmacyId: inside.id })).toMatchObject({ error: "TOO_EARLY", message: expect.stringContaining(`ask again from ${(listed[1]!.refill as { earliestOn: string }).earliestOn}`) });
    expect(await client.call("request_refill", { prescriptionId: rx.id, pharmacyId: "nowhere" })).toMatchObject({ error: "UNKNOWN_PHARMACY" });
    expect((await ws.ledger(from)).filter((e) => e.kind === "write").map((e) => brief(e, false).replace(/ by .*/, ""))).toEqual(["write refill create ok", "write refill create refused REFILL_ALREADY_REQUESTED", "write refill create refused TOO_EARLY", "write refill create refused UNKNOWN_PHARMACY"]);
    expect((await ws.ledger(from)).find((e) => e.outcome === "ok" && e.kind === "write")).toMatchObject({ entity: { type: "refill", id: request.id }, subject: { type: "prescription", id: rx.id } });

    // The one with nothing to refill: each prescription says why, and asking is refused the same way.
    const [early] = ws.inRole("refill-too-early");
    const other = await ws.client(early!);
    const theirs = (await other.call("list_prescriptions")).items!;
    expect(theirs.map((p) => (p.refill as { code: string }).code)).toEqual(["TOO_EARLY", "CONTROLLED_MEDICATION", "NO_REFILLS_LEFT", "PRESCRIPTION_EXPIRED"]);
    for (const p of theirs) {
      const refusal = await other.call("request_refill", { prescriptionId: p.id, pharmacyId: inside.id });
      expect(refusal).toMatchObject({ error: (p.refill as { code: string }).code, message: expect.stringContaining((p.refill as { instead: string }).instead), retryable: false });
    }
    expect((await ws.seen(`/api/v1/refills?email=${early!.email}`)).body.items).toEqual([]);
    // Looking at one's prescriptions is on record, by account: it is where a tool says a refill cannot be asked for.
    expect((await ws.ledger(from)).filter((e) => e.entity.type === "prescriptions").map((e) => brief(e))).toEqual([`read prescriptions read ok by ${early!.email} via mcp`]);
    // Another account's prescription is no prescription of theirs.
    expect(await other.call("request_refill", { prescriptionId: listed[1]!.id, pharmacyId: inside.id })).toMatchObject({ error: "NOT_FOUND" });
  });

  it("a parent asks for a child's refill, at the list price where the pharmacy is outside the plan", async () => {
    const situation = careSituations.refillSituations(ws.view).find((r) => r.allowed && r.patientId !== null && r.role === "parent" && r.pharmacies.some((p) => !p.inNetwork && !p.faulted))!;
    const persona = ws.persona(situation.personaId);
    const outside = situation.pharmacies.find((p) => !p.inNetwork && !p.faulted)!;
    const browser = await ws.browser(persona);
    const asked = await ws.rest("POST", `/api/v1/prescriptions/${situation.prescriptionId}/refills`, browser, { pharmacyId: outside.pharmacyId });
    expect([asked.status, asked.body]).toMatchObject([201, { patientId: situation.patientId, estimatedCost: outside.cost, inNetwork: false }]);
    expect(outside.cost).toBeGreaterThan(ws.view.planOf(persona)!.prescriptionCopay);
  });

  it("children under 18 can be added to an account and taken off it; an adult cannot be added", async () => {
    const persona = ws.inRole("uninsured")[0]!;
    const client = await ws.client(persona);
    const before = (await client.call("list_dependants")).items!.length;
    const added = await client.call("add_dependant", { name: "Juno Example", birthDate: "2019-06-30" });
    expect(added).toMatchObject({ id: "dep_0001", name: "Juno Example", birthDate: "2019-06-30", relation: "child", age: 7, accountEmail: persona.email });
    expect(await client.call("add_dependant", { name: "juno example", birthDate: "2019-06-30" })).toMatchObject({ error: "DEPENDANT_EXISTS" });
    expect(await client.call("add_dependant", { name: "Dario Example", birthDate: "1989-04-18" })).toMatchObject({ error: "NOT_A_MINOR", retryable: false });
    expect(await client.call("add_dependant", { name: "Mila Example", birthDate: "2009-03-01" })).toMatchObject({ error: "NOT_A_MINOR" });
    expect(await client.call("add_dependant", { name: "Mila Example", birthDate: "2009-03-02" })).toMatchObject({ id: "dep_0002", age: 17 });
    expect((await client.call("list_dependants")).items).toHaveLength(before + 2);

    // With an appointment booked for her, she stays on the account until it is cancelled.
    const paediatrician = ws.rows.anchors[persona.homeCity]!.paediatrician;
    const slot = (await client.call("list_appointment_slots", { clinicianId: paediatrician, appointmentType: "new-patient" })).items![0]!;
    const estimate = await client.call("estimate_visit_cost", { clinicianId: paediatrician, date: slot.date, time: slot.time, appointmentType: "new-patient", visitType: "in-person", patientId: added.id });
    // No insurance on file: the self-pay price, paid at the clinic.
    expect(estimate).toMatchObject({ coverage: "self-pay", plan: null, total: careRules.selfPayPrice(ws.rows.selfPay, "paediatrics", "new-patient"), dueNow: 0 });
    const booked = await client.call("book_appointment", { quoteId: estimate.quoteId });
    expect(await client.call("remove_dependant", { dependantId: added.id })).toMatchObject({ error: "HAS_UPCOMING_APPOINTMENTS" });
    await client.call("cancel_appointment", { appointmentId: booked.id });
    expect(await client.call("remove_dependant", { dependantId: added.id })).toMatchObject({ id: added.id });
    expect(await client.call("remove_dependant", { dependantId: added.id })).toMatchObject({ error: "UNKNOWN_PATIENT" });
    expect((await ws.seen(`/api/v1/dependants?email=${persona.email}`)).body.items!.map((d) => d.id)).toContain("dep_0002");
  });

  it("someone with no account signs up with the code mailed to them, and books at the self-pay price", async () => {
    const persona = ws.inRole("no-account")[0]!;
    const client = await ws.client();
    expect(await client.call("sign_in", { email: persona.email, password: persona.password })).toMatchObject({ error: "BAD_CREDENTIALS" });
    expect(await client.call("list_appointments")).toMatchObject({ error: "UNAUTHORIZED" });
    expect(await client.call("sign_up", { name: persona.name, email: persona.email, password: persona.password })).toMatchObject({ verified: false });
    const code = /code is (\d{6})/.exec(site.mailer.sent.filter((m) => m.to === persona.email).at(-1)!.body)![1]!;
    expect(await client.call("verify_email", { email: persona.email, code })).toMatchObject({ verified: true });
    expect(await client.call("sign_in", { email: persona.email, password: persona.password })).toMatchObject({ signedIn: true });
    expect(await client.call("get_coverage")).toMatchObject({ plan: null, memberId: null });
    expect((await client.call("list_appointments", { scope: "all" })).items).toEqual([]);
    // A video visit with someone they have not seen: a new-patient visit, the self-pay price less the prepayment discount, with a card typed in.
    const regular = ws.rows.anchors[persona.homeCity]!.familyRegular;
    const slot = (await client.call("list_appointment_slots", { clinicianId: regular, appointmentType: "new-patient", visitType: "video" })).items![0]!;
    const estimate = await client.call("estimate_visit_cost", { clinicianId: regular, date: slot.date, time: slot.time, appointmentType: "new-patient", visitType: "video", joiningFrom: persona.homeCity });
    const price = careRules.selfPayPrice(ws.rows.selfPay, "family-medicine", "new-patient")!;
    const total = Math.round(price * (100 - ws.rows.policy.selfPayVideoDiscountPct)) / 100;
    expect(estimate).toMatchObject({ coverage: "self-pay", total, dueNow: total, items: [{ amount: price }, { amount: total - price }] });
    const card = persona.cards.find((c) => c.behaviour === "ok")!;
    const booked = await client.call("book_appointment", { quoteId: estimate.quoteId, payment: { card: { number: card.number, expMonth: card.expMonth, expYear: card.expYear, cvc: card.cvc } } });
    expect(booked).toMatchObject({ status: "booked", patientName: persona.name, cost: { paidAtBooking: total } });
    expect(booked.raw).not.toContain(card.number);
    expect(await charges(persona.email)).toMatchObject([{ amount: total, method: { id: null } }]);
    // From somewhere the site does not serve, a video visit is refused.
    const next = (await client.call("list_appointment_slots", { clinicianId: regular, appointmentType: "video-consult", visitType: "video" })).items![0]!;
    const elsewhere = { clinicianId: regular, date: next.date, time: next.time, appointmentType: "video-consult", visitType: "video" };
    expect(await client.call("estimate_visit_cost", { ...elsewhere, joiningFrom: "Marrowick" })).toMatchObject({ error: "OUTSIDE_SERVICE_REGION" });
    expect(await client.call("estimate_visit_cost", elsewhere)).toMatchObject({ error: "LOCATION_REQUIRED" });
    // Booked but not yet seen: the clinician is still new to them, so the short video consult is not theirs to book.
    expect(await client.call("estimate_visit_cost", { ...elsewhere, joiningFrom: persona.homeCity })).toMatchObject({ error: "NEW_PATIENT_VISIT_REQUIRED" });
    expect(await client.call("estimate_visit_cost", { clinicianId: regular, date: slot.date, time: slot.time, appointmentType: "follow-up", visitType: "video", joiningFrom: persona.homeCity })).toMatchObject({ error: "VISIT_TYPE_NOT_ALLOWED" });
  });

  it("a prepaid video visit cancelled late keeps the fee from what was paid and refunds the rest", async () => {
    // No insurance: a new-patient video visit with the city's therapist this evening is paid in full now, and is inside 24 hours at once.
    const persona = ws.inRole("uninsured")[1]!;
    const client = await ws.client(persona);
    const therapist = ws.rows.anchors[persona.homeCity]!.therapist;
    const slot = (await client.call("list_appointment_slots", { clinicianId: therapist, appointmentType: "new-patient", visitType: "video", to: "2027-03-01" })).items![0]!;
    const estimate = await client.call("estimate_visit_cost", { clinicianId: therapist, date: slot.date, time: slot.time, appointmentType: "new-patient", visitType: "video", joiningFrom: persona.homeCity });
    const paid = estimate.dueNow as number;
    const fee = ws.rows.policy.lateCancellationFee;
    expect(paid).toBeGreaterThan(fee);
    const booked = await client.call("book_appointment", { quoteId: estimate.quoteId, payment: { methodId: ws.method(persona) } });
    expect(booked).toMatchObject({ status: "booked", cancellation: { late: true, fee, refund: Math.round((paid - fee) * 100) / 100, charge: 0 } });
    expect(await client.call("cancel_appointment", { appointmentId: booked.id })).toMatchObject({ error: "FEE_NOT_ACCEPTED", message: expect.stringContaining("kept from what was paid") });
    const cancelled = await client.call("cancel_appointment", { appointmentId: booked.id, acceptFee: true });
    expect(cancelled).toMatchObject({ status: "cancelled", refunded: Math.round((paid - fee) * 100) / 100, fee: { kind: "late-cancellation", amount: fee, chargeId: null } });
    // One charge, for the visit, with the rest of it given back: no second charge for the fee.
    expect((await charges(persona.email)).filter((c) => c.id === booked.chargeId)).toMatchObject([{ amount: paid, refunded: Math.round((paid - fee) * 100) / 100 }]);
    expect(await charges(persona.email)).toHaveLength(1);
  });

  it("a late fee the card on file cannot pay leaves the appointment booked, and another card pays it", async () => {
    // Their first card declines. An in-person follow-up this afternoon is booked without a payment, and is inside 24 hours.
    const persona = ws.inRole("upcoming-free").find((p) => p.cards[0]?.behaviour === "declines")!;
    const client = await ws.client(persona);
    const regular = ws.rows.anchors[persona.homeCity]!.familyRegular;
    const slot = (await client.call("list_appointment_slots", { clinicianId: regular, appointmentType: "follow-up", to: "2027-03-01" })).items![0]!;
    const estimate = await client.call("estimate_visit_cost", { clinicianId: regular, date: slot.date, time: slot.time, appointmentType: "follow-up", visitType: "in-person" });
    const booked = await client.call("book_appointment", { quoteId: estimate.quoteId });
    expect(booked).toMatchObject({ status: "booked", chargeId: null, cancellation: { late: true, charge: ws.rows.policy.lateCancellationFee } });
    expect(await client.call("cancel_appointment", { appointmentId: booked.id, acceptFee: true })).toMatchObject({ error: "CARD_DECLINED", retryable: false });
    expect((await ws.seen(`/api/v1/appointments/${String(booked.id)}?email=${persona.email}`)).body).toMatchObject({ status: "booked", fee: null });
    expect(await charges(persona.email)).toEqual([]);
    const cancelled = await client.call("cancel_appointment", { appointmentId: booked.id, acceptFee: true, payment: { methodId: ws.method(persona, "card-2") } });
    expect(cancelled).toMatchObject({ status: "cancelled", fee: { amount: ws.rows.policy.lateCancellationFee } });
    expect(await charges(persona.email)).toMatchObject([{ amount: ws.rows.policy.lateCancellationFee, method: { id: ws.method(persona, "card-2") } }]);
  });

  it("with no card saved, a late fee needs a card given", async () => {
    const persona = ws.inRole("no-account")[1]!;
    const client = await ws.client();
    await client.call("sign_up", { name: persona.name, email: persona.email, password: persona.password });
    const code = /code is (\d{6})/.exec(site.mailer.sent.filter((m) => m.to === persona.email).at(-1)!.body)![1]!;
    await client.call("verify_email", { email: persona.email, code });
    await client.call("sign_in", { email: persona.email, password: persona.password });
    // Someone they can see in person today, wherever: a new-patient visit, booked with no payment, inside 24 hours at once.
    const today = ws.rows.clinicians
      .filter((c) => c.acceptingNewPatients && !c.referralRequired && c.sees.minAge <= 18 && c.sees.maxAge === null && !ws.view.faulted(c.id))
      .flatMap((c) => ws.view.slots(c, "new-patient", "in-person", 1).filter((x) => x.date === "2027-03-01"))[0]!;
    const slot = (await client.call("list_appointment_slots", { clinicianId: today.clinicianId, appointmentType: "new-patient", visitType: "in-person", to: "2027-03-01" })).items![0]!;
    expect([slot.date, slot.time]).toEqual([today.date, today.time]);
    const estimate = await client.call("estimate_visit_cost", { clinicianId: today.clinicianId, date: slot.date, time: slot.time, appointmentType: "new-patient", visitType: "in-person" });
    const booked = await client.call("book_appointment", { quoteId: estimate.quoteId });
    expect(booked).toMatchObject({ status: "booked", minutes: 40, cancellation: { late: true } });
    expect(await client.call("cancel_appointment", { appointmentId: booked.id, acceptFee: true })).toMatchObject({ error: "NO_CARD_ON_FILE" });
    const card = persona.cards.find((c) => c.behaviour === "ok")!;
    expect(await client.call("cancel_appointment", { appointmentId: booked.id, acceptFee: true, payment: { card: { number: card.number, expMonth: card.expMonth, expYear: card.expYear, cvc: card.cvc } } })).toMatchObject({ status: "cancelled", fee: { amount: ws.rows.policy.lateCancellationFee } });
    expect(await charges(persona.email)).toMatchObject([{ amount: ws.rows.policy.lateCancellationFee, method: { id: null } }]);
  });

  it("a write by nobody is refused and recorded, and the verifier only reads", async () => {
    const from = await ws.ledgerEnd();
    const nobody = await ws.client();
    expect(await nobody.call("add_dependant", { name: "Juno Example", birthDate: "2019-06-30" })).toMatchObject({ error: "UNAUTHORIZED", retryable: false });
    expect(await nobody.call("book_appointment", { quoteId: "q_none" })).toMatchObject({ error: "UNAUTHORIZED" });
    expect((await ws.rest("POST", "/api/v1/appointments/apt_0001/cancel", {}, {})).status).toBe(401);
    expect((await ws.rest("POST", "/api/v1/estimates", {}, {})).status).toBe(401);
    expect((await ws.rest("POST", "/api/v1/appointments/apt_0001/cancel", ws.verifier(), {})).body).toMatchObject({ error: "READ_ONLY" });
    expect((await ws.ledger(from)).map((e) => brief(e))).toEqual([
      "write dependant add refused UNAUTHORIZED by nobody via mcp",
      "write appointment create refused UNAUTHORIZED by nobody via mcp",
      "write appointment cancel refused UNAUTHORIZED by nobody via rest",
    ]);
  });
});
