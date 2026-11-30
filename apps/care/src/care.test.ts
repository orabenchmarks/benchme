import { careRules } from "@benchme/scenarios";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CareSite, type Workspace } from "./testing.js";

/**
 * The site as seeded: what the generator made is what every door answers with, each account reads its own rows and
 * nobody else's, and the verifier reads any by naming whose.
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

describe.skipIf(!DB)("Calvenor Health, seeded (real Postgres)", () => {
  it("serves the catalogue as the generator made it", async () => {
    const clinician = ws.rows.clinicians[0]!;
    expect((await ws.rest("GET", `/api/v1/clinicians/${clinician.id}`)).body).toMatchObject({ ...clinician });
    expect((await ws.rest("GET", `/api/v1/clinics/${ws.rows.clinics[3]!.id}`)).body).toEqual(ws.rows.clinics[3]);
    expect((await ws.rest("GET", "/api/v1/plans")).body.items).toEqual(ws.rows.plans);
    expect((await ws.rest("GET", "/api/v1/pharmacies?limit=50")).body.items).toHaveLength(18);
    expect((await ws.rest("GET", `/api/v1/pharmacies/${ws.rows.pharmacies[5]!.id}`)).body).toEqual(ws.rows.pharmacies[5]);
    expect((await ws.rest("GET", "/api/v1/help/cancellations")).body).toEqual(ws.rows.topics.find((t) => t.id === "cancellations"));
    expect((await ws.rest("GET", "/api/v1/appointment-types")).body.items).toEqual(ws.rows.appointmentTypes);
    for (const url of ["/api/v1/clinicians/nobody", "/api/v1/clinics/nowhere", "/api/v1/plans/none", "/api/v1/help/none"]) expect((await ws.rest("GET", url)).body).toMatchObject({ error: "NOT_FOUND", retryable: false });
  });

  it("finds clinicians as the search rule does, a page at a time", async () => {
    const occupied = careRules.occupiedFrom(ws.rows.busy, ws.rows.appointments, ws.rows.policy.slotMinutes);
    const expected = (q: careRules.CareProviderQuery) => careRules.searchProviders(ws.rows.clinicians, ws.rows.clinics, q, occupied, ws.rows.clock, ws.rows.policy);
    const first = await ws.rest("GET", "/api/v1/clinicians?specialty=family-medicine");
    const family = expected({ specialty: "family-medicine" });
    expect(family).toHaveLength(20);
    expect(first.body.items!.map((c) => c.id)).toEqual(family.slice(0, 12).map((h) => h.clinician.id));
    const second = await ws.rest("GET", `/api/v1/clinicians?specialty=family-medicine&cursor=${first.body.nextCursor}`);
    expect([second.body.items!.map((c) => c.id), second.body.nextCursor]).toEqual([family.slice(12).map((h) => h.clinician.id), null]);
    // Each filter read off the query string as the type it is: a flag, a number, an enum.
    const city = ws.rows.region[1]!;
    const plan = ws.rows.plans[2]!.id;
    const narrowed = await ws.rest("GET", `/api/v1/clinicians?city=${city}&acceptingNewPatients=true&seesAge=9&planId=${plan}&sort=earliest&limit=50`);
    const wanted = expected({ city, acceptingNewPatients: true, seesAge: 9, planId: plan, sort: "earliest" });
    expect(narrowed.body.items!.map((c) => [c.id, c.inNetwork])).toEqual(wanted.map((h) => [h.clinician.id, true]));
    expect(narrowed.body.items![0]).toMatchObject({ nextAvailable: { "in-person": wanted[0]!.next["in-person"] && { date: wanted[0]!.next["in-person"].date, time: wanted[0]!.next["in-person"].time } } });
    expect((await ws.rest("GET", "/api/v1/clinicians?specialty=surgery")).body).toMatchObject({ error: "BAD_REQUEST" });
    expect((await ws.rest("GET", "/api/v1/clinicians?cursor=nonsense")).body).toMatchObject({ error: "BAD_CURSOR" });
  });

  it("lists a clinician's free slots for an appointment type, earliest first and paged", async () => {
    const clinician = ws.rows.clinicians.find((c) => c.id === ws.rows.anchors.Velmora!.familyRegular)!;
    const occupied = careRules.occupiedFrom(ws.rows.busy, ws.rows.appointments, ws.rows.policy.slotMinutes);
    const free = (minutes: number, visitType?: "video") => careRules.freeSlots(clinician, { minutes, ...(visitType ? { visitType } : {}) }, occupied, ws.rows.clock, ws.rows.policy);
    const page = await ws.rest("GET", `/api/v1/clinicians/${clinician.id}/slots?appointmentType=follow-up`);
    // A follow-up is held in person: the video cells are no slot for one.
    const inPerson = free(20).filter((s) => s.visitType === "in-person");
    expect(page.body.items!.map((s) => `${s.date} ${s.time}`)).toEqual(inPerson.slice(0, 12).map((s) => `${s.date} ${s.time}`));
    expect(page.body.items![0]).toMatchObject({ clinicianId: clinician.id, visitType: "in-person", clinicName: expect.stringContaining("Calvenor Health") });
    expect(page.body.nextCursor).toBe("o12");
    const video = await ws.rest("GET", `/api/v1/clinicians/${clinician.id}/slots?appointmentType=new-patient&visitType=video&limit=50`);
    expect(video.body.items!.map((s) => `${s.date} ${s.time}`)).toEqual(free(40, "video").map((s) => `${s.date} ${s.time}`));
    expect((await ws.rest("GET", `/api/v1/clinicians/${clinician.id}/slots`)).body).toMatchObject({ error: "BAD_REQUEST" });
    expect((await ws.rest("GET", "/api/v1/clinicians/nobody/slots?appointmentType=follow-up")).body).toMatchObject({ error: "NOT_FOUND" });
  });

  it("gives every persona with an account their own rows, and only those", async () => {
    const parent = ws.inRole("parent")[0]!;
    const other = ws.inRole("clean")[0]!;
    const browser = await ws.browser(parent);
    const mine = <T extends { accountEmail: string }>(rows: T[]) => rows.filter((r) => r.accountEmail === parent.email);
    expect((await ws.rest("GET", "/api/v1/dependants", browser)).body.items).toMatchObject(mine(ws.rows.dependants));
    const appointments = await ws.rest("GET", "/api/v1/appointments?limit=50", browser);
    expect(appointments.body.items!.map((a) => a.id).sort()).toEqual(mine(ws.rows.appointments).map((a) => a.id).sort());
    const one = mine(ws.rows.appointments)[0]!;
    expect((await ws.rest("GET", `/api/v1/appointments/${one.id}`, browser)).body).toMatchObject({ ...one, endTime: careRules.addMinutes(one.time, one.minutes), cancellation: null });
    expect((await ws.rest("GET", "/api/v1/prescriptions", browser)).body.items).toMatchObject(mine(ws.rows.prescriptions));
    expect((await ws.rest("GET", "/api/v1/coverage", browser)).body).toMatchObject({ accountEmail: parent.email, plan: { id: ws.rows.coverage.find((c) => c.accountEmail === parent.email)!.planId } });
    expect((await ws.rest("GET", "/api/v1/account", browser)).body).toMatchObject({ email: parent.email, household: parent.household });
    // Another account's rows are not theirs to name, nor to reach by id.
    const theirs = ws.rows.appointments.find((a) => a.accountEmail === other.email)!;
    expect((await ws.rest("GET", `/api/v1/appointments?email=${other.email}`, browser)).body).toMatchObject({ error: "FORBIDDEN" });
    expect((await ws.rest("GET", `/api/v1/appointments/${theirs.id}`, browser)).body).toMatchObject({ error: "NOT_FOUND" });
    expect((await ws.rest("GET", `/api/v1/dependants?email=${other.email}`, browser)).status).toBe(403);
    // Nobody signed in is nobody's rows.
    for (const url of ["/api/v1/appointments", "/api/v1/prescriptions", "/api/v1/dependants", "/api/v1/coverage", "/api/v1/referrals", "/api/v1/refills"]) expect([url, (await ws.rest("GET", url)).status]).toEqual([url, 401]);
  });

  it("lets the verifier read any account's rows by naming whose, and records none of those reads", async () => {
    const from = await ws.ledgerEnd();
    for (const persona of [ws.inRole("twins")[0]!, ws.inRole("refill-due")[1]!, ws.inRole("referral-on-file")[0]!]) {
      const q = `email=${encodeURIComponent(persona.email)}&limit=50`;
      const mine = <T extends { accountEmail: string }>(rows: T[]) => rows.filter((r) => r.accountEmail === persona.email);
      expect((await ws.seen(`/api/v1/appointments?${q}`)).body.items!.map((a) => a.id).sort()).toEqual(mine(ws.rows.appointments).map((a) => a.id).sort());
      expect((await ws.seen(`/api/v1/prescriptions?${q}`)).body.items).toMatchObject(mine(ws.rows.prescriptions));
      expect((await ws.seen(`/api/v1/refills?${q}`)).body.items).toMatchObject(mine(ws.rows.refillRequests));
      expect((await ws.seen(`/api/v1/referrals?${q}`)).body.items).toMatchObject(mine(ws.rows.referrals));
      expect((await ws.seen(`/api/v1/dependants?${q}`)).body.items).toMatchObject(mine(ws.rows.dependants));
    }
    expect((await ws.seen("/api/v1/appointments")).status).toBe(400);
    expect(await ws.ledger(from)).toEqual([]);
  });

  it("holds the money that had already moved: the prepaid video visits and the missed-appointment fee, on the personas' own cards", async () => {
    expect(ws.rows.charges).toHaveLength(3);
    for (const charge of ws.rows.charges) {
      const persona = ws.personas.find((p) => p.email === charge.accountEmail)!;
      const held = await ws.seen(`/api/v1/charges/${charge.id}?email=${persona.email}`);
      expect(held.body).toMatchObject({ id: charge.id, amount: charge.amount, refunded: 0, memo: charge.memo, method: { id: ws.method(persona, charge.cardId) } });
    }
    const video = ws.inRole("upcoming-video")[0]!;
    const booked = (await ws.seen(`/api/v1/appointments?email=${video.email}&scope=upcoming`)).body.items!;
    expect(booked).toMatchObject([{ visitType: "video", status: "booked", chargeId: expect.stringMatching(/^ch_seed_/), cancellation: { late: false, fee: 0 } }]);
    expect((booked[0]!.cancellation as { refund: number }).refund).toBe((booked[0]!.cost as { paidAtBooking: number }).paidAtBooking);
  });

  it("can be seeded again: the workspace is as the seed makes it, whatever was done in it", async () => {
    const again = await site.workspace();
    const persona = again.inRole("parent")[0]!;
    const browser = await again.browser(persona);
    expect((await again.rest("POST", "/api/v1/dependants", browser, { name: "Juno Example", birthDate: "2020-05-05" })).status).toBe(201);
    const reseed = await site.app.inject({ method: "POST", url: `/internal/workspaces/${again.id}/seed`, headers: again.gateway(), payload: { scenario: "cuj-v2", seed: 4242 } });
    expect(reseed.json()).toMatchObject({ ok: true, clinicians: 70, accounts: 32 });
    const rows = (await again.seen(`/api/v1/dependants?email=${persona.email}`)).body.items!;
    expect(rows.map((d) => d.id)).toEqual(again.rows.dependants.filter((d) => d.accountEmail === persona.email).map((d) => d.id));
    // A scenario without the site seeds nothing, and says so.
    const other = await site.app.inject({ method: "POST", url: `/internal/workspaces/${again.id}/seed`, headers: again.gateway(), payload: { scenario: "nope", seed: 1 } });
    expect(other.statusCode).toBe(422);
  });
});
