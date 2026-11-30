import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { toolCatalog } from "./mcp/tools.js";
import { PAGE_KINDS, SITE, type PageKind } from "./site.js";
import { CareSite, type Workspace } from "./testing.js";

/**
 * The pages: each says what kind it is and registers through WebMCP exactly the tools of that kind (and the
 * site-wide ones); a page about an account is its holder's alone; a write by nobody goes to sign in and comes back.
 */
const DB = process.env.DATABASE_URL;
const registry = toolCatalog();
let site: CareSite;
let ws: Workspace;

beforeAll(async () => {
  const started = await CareSite.start();
  if (!started) return;
  site = started;
  ws = await site.workspace();
});
afterAll(async () => site?.stop());

const slotsOn = (html: string) => [...html.matchAll(/<button class="cv-time"[^>]* data-date="([^"]+)" data-time="([^"]+)"/g)].map((m) => ({ date: m[1] as string, time: m[2] as string }));
const quoteOn = (html: string) => /name="quote" value="(q_[0-9a-f]+)"/.exec(html)?.[1];

describe.skipIf(!DB)("Calvenor Health's pages (real Postgres)", () => {
  it("each register through WebMCP exactly the tools of their kind, and say which kind they are", async () => {
    const persona = ws.inRole("upcoming-free")[0]!;
    const jar = await ws.jar().signIn(persona);
    const own = ws.rows.appointments.find((a) => a.accountEmail === persona.email && a.status === "booked")!;
    const regular = ws.rows.anchors[persona.homeCity]!.familyRegular;
    const clinic = ws.rows.clinics.find((c) => c.city === persona.homeCity)!;
    // A visit to estimate: the persona's regular clinician by video, the first free time.
    const provider = await jar.get(`/clinicians/${regular}?visit=video-consult~video`);
    const slot = slotsOn(provider.text)[0]!;
    const review = `/book?clinicianId=${regular}&appointmentType=video-consult&visitType=video&slot=${slot.date}T${slot.time}&joiningFrom=${persona.homeCity}`;
    const reviewed = await jar.get(review);
    const quote = quoteOn(reviewed.text);
    expect(quote).toMatch(/^q_/);
    // The price the profile shows before any time is chosen (priceGuide), the estimate the review makes, and the one
    // the payment step shows again (peekEstimate) are the same amount: the rules' own, as REST estimates it.
    const viaRest = (await ws.rest("POST", "/api/v1/estimates", await ws.browser(persona), { clinicianId: regular, date: slot.date, time: slot.time, appointmentType: "video-consult", visitType: "video", joiningFrom: persona.homeCity })).body;
    const total = `$${(viaRest.total as number).toFixed(2)}`;
    const yourCost = (html: string) => /<dt>Your cost<\/dt><dd>([^<]+)<\/dd>/.exec(html)?.[1];
    expect([yourCost(provider.text), yourCost(reviewed.text), yourCost((await jar.get(`/book/pay?quote=${quote}`)).text)]).toEqual([total, total, total]);

    const pages: [PageKind, string][] = [
      ["home", "/"],
      ["results", "/find?specialty=family-medicine"],
      ["provider", `/clinicians/${regular}`],
      ["clinic", `/clinics/${clinic.id}`],
      ["clinic", "/clinics"],
      ["review", review],
      ["payment", `/book/pay?quote=${quote}`],
      ["appointment", `/appointments/${own.id}`],
      ["appointment", `/appointments/${own.id}/cancel`],
      ["appointment", `/appointments/${own.id}/reschedule`],
      ["prescriptions", "/prescriptions"],
      ["account", "/appointments"],
      ["account", "/coverage"],
      ["account", "/family"],
      ["account", "/account"],
      ["account", "/account/payment-methods"],
      ["account", "/login"],
      ["help", "/help"],
      ["help", "/help/referrals"],
      ["help", "/help/privacy"],
      ["help", "/insurance"],
      ["help", "/pharmacies"],
      ["help", "/no-such-page"],
    ];
    const seen = new Set<string>();
    for (const [kind, path] of pages) {
      const bridge = await jar.bridge(path);
      expect([path, bridge.kind, bridge.tools]).toEqual([path, kind, registry.forPage(kind).map((t) => t.name)]);
      seen.add(kind);
    }
    // Every kind of page the site has is among them, and no two kinds register the same tools.
    expect([...seen].sort()).toEqual([...PAGE_KINDS].sort());
    const sets = PAGE_KINDS.map((k) => registry.forPage(k).map((t) => t.name).join(","));
    expect(new Set(sets).size).toBe(PAGE_KINDS.length);
    // The tools that change an appointment are on an appointment's pages, and on no page that is not about one.
    for (const kind of PAGE_KINDS.filter((k) => k !== "appointment")) for (const tool of ["reschedule_appointment", "cancel_appointment"]) expect([kind, registry.forPage(kind).some((t) => t.name === tool)]).toEqual([kind, false]);
  });

  it("carry the site's name, the emergency line and no medical advice; nothing loads from outside the stack", async () => {
    const jar = ws.jar();
    for (const path of ["/", "/find", "/clinics", "/help/what-we-cannot-do", "/login"]) {
      const page = await jar.get(path);
      expect([path, page.status]).toEqual([path, 200]);
      expect(page.text).toContain(SITE);
      expect(page.text).toContain("If this is an emergency, call your local emergency number.");
      expect(page.text).not.toMatch(/fictional|demo site|invented/i);
      // Every src and href is the site's own (a path under its prefix, an anchor, or a data: icon).
      for (const [, url] of page.text.matchAll(/(?:src|href)="([^"]+)"/g)) expect([path, url]).toEqual([path, expect.stringMatching(/^(\/w\/|#|data:)/)]);
    }
  });

  it("send a visitor who asks for an account's page, or for a write, to sign in and back", async () => {
    const jar = ws.jar();
    for (const path of ["/appointments", "/prescriptions", "/coverage", "/family", "/account", "/book?clinicianId=x&appointmentType=follow-up&visitType=in-person&slot=2027-03-09T09:00"]) {
      const res = await jar.get(path);
      expect([path, res.status, res.location]).toEqual([path, 302, `/login?next=${encodeURIComponent(path)}`]);
    }
    const refill = await jar.post("/prescriptions/rx_0001/refill", { pharmacyId: "x" });
    expect([refill.status, refill.location]).toEqual([303, "/login?next=%2Fprescriptions"]);
    expect((await jar.post("/appointments/apt_0001/cancel", {})).location).toBe("/login?next=%2Fappointments%2Fapt_0001%2Fcancel");
  });

  it("show a person only their own and their children's records", async () => {
    const parent = ws.inRole("parent")[0]!;
    const other = ws.inRole("upcoming-free").find((p) => p.email !== parent.email)!;
    const theirs = ws.rows.appointments.find((a) => a.accountEmail === other.email && a.status === "booked")!;
    const jar = await ws.jar().signIn(parent);
    expect((await jar.get(`/appointments/${theirs.id}`)).status).toBe(404);
    expect((await jar.get(`/appointments/${theirs.id}/cancel`)).status).toBe(404);
    const child = ws.rows.dependants.find((d) => d.accountEmail === parent.email)!;
    const family = await jar.get("/family");
    expect(family.text).toContain(child.name);
    for (const d of ws.rows.dependants.filter((x) => x.accountEmail !== parent.email)) expect(family.text).not.toContain(d.name);
    const list = await jar.get("/appointments?show=past");
    for (const a of ws.rows.appointments.filter((x) => x.accountEmail !== parent.email)) expect(list.text).not.toContain(`data-appointment="${a.id}"`);
  });

  it("book a child's visit paid at the clinic: no card asked for, nothing charged, the child the patient", async () => {
    const parent = ws.inRole("parent")[1] ?? ws.inRole("parent")[0]!;
    const child = ws.rows.dependants.find((d) => d.accountEmail === parent.email)!;
    const paediatrician = ws.rows.anchors[parent.homeCity]!.paediatrician;
    const jar = await ws.jar().signIn(parent);
    const profile = await jar.get(`/clinicians/${paediatrician}?visit=follow-up~in-person&for=${child.id}`);
    expect(profile.text).toContain(`<option value="${child.id}" selected>`);
    const slot = slotsOn(profile.text)[0]!;
    expect(profile.text).toContain(`name="patientId" value="${child.id}"`);
    const review = await jar.get(`/book?clinicianId=${paediatrician}&appointmentType=follow-up&visitType=in-person&slot=${slot.date}T${slot.time}&patientId=${child.id}`);
    expect(review.status).toBe(200);
    expect(review.text).toContain("Confirm booking");
    expect(review.text).toContain(`action="/w/${ws.id}/care/book"`);
    const quote = quoteOn(review.text)!;
    // The payment step, if it is opened, only confirms: nothing is due now.
    const pay = await jar.bridge(`/book/pay?quote=${quote}`);
    expect([pay.status, pay.kind]).toEqual([200, "payment"]);
    const booked = await jar.post("/book", { quote });
    expect([booked.status, booked.location]).toEqual([303, expect.stringMatching(/^\/appointments\/apt_\d+\/booked$/)]);
    const id = /apt_\d+/.exec(booked.location!)![0];
    expect((await ws.seen(`/api/v1/appointments/${id}?email=${parent.email}`)).body).toMatchObject({ patientId: child.id, patientName: child.name, clinicianId: paediatrician, appointmentType: "follow-up", visitType: "in-person", date: slot.date, time: slot.time, chargeId: null, cost: { paidAtBooking: 0 } });
    expect((await ws.seen(`/api/v1/charges?email=${parent.email}`)).body.items).toEqual([]);
  });

  it("refuse a cancellation inside the late window until its fee is ticked, and say what it costs", async () => {
    const persona = ws.inRole("upcoming-inside-24h")[0]!;
    const held = ws.rows.appointments.filter((a) => a.accountEmail === persona.email && a.status === "booked").sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))[0]!;
    const jar = await ws.jar().signIn(persona);
    const page = await jar.get(`/appointments/${held.id}/cancel`);
    const fee = ws.rows.policy.lateCancellationFee;
    expect(page.text).toContain(`I accept the late cancellation fee of $${fee.toFixed(2)}`);
    const refused = await jar.post(`/appointments/${held.id}/cancel`, {});
    expect(refused.status).toBe(409);
    expect(refused.text).toContain("Tick the box to accept the late cancellation fee");
    expect((await ws.seen(`/api/v1/appointments/${held.id}?email=${persona.email}`)).body).toMatchObject({ status: "booked", fee: null });
    const done = await jar.post(`/appointments/${held.id}/cancel`, { acceptFee: "true" });
    expect([done.status, done.location]).toEqual([303, `/appointments/${held.id}?cancelled=1`]);
    expect((await ws.seen(`/api/v1/appointments/${held.id}?email=${persona.email}`)).body).toMatchObject({ status: "cancelled", fee: { kind: "late-cancellation", amount: held.cost.paidAtBooking > 0 ? Math.min(fee, held.cost.paidAtBooking) : fee } });
  });
});
