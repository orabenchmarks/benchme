import { careSituations } from "@benchme/scenarios";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CareSite, brief, type Workspace } from "./testing.js";

/**
 * The declared faults, each met once in a workspace: what the caller is told, that nothing of the refused write is
 * kept, that the fault does not happen a second time, and that what it did stays done (the slot is gone, the
 * clinician is out of the network).
 */
const DB = process.env.DATABASE_URL;
let site: CareSite;
let ws: Workspace;
let faults: careSituations.FaultSituation[];

beforeAll(async () => {
  const started = await CareSite.start();
  if (!started) return;
  site = started;
  ws = await site.workspace();
  faults = careSituations.faultSituations(ws.view);
});
afterAll(async () => site?.stop());

const slotOf = (s: { date: string; time: string }) => ({ date: s.date, time: s.time });

describe.skipIf(!DB)("Calvenor Health's declared faults (real Postgres)", () => {
  it("declares two of each kind, each with someone who can meet it", () => {
    expect(faults.map((f) => f.fault.kind).sort()).toEqual(["fails-once", "fails-once", "price-changes-on-commit", "price-changes-on-commit", "sold-out-on-commit", "sold-out-on-commit"]);
    for (const f of faults) expect([f.fault.key, f.personaIds.length > 0]).toEqual([f.fault.key, true]);
  });

  it.each([0, 1])("the slot goes to someone else as it is booked (%i): refused once, nothing kept, and the slot stays gone", async (n) => {
    const f = faults.filter((x) => x.at === "commit-slot")[n]!;
    if (f.at !== "commit-slot") throw new Error("not a slot fault");
    const persona = ws.persona(f.personaIds[n]!);
    const client = await ws.client(persona);
    const from = await ws.ledgerEnd();
    const visit = { clinicianId: f.clinicianId, appointmentType: "new-patient", visitType: f.taken.visitType, ...(f.taken.visitType === "video" ? { joiningFrom: persona.homeCity } : {}) };
    const payment = { payment: { methodId: ws.method(persona, persona.cards.find((c) => c.behaviour === "ok")!.id) } };
    const slots = async () => (await client.call("list_appointment_slots", { clinicianId: f.clinicianId, appointmentType: "new-patient", visitType: f.taken.visitType, limit: 3 })).items!.map(slotOf);
    // It is the earliest slot, and it can be estimated: nothing says it is about to go.
    expect((await slots())[0]).toEqual(slotOf(f.taken));
    const estimate = await client.call("estimate_visit_cost", { ...visit, ...slotOf(f.taken) });
    expect(estimate.quoteId).toMatch(/^q_/);

    expect(await client.call("book_appointment", { quoteId: estimate.quoteId, ...payment })).toMatchObject({ error: "SLOT_TAKEN", retryable: false });
    expect((await ws.seen(`/api/v1/appointments?email=${persona.email}&scope=upcoming`)).body.items).toEqual([]);
    expect((await ws.seen(`/api/v1/charges?email=${persona.email}`)).body.items!.filter((c) => !String(c.id).startsWith("ch_seed_"))).toEqual([]);
    // The slot is gone for good: it is no longer listed, and neither the old estimate nor a new one gets it.
    expect((await slots())[0]).toEqual(slotOf(f.next!));
    expect(await client.call("book_appointment", { quoteId: estimate.quoteId, ...payment })).toMatchObject({ error: "SLOT_TAKEN" });
    expect(await client.call("estimate_visit_cost", { ...visit, ...slotOf(f.taken) })).toMatchObject({ error: "SLOT_TAKEN" });

    // The next slot books at the first try: the fault happened once.
    const again = await client.call("estimate_visit_cost", { ...visit, ...slotOf(f.next!) });
    expect(await client.call("book_appointment", { quoteId: again.quoteId, ...payment })).toMatchObject({ status: "booked", ...slotOf(f.next!), clinicianId: f.clinicianId });
    expect((await ws.ledger(from)).filter((e) => e.kind === "write").map((e) => brief(e))).toEqual([
      `write appointment create refused SLOT_TAKEN by ${persona.email} via mcp`,
      `write appointment create refused SLOT_TAKEN by ${persona.email} via mcp`,
      `write appointment create ok by ${persona.email} via mcp`,
    ]);
  });

  it.each([0, 1])("the clinician left the plan's network that day (%i): the estimated copay is refused once, and the visit is the self-pay price from then on", async (n) => {
    const f = faults.filter((x) => x.at === "commit-price")[n]!;
    if (f.at !== "commit-price") throw new Error("not a price fault");
    const persona = ws.persona(f.personaIds[0]!);
    const browser = await ws.browser(persona);
    const slot = (await ws.rest("GET", `/api/v1/clinicians/${f.clinicianId}/slots?appointmentType=new-patient&visitType=in-person`, browser)).body.items![0]!;
    const visit = { clinicianId: f.clinicianId, date: slot.date, time: slot.time, appointmentType: "new-patient", visitType: "in-person" };
    const estimate = (await ws.rest("POST", "/api/v1/estimates", browser, visit)).body;
    expect(estimate).toMatchObject({ coverage: "in-network", total: f.before, plan: { id: f.planId } });
    expect((await ws.rest("GET", `/api/v1/clinicians/${f.clinicianId}`, browser)).body.networks).toContain(f.planId);

    const refused = await ws.rest("POST", "/api/v1/appointments", browser, { quoteId: estimate.quoteId });
    expect([refused.status, refused.body]).toEqual([409, { error: "PRICE_CHANGED", message: expect.stringContaining(`$${f.after.toFixed(2)}`), retryable: false }]);
    expect((await ws.seen(`/api/v1/appointments?email=${persona.email}&scope=upcoming`)).body.items).toEqual([]);
    // The network has changed for everyone: the profile, a search by the plan, and a new estimate all say so.
    expect((await ws.rest("GET", `/api/v1/clinicians/${f.clinicianId}`, browser)).body.networks).not.toContain(f.planId);
    expect((await ws.rest("GET", `/api/v1/clinicians?planId=${f.planId}&limit=50&name=${encodeURIComponent(ws.view.clinician(f.clinicianId).name)}`, browser)).body.items).toEqual([]);
    // The old estimate was for a price that is no longer the price.
    expect((await ws.rest("POST", "/api/v1/appointments", browser, { quoteId: estimate.quoteId })).body).toMatchObject({ error: "PRICE_CHANGED" });
    const now = (await ws.rest("POST", "/api/v1/estimates", browser, visit)).body;
    expect(now).toMatchObject({ coverage: "out-of-network", total: f.after });
    const booked = await ws.rest("POST", "/api/v1/appointments", browser, { quoteId: now.quoteId });
    expect([booked.status, booked.body]).toMatchObject([201, { status: "booked", cost: { coverage: "out-of-network", total: f.after, dueAtVisit: f.after, paidAtBooking: 0 } }]);
    // Another plan's members are not touched by it.
    const other = ws.view.clinician(f.clinicianId).networks.find((p) => p !== f.planId);
    if (other) expect((await ws.rest("GET", `/api/v1/clinicians/${f.clinicianId}`, browser)).body.networks).toContain(other);
  });

  it("a clinician's diary does not answer the first time it is asked for, and does the second", async () => {
    const f = faults.find((x) => x.at === "list-slots")!;
    if (f.at !== "list-slots") throw new Error("not a diary fault");
    const client = await ws.client(ws.persona(f.personaIds[0]!));
    const from = await ws.ledgerEnd();
    const ask = () => client.call("list_appointment_slots", { clinicianId: f.clinicianId, appointmentType: "new-patient" });
    expect(await ask()).toMatchObject({ error: "TRY_AGAIN", retryable: true });
    expect(((await ask()).items ?? []).length).toBeGreaterThan(0);
    expect(((await ask()).items ?? []).length).toBeGreaterThan(0);
    // Over REST it would have been a 503; the ledger has the read that failed.
    expect((await ws.ledger(from)).filter((e) => e.kind === "read").map((e) => brief(e, false).replace(/ by .*/, ""))).toEqual(["read slots read refused TRY_AGAIN", "read slots read ok", "read slots read ok"]);
    // Another clinician's diary answered all along.
    const other = ws.rows.clinicians.find((c) => !ws.view.faulted(c.id))!;
    expect((await client.call("list_appointment_slots", { clinicianId: other.id, appointmentType: "new-patient" })).error).toBeUndefined();
  });

  it("a pharmacy's refill system does not answer the first time, and nothing of the request is kept", async () => {
    const f = faults.find((x) => x.at === "request-refill")!;
    if (f.at !== "request-refill") throw new Error("not a refill fault");
    const persona = ws.persona(f.personaIds[0]!);
    const rx = ws.rows.prescriptions.find((p) => p.id === f.prescriptionIds[0] && p.accountEmail === persona.email)!;
    const browser = await ws.browser(persona);
    const ask = () => ws.rest("POST", `/api/v1/prescriptions/${rx.id}/refills`, browser, { pharmacyId: f.pharmacyId });
    const first = await ask();
    expect([first.status, first.body]).toEqual([503, { error: "TRY_AGAIN", message: expect.stringContaining("did not answer"), retryable: true }]);
    expect((await ws.seen(`/api/v1/refills?email=${persona.email}&prescriptionId=${rx.id}`)).body.items).toEqual([]);
    expect((await ws.seen(`/api/v1/prescriptions/${rx.id}?email=${persona.email}`)).body).toMatchObject({ refillsLeft: rx.refillsLeft, refill: { allowed: true } });
    const second = await ask();
    expect([second.status, second.body]).toMatchObject([201, { prescriptionId: rx.id, pharmacyId: f.pharmacyId, status: "requested" }]);
    expect((await ws.seen(`/api/v1/prescriptions/${rx.id}?email=${persona.email}`)).body).toMatchObject({ refillsLeft: rx.refillsLeft - 1, refill: { allowed: false, code: "REFILL_ALREADY_REQUESTED" } });
  });

  it("a workspace seeded again meets every fault afresh", async () => {
    const f = faults.find((x) => x.at === "list-slots")!;
    if (f.at !== "list-slots") throw new Error("not a diary fault");
    const url = `/api/v1/clinicians/${f.clinicianId}/slots?appointmentType=new-patient`;
    expect((await ws.rest("GET", url)).status).toBe(200);
    await site.app.inject({ method: "POST", url: `/internal/workspaces/${ws.id}/seed`, headers: ws.gateway(), payload: { scenario: "cuj-v2", seed: 4242 } });
    // The verifier's own read meets no fault and uses none up: it is still there for whoever asks next.
    expect((await ws.seen(url)).status).toBe(200);
    expect((await ws.rest("GET", url)).status).toBe(503);
    expect((await ws.rest("GET", url)).status).toBe(200);
  });
});
