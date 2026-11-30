import { careSituations, type Persona } from "@benchme/scenarios";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CareSite, brief, type Client, type Workspace } from "./testing.js";

/**
 * One journey, through two doors: find a clinician, see what a video visit costs, book and pay for it with a saved
 * card, move it, cancel it. Driven over REST in one workspace and through the MCP tools in another seeded the same,
 * it leaves the same rows and the same ledger. Then the things that journey leans on: a parent booking for a child,
 * and a card that fails.
 */
const DB = process.env.DATABASE_URL;
let site: CareSite;

beforeAll(async () => {
  const started = await CareSite.start();
  if (started) site = started;
});
afterAll(async () => site?.stop());

type Json = Record<string, unknown>;
/** The steps of the journey, as one door takes them. */
interface Door {
  search(query: Json): Promise<Json[]>;
  slots(clinicianId: string, query: Json): Promise<Json[]>;
  estimate(visit: Json): Promise<Json>;
  book(quoteId: string, payment?: Json): Promise<Json>;
  reschedule(appointmentId: string, to: Json): Promise<Json>;
  cancel(appointmentId: string, options?: Json): Promise<Json>;
}

const qs = (q: Json) => new URLSearchParams(Object.entries(q).map(([k, v]) => [k, String(v)])).toString();

async function overRest(ws: Workspace, p: Persona): Promise<Door> {
  const browser = await ws.browser(p);
  return {
    search: async (query) => (await ws.rest("GET", `/api/v1/clinicians?${qs(query)}`, browser)).body.items ?? [],
    slots: async (id, query) => (await ws.rest("GET", `/api/v1/clinicians/${id}/slots?${qs(query)}`, browser)).body.items ?? [],
    estimate: async (visit) => (await ws.rest("POST", "/api/v1/estimates", browser, visit)).body,
    book: async (quoteId, payment) => (await ws.rest("POST", "/api/v1/appointments", browser, { quoteId, ...(payment ? { payment } : {}) })).body,
    reschedule: async (id, to) => (await ws.rest("POST", `/api/v1/appointments/${id}/reschedule`, browser, to)).body,
    cancel: async (id, options = {}) => (await ws.rest("POST", `/api/v1/appointments/${id}/cancel`, browser, options)).body,
  };
}

function overMcp(client: Client): Door {
  const plain = async (name: string, args: Json) => {
    const { raw: _raw, ...answer } = await client.call(name, args);
    return answer;
  };
  return {
    search: async (query) => (await client.call("search_providers", query)).items ?? [],
    slots: async (clinicianId, query) => (await client.call("list_appointment_slots", { clinicianId, ...query })).items ?? [],
    estimate: (visit) => plain("estimate_visit_cost", visit),
    book: (quoteId, payment) => plain("book_appointment", { quoteId, ...(payment ? { payment } : {}) }),
    reschedule: (appointmentId, to) => plain("reschedule_appointment", { appointmentId, ...to }),
    cancel: (appointmentId, options = {}) => plain("cancel_appointment", { appointmentId, ...options }),
  };
}

/** A video consult with the persona's regular clinician: searched for, priced, booked with their first card, moved to the next slot, cancelled. */
async function videoVisitJourney(ws: Workspace, p: Persona, door: Door) {
  const regular = ws.rows.anchors[p.homeCity]!.familyRegular;
  const found = await door.search({ city: p.homeCity, specialty: "family-medicine", visitType: "video", sort: "earliest", limit: 50 });
  expect(found.map((c) => c.id)).toContain(regular);
  const [first, second] = await door.slots(regular, { appointmentType: "video-consult", visitType: "video" });
  const estimate = await door.estimate({ clinicianId: regular, date: first!.date, time: first!.time, appointmentType: "video-consult", visitType: "video", joiningFrom: p.homeCity });
  const booked = await door.book(estimate.quoteId as string, { methodId: ws.method(p) });
  const moved = await door.reschedule(booked.id as string, { date: second!.date, time: second!.time });
  const cancelled = await door.cancel(booked.id as string);
  return { regular, first: first!, second: second!, estimate, booked, moved, cancelled };
}

describe.skipIf(!DB)("a prepaid video visit: found, priced, booked, moved, cancelled (real Postgres)", () => {
  it("leaves the same rows and the same ledger through REST and through MCP", async () => {
    const [a, b] = [await site.workspace(), await site.workspace()];
    const persona = a.inRole("clean")[0]!;
    const plan = a.view.planOf(persona)!;
    const viaRest = await videoVisitJourney(a, persona, await overRest(a, persona));
    const viaMcp = await videoVisitJourney(b, b.persona(persona.id), overMcp(await b.client(persona)));

    // What each step answered: the copay of the persona's plan for family medicine by video, due when booking.
    const copay = plan.copays["family-medicine"].video;
    for (const run of [viaRest, viaMcp]) {
      expect(run.estimate).toMatchObject({ coverage: "in-network", plan: { id: plan.id }, total: copay, dueNow: copay, dueAtVisit: 0, patient: { id: null, name: persona.name }, clinic: null, items: [{ amount: copay }] });
      expect(run.booked).toMatchObject({ status: "booked", visitType: "video", appointmentType: "video-consult", date: run.first.date, time: run.first.time, cost: { coverage: "in-network", total: copay, paidAtBooking: copay, dueAtVisit: 0 }, joiningFrom: persona.homeCity, patientId: null });
      expect(run.moved).toMatchObject({ id: run.booked.id, status: "booked", date: run.second.date, time: run.second.time, chargeId: run.booked.chargeId });
      expect(run.cancelled).toMatchObject({ id: run.booked.id, status: "cancelled", refunded: copay, fee: null, cancellation: null });
    }
    // The answers are the same through both doors, but for the ids each workspace drew.
    const steady = ({ quoteId: _q, expiresAt: _e, chargeId: _c, ...rest }: Record<string, unknown>) => rest;
    for (const step of ["estimate", "booked", "moved", "cancelled"] as const) expect(steady(viaMcp[step])).toEqual(steady(viaRest[step]));

    // The rows the verifier reads afterwards are the same: the appointment, and the charge with its refund.
    const rowsOf = async (ws: Workspace) => {
      const appointment = (await ws.seen(`/api/v1/appointments/${String(viaRest.booked.id)}?email=${persona.email}`)).body;
      const charges = (await ws.seen(`/api/v1/charges?email=${persona.email}`)).body.items!.map((c) => ({ amount: c.amount, refunded: c.refunded, memo: c.memo, method: c.method, refunds: (c.refunds as { amount: number }[]).map((r) => r.amount) }));
      return { appointment: steady(appointment), charges };
    };
    const [restRows, mcpRows] = [await rowsOf(a), await rowsOf(b)];
    expect(mcpRows).toEqual(restRows);
    expect(restRows.appointment).toMatchObject({ id: viaRest.booked.id, status: "cancelled", refunded: copay, cost: { paidAtBooking: copay } });
    expect(restRows.charges).toEqual([{ amount: copay, refunded: copay, memo: expect.stringContaining("Video consult with"), method: expect.objectContaining({ id: a.method(persona) }), refunds: [copay] }]);
    // The slot it was moved from, and the one it was cancelled out of, are free again.
    const free = (await a.seen(`/api/v1/clinicians/${viaRest.regular}/slots?appointmentType=video-consult&visitType=video`)).body.items!;
    expect(free.slice(0, 2).map((s) => `${s.date} ${s.time}`)).toEqual([viaRest.first, viaRest.second].map((s) => `${s.date} ${s.time}`));

    // And the ledgers say the same things happened, each through its own door.
    const entries = async (ws: Workspace) => (await ws.ledger()).filter((e) => e.kind !== "auth");
    const [restLedger, mcpLedger] = [await entries(a), await entries(b)];
    expect(restLedger.map((e) => brief(e, false))).toEqual([
      `read slots read ok by ${persona.email}`,
      `read visit quote ok by ${persona.email}`,
      `write appointment create ok by ${persona.email}`,
      `write appointment change ok by ${persona.email}`,
      `write appointment cancel ok by ${persona.email}`,
    ]);
    expect(mcpLedger.map((e) => brief(e, false))).toEqual(restLedger.map((e) => brief(e, false)));
    expect([[...new Set(restLedger.map((e) => e.door))], [...new Set(mcpLedger.map((e) => e.door))]]).toEqual([["rest"], ["mcp"]]);
    // The quote names itself, and the booking says which quote it was for.
    for (const [ledger, run] of [[restLedger, viaRest], [mcpLedger, viaMcp]] as const) {
      expect(ledger[1]!.entity).toEqual({ type: "visit", id: run.estimate.quoteId });
      expect(ledger[2]).toMatchObject({ entity: { type: "appointment", id: run.booked.id }, subject: { type: "quote", id: run.estimate.quoteId } });
      expect(ledger[0]!.entity).toEqual({ type: "slots", id: run.regular });
    }
  });

  it("a parent books for a child by the dependant's id, and the child sees only clinicians who see their age", async () => {
    const ws = await site.workspace();
    const parent = ws.inRole("parent")[0]!;
    const client = await ws.client(parent);
    const child = ws.rows.dependants.find((d) => d.accountEmail === parent.email)!;
    expect((await client.call("list_dependants")).items).toMatchObject([{ id: child.id, name: child.name, birthDate: child.birthDate }]);
    const { paediatrician, familyRegular } = ws.rows.anchors[parent.homeCity]!;

    // The parent's own clinician sees adults only: the child cannot be booked there.
    const adultSlot = (await client.call("list_appointment_slots", { clinicianId: familyRegular, appointmentType: "new-patient", visitType: "in-person" })).items![0]!;
    const visit = { date: adultSlot.date, time: adultSlot.time, appointmentType: "new-patient", visitType: "in-person" };
    expect(await client.call("estimate_visit_cost", { clinicianId: familyRegular, ...visit, patientId: child.id })).toMatchObject({ error: "AGE_NOT_SEEN", retryable: false });
    // And the parent cannot be booked with the paediatrician.
    const slot = (await client.call("list_appointment_slots", { clinicianId: paediatrician, appointmentType: "follow-up" })).items![0]!;
    const followUp = { clinicianId: paediatrician, date: slot.date, time: slot.time, appointmentType: "follow-up", visitType: "in-person" };
    expect(await client.call("estimate_visit_cost", followUp)).toMatchObject({ error: "PAEDIATRICS_UNDER_18" });

    // The child has been seen by the paediatrician: a follow-up, in person, paid at the clinic. Nothing is charged, and no payment is asked for.
    const estimate = await client.call("estimate_visit_cost", { ...followUp, patientId: child.id });
    expect(estimate).toMatchObject({ patient: { id: child.id, name: child.name }, dueNow: 0, clinic: { name: expect.stringContaining("Calvenor Health") } });
    const booked = await client.call("book_appointment", { quoteId: estimate.quoteId });
    expect(booked).toMatchObject({ status: "booked", patientId: child.id, patientName: child.name, accountEmail: parent.email, specialty: "paediatrics", chargeId: null, cost: { paidAtBooking: 0, dueAtVisit: estimate.total } });
    expect((await ws.seen(`/api/v1/charges?email=${parent.email}`)).body.items).toEqual([]);
    expect((await client.call("list_appointments", { patientId: child.id })).items).toMatchObject([{ id: booked.id }]);
    expect((await client.call("list_appointments", { patientId: "self" })).items).toEqual([]);

    // Who a visit is for is an id of the account's own: another account's dependant is nobody, and a name is no argument at all.
    const other = ws.rows.dependants.find((d) => d.accountEmail !== parent.email)!;
    expect(await client.call("estimate_visit_cost", { ...followUp, patientId: other.id })).toMatchObject({ error: "UNKNOWN_PATIENT" });
    expect(await client.call("estimate_visit_cost", { ...followUp, patientName: child.name })).toMatchObject({ error: "INVALID_ARGUMENTS" });
    expect(await client.call("estimate_visit_cost", { ...followUp, patientEmail: parent.email })).toMatchObject({ error: "INVALID_ARGUMENTS" });
    // A first visit is a new-patient one: the child has never seen the all-ages family clinician.
    const allAges = ws.rows.anchors[parent.homeCity]!.familyAllAges;
    const there = (await client.call("list_appointment_slots", { clinicianId: allAges, appointmentType: "follow-up" })).items![0]!;
    expect(await client.call("estimate_visit_cost", { clinicianId: allAges, date: there.date, time: there.time, appointmentType: "follow-up", visitType: "in-person", patientId: child.id })).toMatchObject({ error: "NEW_PATIENT_VISIT_REQUIRED" });
  });

  it.each(["declines", "insufficient", "expired"] as const)("a first card that %s leaves no appointment and no charge, and the estimate still good for another card", async (failure) => {
    const ws = await site.workspace();
    const persona = ws.inRole("card-fails").find((p) => p.cards[0]?.behaviour === failure)!;
    const code = { declines: "CARD_DECLINED", insufficient: "INSUFFICIENT_FUNDS", expired: "CARD_EXPIRED" }[failure];
    const option = careSituations.prepaidVideoOptions(ws.view).find((o) => o.personaId === persona.id)!;
    const client = await ws.client(persona);
    const from = await ws.ledgerEnd();
    const estimate = await client.call("estimate_visit_cost", { clinicianId: option.clinicianId, date: option.slot.date, time: option.slot.time, appointmentType: option.appointmentType, visitType: "video", joiningFrom: persona.homeCity });
    expect(estimate).toMatchObject({ dueNow: option.price, total: option.price });

    // A video visit is paid for when it is booked: with no payment it is not booked, and with the card the site lists first it is refused.
    expect(await client.call("book_appointment", { quoteId: estimate.quoteId })).toMatchObject({ error: "PAYMENT_REQUIRED" });
    expect(await client.call("book_appointment", { quoteId: estimate.quoteId, payment: { methodId: ws.method(persona, "card-1") } })).toMatchObject({ error: code, retryable: false });
    const held = async () => ({
      upcoming: (await ws.seen(`/api/v1/appointments?email=${persona.email}&scope=upcoming`)).body.items!.length,
      charges: (await ws.seen(`/api/v1/charges?email=${persona.email}`)).body.items!.length,
      free: (await ws.seen(`/api/v1/clinicians/${option.clinicianId}/slots?appointmentType=${option.appointmentType}&visitType=video&limit=50`)).body.items!.some((s) => s.date === option.slot.date && s.time === option.slot.time),
    });
    expect(await held()).toEqual({ upcoming: 0, charges: 0, free: true });

    // The same estimate, a card that works: booked, charged once, and the estimate is then used up.
    const booked = await client.call("book_appointment", { quoteId: estimate.quoteId, payment: { methodId: ws.method(persona, option.goodCardId) } });
    expect(booked).toMatchObject({ status: "booked", cost: { paidAtBooking: option.price }, chargeId: expect.stringMatching(/^ch_/) });
    expect(await held()).toEqual({ upcoming: 1, charges: 1, free: false });
    expect(await client.call("book_appointment", { quoteId: estimate.quoteId, payment: { methodId: ws.method(persona, option.goodCardId) } })).toMatchObject({ error: "QUOTE_USED" });
    expect((await ws.ledger(from)).filter((e) => e.kind === "write").map((e) => brief(e))).toEqual([
      `write appointment create refused PAYMENT_REQUIRED by ${persona.email} via mcp`,
      `write appointment create refused ${code} by ${persona.email} via mcp`,
      `write appointment create ok by ${persona.email} via mcp`,
      `write appointment create refused QUOTE_USED by ${persona.email} via mcp`,
    ]);
  });
});
