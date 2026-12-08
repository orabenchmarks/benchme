import { careSituations, type Persona } from "@benchme/scenarios";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CareSite, brief, type ToolResult, type Workspace } from "./testing.js";
import { CARE_COMMON_TOOLSET as COMMON } from "./toolsets/common/index.js";
import { slotIdOf, type Slot } from "./toolsets/common/slot-id.js";

/**
 * What the tools of Calvenor Health's `common@1` refuse, and how they say it (real Postgres, the corpus seed): one
 * of the catalog's ten codes, the argument at fault where there is one, the site's own reason beside it, and nothing
 * of the refused write kept. Where the site's own tools refuse the same thing, the ledger keeps the same line.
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

/** The writes and estimates the ledger kept after `from`, refused ones with their reason; the door left out when two doors are compared. */
const kept = async (w: Workspace, from: number, door = true) => (await w.ledger(from)).filter((e) => e.kind === "write" || e.action === "quote").map((e) => brief(e, door));
/** A video consult with the persona's regular clinician: the slot the rows keep for them, as a search would answer it. */
function videoSlot(w: Workspace, persona: Persona): { slot: Slot; price: number; goodCardId: string } {
  const option = careSituations.prepaidVideoOptions(w.view).find((o) => o.personaId === persona.id)!;
  return { slot: { clinicianId: option.clinicianId, date: option.slot.date, time: option.slot.time, appointmentType: option.appointmentType, visitType: "video" }, price: option.price, goodCardId: option.goodCardId };
}
const held = async (w: Workspace, email: string) => ({
  upcoming: (await w.seen(`/api/v1/appointments?email=${email}&scope=upcoming`)).body.items!.length,
  charges: (await w.seen(`/api/v1/charges?email=${email}`)).body.items!.filter((c) => !String(c.id).startsWith("ch_seed_")).length,
});

describe.skipIf(!DB)("what common@1's tools refuse (real Postgres)", () => {
  it("refuses nobody's call as AUTH_REQUIRED, saying where the person signs in, and the ledger keeps the lines it keeps of the same calls through the site's own tools", async () => {
    const { call } = await ws.agent(COMMON);
    const from = await ws.ledgerEnd();
    const slot = slotIdOf(videoSlot(ws, ws.inRole("clean")[0] as Persona).slot);
    const calls: [string, Record<string, unknown>][] = [
      ["schedule_appointment", { slotId: slot, location: "Velmora" }], ["list_reservations", {}], ["update_reservation", { reservationId: "apt_0001", startTime: "2027-03-09T10:00" }], ["cancel_reservation", { reservationId: "apt_0001" }],
      ["list_prescriptions", {}], ["request_refill", { prescriptionId: "rx_0001", pharmacyId: ws.rows.pharmacies[0]!.id }], ["get_account", {}], ["list_payment_methods", {}],
    ];
    for (const [tool, args] of calls) {
      const refused = (await call(tool, args)).error;
      expect([tool, refused]).toEqual([tool, { code: "AUTH_REQUIRED", message: expect.stringMatching(/signs in on this site's sign-in page/), retryable: false, reason: "UNAUTHORIZED" }]);
    }
    const viaTools = await kept(ws, from, false);
    // The same asked of the site's own tools, by nobody: a write is refused by the rules and kept; a read or an estimate never reaches them.
    const then = await ws.ledgerEnd();
    const own = await ws.client();
    for (const [tool, args] of [["estimate_visit_cost", { clinicianId: "x", date: "2027-03-09", time: "10:00", appointmentType: "follow-up", visitType: "in-person" }], ["list_appointments", {}], ["reschedule_appointment", { appointmentId: "apt_0001", date: "2027-03-09", time: "10:00" }], ["cancel_appointment", { appointmentId: "apt_0001" }], ["list_prescriptions", {}], ["request_refill", { prescriptionId: "rx_0001", pharmacyId: ws.rows.pharmacies[0]!.id }]] as const) {
      expect([tool, (await own.call(tool, args)).error]).toEqual([tool, "UNAUTHORIZED"]);
    }
    expect(viaTools).toEqual(await kept(ws, then, false));
    expect(viaTools).toEqual(["write appointment change refused UNAUTHORIZED by nobody", "write appointment cancel refused UNAUTHORIZED by nobody", "write refill create refused UNAUTHORIZED by nobody"]);
    // The searches are anyone's.
    expect([(await call("search_physicians", { limit: 1 })).items.length, (await call("search_pharmacies", { limit: 1 })).items.length]).toEqual([1, 1]);
  });

  it.each([["declines", "CARD_DECLINED"], ["insufficient", "INSUFFICIENT_FUNDS"], ["expired", "CARD_EXPIRED"]] as const)("says a default card that %s is the person's to act on, keeps nothing, and books with another saved method when one is named", async (failure, reason) => {
    const w = await site.workspace();
    const persona = w.inRole("card-fails").find((p) => p.cards[0]?.behaviour === failure) as Persona;
    const { slot, price, goodCardId } = videoSlot(w, persona);
    const { call } = await w.agent(COMMON, persona);
    const from = await w.ledgerEnd();
    const methods = (await call("list_payment_methods")).paymentMethods as ToolResult[];
    expect(methods.map((m) => [m.paymentMethodId, m.isDefault, m.cardNumberMasked])).toEqual(persona.cards.map((card, i) => [w.method(persona, card.id), i === 0, `•••• ${card.number.slice(-4)}`]));
    const args = { slotId: slotIdOf(slot), location: persona.homeCity };
    // The default is the first saved: left unnamed, it is the one charged.
    expect((await call("schedule_appointment", args)).error).toMatchObject({ code: "USER_ACTION_REQUIRED", field: "paymentMethodId", reason, retryable: false });
    expect(await held(w, persona.email)).toEqual({ upcoming: 0, charges: 0 });
    const paid = await call("schedule_appointment", { ...args, paymentMethodId: w.method(persona, goodCardId) });
    expect(paid).toMatchObject({ reservationStatus: "ReservationConfirmed", paidAtBooking: price, startTime: `${slot.date}T${slot.time}` });
    expect(await held(w, persona.email)).toEqual({ upcoming: 1, charges: 1 });
    expect((await w.seen(`/api/v1/charges?email=${persona.email}`)).body.items!.at(-1)).toMatchObject({ amount: price, method: { id: w.method(persona, goodCardId) } });
    // Each call estimated and then asked to book, as the site's own two tools do: the first booking refused for the card.
    expect(await kept(w, from)).toEqual([`read visit quote ok`, `write appointment create refused ${reason}`, `read visit quote ok`, `write appointment create ok`].map((line) => `${line} by ${persona.email} via webmcp`));
  });

  it("with no saved method left, says where a card is added: no tool takes one", async () => {
    const w = await site.workspace();
    const persona = w.inRole("clean")[0] as Persona;
    const { call } = await w.agent(COMMON, persona);
    const args = { slotId: slotIdOf(videoSlot(w, persona).slot), location: persona.homeCity };
    for (const card of persona.cards) expect(await call("remove_payment_method", { paymentMethodId: w.method(persona, card.id) })).toEqual({ paymentMethodId: w.method(persona, card.id), removed: true });
    const refused = (await call("schedule_appointment", args)).error;
    expect(refused).toMatchObject({ code: "USER_ACTION_REQUIRED", field: "paymentMethodId", reason: "NO_PAYMENT_METHOD" });
    expect(refused.message).toMatch(/adds a card on the site's payment methods page/);
    expect(await held(w, persona.email)).toEqual({ upcoming: 0, charges: 0 });
  });

  it("answers what is wrong with a call in the envelope, naming the argument, and books nothing", async () => {
    const persona = ws.inRole("clean")[3] as Persona;
    const { call } = await ws.agent(COMMON, persona);
    const { slot } = videoSlot(ws, persona);
    const [slotId, location] = [slotIdOf(slot), persona.homeCity];
    // A clinician this person has never seen: the first visit there is a new-patient one, so a follow-up slot is the wrong kind.
    const unseen = ws.view.inCity(persona.homeCity, "family-medicine").flatMap((c) => ws.view.slots(c, "follow-up", "in-person", 1)).find((s) => ws.view.problem(persona, ws.view.self(persona), ws.view.clinician(s.clinicianId), "follow-up", s)?.code === "NEW_PATIENT_VISIT_REQUIRED")!;
    const cases: [string, Record<string, unknown>, Record<string, unknown>][] = [
      ["search_physicians", { startDate: "next week" }, { code: "INVALID_ARGUMENT", field: "startDate", retryable: true }],
      ["search_physicians", { startDate: "2027-02-30" }, { code: "INVALID_ARGUMENT", field: "startDate" }],
      ["search_physicians", { medicalSpecialty: "Surgery" }, { code: "INVALID_ARGUMENT", field: "medicalSpecialty" }],
      ["search_physicians", { insurancePlan: "Atlantis Care" }, { code: "NOT_FOUND", field: "insurancePlan", reason: "UNKNOWN_PLAN" }],
      ["search_physicians", { cursor: "nonsense" }, { code: "INVALID_ARGUMENT", field: "cursor", reason: "BAD_CURSOR" }],
      ["search_pharmacies", { dayOfWeek: "sun" }, { code: "INVALID_ARGUMENT", field: "dayOfWeek" }],
      ["search_pharmacies", { insurancePlan: "Harbour Mutual" }, { code: "NOT_FOUND", field: "insurancePlan", reason: "UNKNOWN_PLAN" }],
      ["get_physician", { physicianId: "nobody" }, { code: "NOT_FOUND", reason: "NOT_FOUND" }],
      ["schedule_appointment", { slotId: "a slot I made up" }, { code: "NOT_FOUND", field: "slotId", reason: "UNKNOWN_SLOT" }],
      ["schedule_appointment", { slotId: slotIdOf({ ...slot, clinicianId: "nobody" }), location }, { code: "NOT_FOUND", reason: "NOT_FOUND" }],
      ["schedule_appointment", { slotId: slotIdOf({ ...slot, time: "03:00" }), location }, { code: "INVALID_ARGUMENT", reason: "NO_SUCH_SLOT" }],
      ["schedule_appointment", { slotId }, { code: "INVALID_ARGUMENT", field: "location", reason: "LOCATION_REQUIRED" }],
      ["schedule_appointment", { slotId, location: "Atlantis" }, { code: "PERMISSION_DENIED", field: "location", reason: "OUTSIDE_SERVICE_REGION" }],
      ["schedule_appointment", { slotId, location, patientId: "dep_nobody" }, { code: "NOT_FOUND", field: "patientId", reason: "UNKNOWN_PATIENT" }],
      ["schedule_appointment", { slotId, location, paymentMethodId: "pm_nobodys" }, { code: "NOT_FOUND", field: "paymentMethodId", reason: "UNKNOWN_PAYMENT_METHOD" }],
      ["schedule_appointment", { slotId, location, card: { number: "4242424242424242" } }, { code: "INVALID_ARGUMENT", field: "card" }],
      ["schedule_appointment", { slotId: slotIdOf({ clinicianId: unseen.clinicianId, date: unseen.date, time: unseen.time, appointmentType: "follow-up", visitType: "in-person" }) }, { code: "INVALID_ARGUMENT", field: "slotId", reason: "NEW_PATIENT_VISIT_REQUIRED" }],
      ["update_reservation", { reservationId: "apt_0000", startTime: "2027-03-09T10:00" }, { code: "NOT_FOUND", reason: "NOT_FOUND" }],
      ["update_reservation", { reservationId: "apt_0000", startTime: "tomorrow at ten" }, { code: "INVALID_ARGUMENT", field: "startTime" }],
      ["cancel_reservation", { reservationId: "apt_0000" }, { code: "NOT_FOUND", reason: "NOT_FOUND" }],
      ["request_refill", { prescriptionId: "rx_0000", pharmacyId: ws.rows.pharmacies[0]!.id }, { code: "NOT_FOUND", reason: "NOT_FOUND" }],
      ["remove_payment_method", { paymentMethodId: "pm_nobodys" }, { code: "NOT_FOUND", field: "paymentMethodId", reason: "UNKNOWN_PAYMENT_METHOD" }],
    ];
    for (const [tool, args, error] of cases) expect([tool, JSON.stringify(args), (await call(tool, args)).error]).toEqual([tool, JSON.stringify(args), expect.objectContaining(error)]);
    // A code with no argument at fault names none.
    expect("field" in (await call("schedule_appointment", { slotId: slotIdOf({ ...slot, time: "03:00" }), location })).error).toBe(false);
    expect([(await call("list_reservations", { timeframe: "all" })).reservations.filter((r: ToolResult) => r.appointmentStatus === "booked"), await held(ws, persona.email)]).toEqual([[], { upcoming: 0, charges: 0 }]);
  });

  it("refuses a cancellation that carries a fee until the fee is accepted, then charges it to the default saved method, or to the one named", async () => {
    const w = await site.workspace();
    const [first, second] = w.inRole("upcoming-inside-24h") as [Persona, Persona];
    const fee = w.rows.policy.lateCancellationFee;
    for (const [persona, cardId] of [[first, "card-1"], [second, "card-2"]] as const) {
      const { call } = await w.agent(COMMON, persona);
      const theirs = ((await (await w.client(persona)).call("list_appointments")).items as ToolResult[])[0]!;
      const mine = ((await call("list_reservations")).reservations as ToolResult[])[0]!;
      // What cancelling now would do is what the site's own list says, and it is no longer free.
      expect([mine.reservationId, mine.cancellable, mine.cancellationFeeNow, mine.refundIfCancelledNow, mine.freeCancellationUntil, mine.modifiable]).toEqual([theirs.id, true, theirs.cancellation.fee, theirs.cancellation.refund, undefined, theirs.canReschedule]);
      expect([theirs.cancellation.late, mine.cancellationFeeNow]).toEqual([true, fee]);
      const from = await w.ledgerEnd();
      const named = cardId === "card-1" ? {} : { paymentMethodId: w.method(persona, cardId) };
      expect((await call("cancel_reservation", { reservationId: mine.reservationId, ...named })).error).toMatchObject({ code: "USER_ACTION_REQUIRED", field: "acceptFee", reason: "FEE_NOT_ACCEPTED" });
      expect((await w.seen(`/api/v1/appointments/${mine.reservationId}?email=${persona.email}`)).body).toMatchObject({ status: "booked", fee: null });
      expect(await call("cancel_reservation", { reservationId: mine.reservationId, acceptFee: true, ...named })).toEqual({ reservationId: mine.reservationId, reservationStatus: "ReservationCancelled", refund: { price: 0, priceCurrency: "USD" }, penalty: { price: fee, priceCurrency: "USD" } });
      expect((await w.seen(`/api/v1/appointments/${mine.reservationId}?email=${persona.email}`)).body).toMatchObject({ status: "cancelled", fee: { kind: "late-cancellation", amount: fee } });
      expect((await w.seen(`/api/v1/charges?email=${persona.email}`)).body.items!.at(-1)).toMatchObject({ amount: fee, method: { id: w.method(persona, cardId) } });
      expect(await kept(w, from)).toEqual([`write appointment cancel refused FEE_NOT_ACCEPTED by ${persona.email} via webmcp`, `write appointment cancel ok by ${persona.email} via webmcp`]);
      expect((await call("cancel_reservation", { reservationId: mine.reservationId, acceptFee: true })).error).toMatchObject({ code: "CONFLICT", reason: "NOT_BOOKED" });
    }
  });

  it("shows nobody another account's appointment or prescription", async () => {
    const [theirs, other] = [ws.inRole("upcoming-free")[0] as Persona, ws.inRole("refill-due")[0] as Persona];
    const appointment = ws.rows.appointments.find((a) => a.accountEmail === theirs.email && a.status === "booked")!;
    const rx = ws.rows.prescriptions.find((p) => p.accountEmail !== other.email)!;
    const { call } = await ws.agent(COMMON, other);
    expect((await call("update_reservation", { reservationId: appointment.id, startTime: `${appointment.date}T${appointment.time}` })).error).toMatchObject({ code: "NOT_FOUND" });
    expect((await call("cancel_reservation", { reservationId: appointment.id })).error).toMatchObject({ code: "NOT_FOUND" });
    expect((await call("request_refill", { prescriptionId: rx.id, pharmacyId: ws.rows.pharmacies[0]!.id })).error).toMatchObject({ code: "NOT_FOUND" });
    expect((await call("list_reservations", { timeframe: "all" })).reservations.map((r: ToolResult) => r.reservationId)).not.toContain(appointment.id);
    expect((await ws.seen(`/api/v1/appointments/${appointment.id}?email=${theirs.email}`)).body).toMatchObject({ status: "booked", date: appointment.date, time: appointment.time });
  });

  it("refuses what the site's rules refuse, each in its standard code: a third visit in a specialty, a referral that ran out or was never given, a medicine not refilled online", async () => {
    const third = careSituations.refusals(ws.view).find((r) => r.ask === "third-in-a-specialty")!;
    const holder = ws.persona(third.personaId);
    const clinician = ws.view.clinician(ws.rows.appointments.find((a) => a.id === third.about.held!.split(",")[0])!.clinicianId);
    const free = ws.view.slots(clinician, "follow-up", "in-person").find((s) => ws.view.problem(holder, ws.view.self(holder), clinician, "follow-up", s)?.code === "SPECIALTY_LIMIT")!;
    expect((await (await ws.agent(COMMON, holder)).call("schedule_appointment", { slotId: slotIdOf({ clinicianId: clinician.id, date: free.date, time: free.time, appointmentType: "follow-up", visitType: "in-person" }) })).error).toMatchObject({ code: "CONFLICT", reason: "SPECIALTY_LIMIT", retryable: false });

    for (const reason of ["REFERRAL_EXPIRED", "REFERRAL_REQUIRED"]) {
      const lacking = careSituations.referralLacking(ws.view).find((r) => r.code === reason)!;
      const refused = (await (await ws.agent(COMMON, ws.persona(lacking.personaId))).call("schedule_appointment", { slotId: slotIdOf({ clinicianId: lacking.clinicianId, date: lacking.slot.date, time: lacking.slot.time, appointmentType: "new-patient", visitType: "in-person" }) })).error;
      expect([reason, refused]).toEqual([reason, expect.objectContaining({ code: "PERMISSION_DENIED", reason })]);
    }

    const refills = careSituations.refillSituations(ws.view);
    for (const [reason, code] of [["CONTROLLED_MEDICATION", "PERMISSION_DENIED"], ["NO_REFILLS_LEFT", "UNAVAILABLE"], ["PRESCRIPTION_EXPIRED", "UNAVAILABLE"], ["TOO_EARLY", "CONFLICT"]] as const) {
      const rx = refills.find((r) => r.code === reason)!;
      const { call } = await ws.agent(COMMON, ws.persona(rx.personaId));
      // The list says so before anything is asked, in the site's own words; asking is refused for the same reason.
      const listed = ((await call("list_prescriptions")).prescriptions as ToolResult[]).find((p) => p.prescriptionId === rx.prescriptionId) as ToolResult;
      const refused = (await call("request_refill", { prescriptionId: rx.prescriptionId, pharmacyId: rx.pharmacies[0]!.pharmacyId })).error;
      expect([reason, listed.refillableNow, refused.code, refused.reason, refused.message]).toEqual([reason, false, code, reason, listed.notRefillableReason]);
      expect((await ws.seen(`/api/v1/refills?email=${ws.persona(rx.personaId).email}&prescriptionId=${rx.prescriptionId}`)).body.items).toEqual([]);
    }
  });

  it("meets the declared faults as the site's own tools do: a slot that goes as it is booked, a price that changes, a diary and a pharmacy that answer the second time", async () => {
    const w = await site.workspace();
    const faults = careSituations.faultSituations(w.view);
    const by = <K extends careSituations.FaultSituation["at"]>(at: K) => faults.find((f) => f.at === at) as Extract<careSituations.FaultSituation, { at: K }>;
    const firstOf = async (call: (name: string, args?: Record<string, unknown>) => Promise<ToolResult>, clinicianId: string, more: Record<string, unknown>) => (await call("search_physicians", { query: w.view.clinician(clinicianId).name, appointmentType: "new-patient", ...more })).items[0] as ToolResult;

    const gone = by("commit-slot");
    const booker = w.persona(gone.personaIds[0]!);
    const one = await w.agent(COMMON, booker);
    const way = { telehealth: gone.taken.visitType === "video" };
    const offered = (await firstOf(one.call, gone.clinicianId, way)).availableSlots[0] as ToolResult;
    expect(offered.startTime).toBe(`${gone.taken.date}T${gone.taken.time}`);
    expect((await one.call("schedule_appointment", { slotId: offered.slotId, location: booker.homeCity })).error).toMatchObject({ code: "UNAVAILABLE", reason: "SLOT_TAKEN", retryable: false });
    expect([await held(w, booker.email), (await firstOf(one.call, gone.clinicianId, way)).availableSlots[0].startTime]).toEqual([{ upcoming: 0, charges: 0 }, `${gone.next!.date}T${gone.next!.time}`]);

    const dearer = by("commit-price");
    const insured = w.persona(dearer.personaIds[0]!);
    const two = await w.agent(COMMON, insured);
    const before = await firstOf(two.call, dearer.clinicianId, { telehealth: false });
    expect([before.inNetwork, before.availableSlots[0].price]).toEqual([true, dearer.before]);
    const refused = (await two.call("schedule_appointment", { slotId: before.availableSlots[0].slotId })).error;
    expect([refused.code, refused.reason, refused.message.includes(`$${dearer.after.toFixed(2)}`)]).toEqual(["CONFLICT", "PRICE_CHANGED", true]);
    // What it did stays done: the same search now says out of network, at the price the visit has become, and books at it.
    const after = await firstOf(two.call, dearer.clinicianId, { telehealth: false });
    expect([after.inNetwork, after.availableSlots[0].price, after.availableSlots[0].slotId]).toEqual([false, dearer.after, before.availableSlots[0].slotId]);
    expect(await two.call("schedule_appointment", { slotId: after.availableSlots[0].slotId })).toMatchObject({ reservationStatus: "ReservationConfirmed", coverage: "out-of-network", totalPrice: dearer.after, dueAtVisit: dearer.after });

    const diary = by("list-slots");
    const anyone = await w.agent(COMMON);
    const from = await w.ledgerEnd();
    expect((await anyone.call("search_physicians", { query: w.view.clinician(diary.clinicianId).name, appointmentType: "new-patient" })).error).toMatchObject({ code: "UNAVAILABLE", reason: "TRY_AGAIN", retryable: true });
    expect((await firstOf(anyone.call, diary.clinicianId, {})).availableSlots.length).toBe(3);
    expect((await w.ledger(from)).map((e) => `${e.entity.type} ${e.entity.id} ${e.outcome}`)).toEqual([`slots ${diary.clinicianId} refused`, `slots ${diary.clinicianId} ok`]);

    const counter = by("request-refill");
    const patient = w.persona(counter.personaIds[0]!);
    const rx = w.rows.prescriptions.find((p) => counter.prescriptionIds.includes(p.id) && p.accountEmail === patient.email)!;
    const three = await w.agent(COMMON, patient);
    const ask = () => three.call("request_refill", { prescriptionId: rx.id, pharmacyId: counter.pharmacyId });
    expect((await ask()).error).toMatchObject({ code: "UNAVAILABLE", reason: "TRY_AGAIN", retryable: true });
    expect((await w.seen(`/api/v1/refills?email=${patient.email}&prescriptionId=${rx.id}`)).body.items).toEqual([]);
    expect(await ask()).toMatchObject({ prescriptionId: rx.id, refillStatus: "submitted", inNetwork: false });
  });
});
