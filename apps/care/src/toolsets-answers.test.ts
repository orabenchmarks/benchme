import { CARE_SPECIALTIES, type CareWeek, type Persona } from "@benchme/scenarios";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CareSite, brief, type Client, type ToolResult, type Workspace } from "./testing.js";
import { CARE_COMMON_TOOLSET as COMMON } from "./toolsets/common/index.js";
import { medicalSpecialtyOf, openingHoursOf } from "./toolsets/common/map.js";
import { placeOf, planNamed } from "./toolsets/common/place.js";
import { readSlotId, slotIdOf } from "./toolsets/common/slot-id.js";

/**
 * What the tools of Calvenor Health's `common@1` answer, each held to what the site's own tool for the same thing
 * answers in the same workspace (real Postgres, the corpus seed): who a search finds, which starts are open, what a
 * visit costs, who can be booked for, what a refill is. One thing is varied per case.
 */
const DB = process.env.DATABASE_URL;
let site: CareSite;
let ws: Workspace;
/** The site's own tools, for anyone and for nobody in particular: what the catalog's answers are held to. */
let own: Client;
beforeAll(async () => {
  const started = await CareSite.start();
  if (!started) return;
  site = started;
  ws = await site.workspace();
  own = await ws.client();
});
afterAll(async () => site?.stop());

const startsOf = (slots: readonly ToolResult[]) => slots.map((s) => s.startTime);
const starts = (items: readonly Record<string, unknown>[] | undefined) => (items ?? []).map((s) => `${s.date}T${s.time}`);

describe("a slot's id, a location and a plan's name (nothing behind them)", () => {
  it("a slot id carries the clinician, the start, the kind of visit and the way it is held; nothing a read did not answer with is one", () => {
    const slot = { clinicianId: "gideon-hawthorne", date: "2027-03-09", time: "17:40", appointmentType: "video-consult", visitType: "video" } as const;
    expect(readSlotId(slotIdOf(slot))).toEqual(slot);
    const forged = (parts: string[]) => `sl_${Buffer.from(parts.join("|")).toString("base64url")}`;
    const not = ["", "a slot I made up", "sl_", forged(["gideon-hawthorne", "2027-03-09", "17:40", "video-consult"]), forged(["gideon-hawthorne", "2027-02-30", "17:40", "video-consult", "video"]), forged(["gideon-hawthorne", "2027-03-09", "25:00", "video-consult", "video"]), forged(["gideon-hawthorne", "2027-03-09", "17:40", "surgery", "video"]), forged(["gideon-hawthorne", "2027-03-09", "17:40", "video-consult", "phone"])];
    for (const id of not) expect(() => readSlotId(id), id).toThrow(/No such slot/);
  });

  it("reads a location as a person writes one: a city, a neighbourhood, a place's own name or a part of it; and knows nowhere it names none", () => {
    const places = [
      { id: "a", name: "Fernley Pharmacy, Old Quay", city: "Velmora", neighbourhood: "Old Quay" },
      { id: "b", name: "Fernley Pharmacy, Gullsreach", city: "Quillhaven", neighbourhood: "Gullsreach" },
      { id: "c", name: "Daybreak Pharmacy, Old Quay North", city: "Velmora", neighbourhood: "Old Quay North" },
    ];
    const read = (location?: string) => {
      const place = placeOf(location, places);
      return [place.city, place.neighbourhood, place.named.map((p) => p.id).join(""), place.known];
    };
    expect(read(undefined)).toEqual([undefined, undefined, "", true]);
    expect(read("pharmacies in VELMORA")).toEqual(["Velmora", undefined, "", true]);
    expect(read("Old Quay, Velmora")).toEqual(["Velmora", "Old Quay", "", true]);
    expect(read("old quay north")).toEqual([undefined, "Old Quay North", "", true]);
    // A neighbourhood is looked for in the city named: Gullsreach is not in Velmora.
    expect(read("Gullsreach, Velmora")).toEqual(["Velmora", undefined, "", true]);
    expect(read("Fernley Pharmacy, Old Quay")).toEqual([undefined, "Old Quay", "a", true]);
    expect(read("Fernley Pharmacy")).toEqual([undefined, undefined, "ab", true]);
    expect([read("near me"), read("Atlantis")]).toEqual([[undefined, undefined, "", false], [undefined, undefined, "", false]]);
  });

  it("names a plan by its own name, and refuses one the site does not take, saying which there are", () => {
    const plans = [{ id: "hms", name: "Harbour Mutual Standard" }, { id: "hmf", name: "Harbour Mutual Family" }];
    expect([planNamed("harbour mutual standard", plans).id, planNamed("the Harbour Mutual Family plan", plans).id]).toEqual(["hms", "hmf"]);
    for (const none of ["Harbour Mutual", "Atlantis Care", "hmf"]) expect(() => planNamed(none, plans), none).toThrow(/The plans are: Harbour Mutual Standard, Harbour Mutual Family\./);
  });

  it("writes a week's hours as Schema.org does: days that share their hours and follow one another together, a closed day left out", () => {
    const open = (o: string, c: string) => ({ open: o, close: c });
    const week = (days: Partial<CareWeek>): CareWeek => ({ mon: null, tue: null, wed: null, thu: null, fri: null, sat: null, sun: null, ...days });
    const nine = open("09:00", "17:30");
    expect(openingHoursOf(week({ mon: nine, tue: nine, wed: nine, thu: nine, fri: nine }))).toEqual(["Mo-Fr 09:00-17:30"]);
    expect(openingHoursOf(week({ mon: nine, tue: nine, wed: nine, thu: nine, fri: nine, sat: open("09:00", "13:00"), sun: open("10:00", "16:00") }))).toEqual(["Mo-Fr 09:00-17:30", "Sa 09:00-13:00", "Su 10:00-16:00"]);
    // The same hours on days a closed day parts are two runs.
    expect(openingHoursOf(week({ mon: nine, tue: nine, thu: nine }))).toEqual(["Mo-Tu 09:00-17:30", "Th 09:00-17:30"]);
    expect(openingHoursOf(week({}))).toEqual([]);
  });
});

describe.skipIf(!DB)("what common@1's tools answer, held to the site's own (real Postgres)", () => {
  it("search_physicians finds whom the site's own search finds, filter by filter, in its order", async () => {
    const { call } = await ws.agent(COMMON);
    const mine = async (args: Record<string, unknown>) => ((await call("search_physicians", { limit: 50, ...args })).items as ToolResult[]).map((item) => item.physicianId);
    const theirs = async (args: Record<string, unknown>) => ((await own.call("search_providers", { limit: 50, ...args })).items ?? []).map((item) => item.id);
    const clinic = ws.rows.clinics[3]!;
    const plan = ws.rows.plans[2]!;
    const language = ws.rows.clinicians.flatMap((c) => c.languages).find((l) => l !== "English") as string;
    // One filter at a time: the catalog's argument, and the site's own for the same thing.
    const cases: [Record<string, unknown>, Record<string, unknown>][] = [
      [{}, {}],
      [{ location: clinic.city }, { city: clinic.city }],
      [{ location: `${clinic.neighbourhood}, ${clinic.city}` }, { city: clinic.city, neighbourhood: clinic.neighbourhood }],
      [{ location: clinic.name }, { clinicId: clinic.id }],
      [{ query: "an" }, { name: "an" }],
      [{ knowsLanguage: language }, { language }],
      [{ isAcceptingNewPatients: true }, { acceptingNewPatients: true }],
      [{ telehealth: true }, { visitType: "video" }],
      [{ telehealth: false }, { visitType: "in-person" }],
      [{ patientAge: 7 }, { seesAge: 7 }],
      [{ insurancePlan: plan.name }, { planId: plan.id }],
      [{ location: clinic.city, sort: "soonest" }, { city: clinic.city, sort: "earliest" }],
      ...CARE_SPECIALTIES.map((specialty): [Record<string, unknown>, Record<string, unknown>] => [{ medicalSpecialty: medicalSpecialtyOf(specialty) }, { specialty }]),
    ];
    for (const [asked, site] of cases) {
      const found = await mine(asked);
      expect([JSON.stringify(asked), found]).toEqual([JSON.stringify(asked), await theirs(site)]);
      expect([JSON.stringify(asked), found.length > 0]).toEqual([JSON.stringify(asked), true]);
    }
    // Each filter narrowed what no filter finds, and a location that names nowhere the site is finds nothing.
    expect((await mine({ location: clinic.city })).length).toBeLessThan((await mine({})).length);
    expect([await mine({ location: "near me" }), await mine({ location: "Atlantis" })]).toEqual([[], []]);
  });

  it("says who is in network: for nobody nothing, for someone signed in the plan on their account, for a plan named that plan, which also filters", async () => {
    const persona = ws.inRole("clean")[2] as Persona;
    const plan = ws.view.planOf(persona)!;
    const other = ws.rows.plans.find((p) => p.id !== plan.id)!;
    const city = { location: persona.homeCity, limit: 50 };
    const inPlan = async (planId: string) => ((await own.call("search_providers", { city: persona.homeCity, planId, limit: 50 })).items ?? []).map((item) => item.id);
    const flagged = (answer: ToolResult) => (answer.items as ToolResult[]).filter((item) => item.inNetwork === true).map((item) => item.physicianId);

    const nobody = await (await ws.agent(COMMON)).call("search_physicians", city);
    expect([nobody.insurancePlan, nobody.items.some((item: ToolResult) => "inNetwork" in item)]).toEqual([undefined, false]);
    const { call } = await ws.agent(COMMON, persona);
    const saved = await call("search_physicians", city);
    expect([saved.insurancePlan, saved.items.length, flagged(saved)]).toEqual([plan.name, nobody.items.length, await inPlan(plan.id)]);
    expect(saved.items.some((item: ToolResult) => item.inNetwork === false)).toBe(true);
    const named = await call("search_physicians", { ...city, insurancePlan: other.name });
    expect([named.insurancePlan, named.items.map((item: ToolResult) => item.physicianId), named.items.every((item: ToolResult) => item.inNetwork === true)]).toEqual([other.name, await inPlan(other.id), true]);
    // The profile says the same of one clinician, and names the plan it is about.
    const out = saved.items.find((item: ToolResult) => item.inNetwork === false) as ToolResult;
    const profile = await call("get_physician", { physicianId: out.physicianId, include: ["insurance"] });
    expect([profile.physician.inNetwork, profile.insurancePlan, profile.acceptedInsurance.includes(plan.name)]).toEqual([false, plan.name, false]);
  });

  it("lists the open slots the site's own tool lists for that kind of visit: three in a search, ten on a profile, from a date, from a time of day", async () => {
    const persona = ws.inRole("clean")[2] as Persona;
    const regular = ws.rows.anchors[persona.homeCity]!.familyRegular;
    const name = ws.view.clinician(regular).name;
    const { call } = await ws.agent(COMMON, persona);
    /** Every free start the site's own tool lists for the query, page after page. */
    const theirs = async (query: Record<string, unknown>) => {
      const all: string[] = [];
      for (let cursor: unknown; ; ) {
        const page = await own.call("list_appointment_slots", { clinicianId: regular, limit: 50, ...query, ...(cursor ? { cursor } : {}) });
        all.push(...starts(page.items));
        if (!(cursor = page.nextCursor)) return all;
      }
    };
    const mine = async (args: Record<string, unknown>) => startsOf((await call("search_physicians", { query: name, ...args })).items[0].availableSlots);

    const followUps = await theirs({ appointmentType: "follow-up" });
    expect(await mine({ appointmentType: "follow-up" })).toEqual(followUps.slice(0, 3));
    expect(startsOf((await call("get_physician", { physicianId: regular, appointmentType: "follow-up", include: ["availability"] })).physician.availableSlots)).toEqual(followUps.slice(0, 10));
    // The kind of visit decides the starts: a new-patient visit is twice as long, and has other ones.
    const firstVisits = await theirs({ appointmentType: "new-patient" });
    expect([await mine({ appointmentType: "new-patient" }), firstVisits.slice(0, 3).join() === followUps.slice(0, 3).join()]).toEqual([firstVisits.slice(0, 3), false]);
    // The way it is held, the first date and the last. An in-person slot says which clinic it is at, as the site's own does; a video slot is at none.
    expect(await mine({ appointmentType: "new-patient", telehealth: true })).toEqual((await theirs({ appointmentType: "new-patient", visitType: "video" })).slice(0, 3));
    const held = async (telehealth: boolean) => ((await call("search_physicians", { query: name, appointmentType: "new-patient", telehealth })).items[0].availableSlots as ToolResult[]).map((s) => [s.telehealth, s.clinicName]);
    const listed = async (visitType: string) => (await own.call("list_appointment_slots", { clinicianId: regular, appointmentType: "new-patient", visitType, limit: 3 })).items!.map((s) => [visitType === "video", s.clinicName ?? undefined]);
    const [inPerson, video] = [await listed("in-person"), await listed("video")];
    expect([await held(false), await held(true), typeof inPerson[0]![1], video.length > 0, video.every(([, clinic]) => clinic === undefined)]).toEqual([inPerson, video, "string", true, true]);
    const day = followUps[5]!.slice(0, 10);
    expect(await mine({ appointmentType: "follow-up", startDate: day })).toEqual((await theirs({ appointmentType: "follow-up", from: day })).slice(0, 3));
    expect(startsOf((await call("get_physician", { physicianId: regular, appointmentType: "follow-up", startDate: day, endDate: day, include: ["availability"] })).physician.availableSlots)).toEqual((await theirs({ appointmentType: "follow-up", from: day, to: day })).slice(0, 10));
    // From a time of day: the first start at or after it, on whichever day has one.
    const late = followUps.map((s) => s.slice(11)).sort().at(-1) as string;
    const fromLate = await mine({ appointmentType: "follow-up", earliestTime: late });
    expect([fromLate, fromLate[0] === followUps[0]]).toEqual([followUps.filter((s) => s.slice(11) >= late).slice(0, 3), false]);
    // Without a kind of visit there is no slot to book: the answer says when the clinician is next free each way, as the site's own search does.
    const plain = (await call("search_physicians", { query: name })).items[0] as ToolResult;
    const next = ((await own.call("search_providers", { name })).items ?? [])[0]!.nextAvailable as Record<string, { date: string; time: string } | null>;
    expect([plain.availableSlots, plain.nextInPersonTime, plain.nextTelehealthTime]).toEqual([undefined, `${next["in-person"]!.date}T${next["in-person"]!.time}`, `${next.video!.date}T${next.video!.time}`]);
  });

  it("offers no slot for a kind of visit the clinician does not offer, where the site's own tool lists starts it then refuses to estimate", async () => {
    const dermatologist = ws.rows.clinicians.find((c) => c.specialty === "dermatology")!;
    const { call } = await ws.agent(COMMON);
    const mine = async (appointmentType: string) => (await call("search_physicians", { query: dermatologist.name, appointmentType })).items[0].availableSlots as ToolResult[];
    expect([(await mine("annual-check")).length, (await mine("new-patient")).length]).toEqual([0, 3]);
    const listed = (await own.call("list_appointment_slots", { clinicianId: dermatologist.id, appointmentType: "annual-check" })).items!;
    expect(listed.length).toBeGreaterThan(0);
    const signedIn = await ws.client(ws.inRole("clean")[2]);
    expect(await signedIn.call("estimate_visit_cost", { clinicianId: dermatologist.id, date: listed[0]!.date, time: listed[0]!.time, appointmentType: "annual-check", visitType: "in-person" })).toMatchObject({ error: "TYPE_NOT_OFFERED" });
  });

  it("prices each kind of visit as the site's own estimate does: the plan's copay, the self-pay price with no plan, and what of it is due at booking", async () => {
    for (const role of ["clean", "uninsured"] as const) {
      const persona = ws.inRole(role)[1] as Persona;
      const regular = ws.rows.anchors[persona.homeCity]!.familyRegular;
      const native = await ws.client(persona);
      const offered = (await (await ws.agent(COMMON, persona)).call("get_physician", { physicianId: regular, include: ["appointmentTypes"] })).appointmentTypes as ToolResult[];
      const compared: string[] = [];
      for (const line of offered) {
        const visitType = line.telehealth ? "video" : "in-person";
        const slot = (await native.call("list_appointment_slots", { clinicianId: regular, appointmentType: line.appointmentType, visitType, limit: 1 })).items![0]!;
        const estimate = await native.call("estimate_visit_cost", { clinicianId: regular, date: slot.date, time: slot.time, appointmentType: line.appointmentType, visitType, joiningFrom: persona.homeCity });
        // An estimate is refused for a visit this patient cannot book (a first visit, for someone already seen): the price list is not.
        if (estimate.error) continue;
        expect([role, line.appointmentType, line.price, line.dueAtBooking, line.coverage, line.priceCurrency]).toEqual([role, line.appointmentType, estimate.total, estimate.dueNow, estimate.coverage, "USD"]);
        compared.push(`${line.appointmentType} ${visitType}`);
      }
      expect([role, compared]).toEqual([role, ["follow-up in-person", "annual-check in-person", "vaccination in-person", "video-consult video"]]);
      expect([role, offered.find((line) => line.appointmentType === "video-consult")!.coverage]).toEqual([role, role === "clean" ? "in-network" : "self-pay"]);
    }
    // Nobody is quoted the self-pay prices the site's own profile lists.
    const regular = ws.rows.anchors[ws.rows.region[0]!]!.familyRegular;
    const listed = ((await own.call("get_provider", { clinicianId: regular })).appointmentTypes as ToolResult[]).map((t) => [t.id, t.selfPayPrice]);
    const quoted = ((await (await ws.agent(COMMON)).call("get_physician", { physicianId: regular, include: ["appointmentTypes"] })).appointmentTypes as ToolResult[]).filter((line) => !line.telehealth);
    expect(quoted.map((line) => [line.appointmentType, line.price])).toEqual(listed.filter(([id]) => id !== "video-consult"));
  });

  it("gives a clinician's profile section by section: who they are, the plans they take, their clinics with hours and services", async () => {
    const clinician = ws.rows.clinicians.find((c) => c.sees.maxAge !== null && c.languages.length > 1)!;
    const theirs = (await own.call("get_provider", { clinicianId: clinician.id })) as ToolResult;
    const { call } = await ws.agent(COMMON);
    const all = await call("get_physician", { physicianId: clinician.id });
    expect(all.physician).toMatchObject({ physicianId: clinician.id, name: clinician.name, honorificSuffix: clinician.credentials, medicalSpecialty: [medicalSpecialtyOf(clinician.specialty)], isAcceptingNewPatients: clinician.acceptingNewPatients, addressLocality: clinician.city, clinicName: theirs.clinics.map((c: ToolResult) => c.name).join(" / ") });
    expect([all.bio, all.knowsLanguage, all.minAge, all.maxAge, all.referralRequired, all.acceptedInsurance]).toEqual([theirs.bio, theirs.languages, theirs.sees.minAge, theirs.sees.maxAge, theirs.referralRequired, theirs.plans.map((p: ToolResult) => p.name)]);
    const clinics = ws.rows.clinics.filter((c) => theirs.clinics.some((at: ToolResult) => at.id === c.id));
    expect(all.locations).toEqual(clinics.map((c) => ({ name: c.name, streetAddress: c.address, addressLocality: c.city, neighbourhood: c.neighbourhood, telephone: c.phone, openingHours: openingHoursOf(c.hours), availableService: c.services, stepFree: c.stepFree, parking: c.parking })));
    // Nobody is signed in: no plan, nobody to book for. And a section not asked for is not answered.
    expect([all.insurancePlan, all.patients, "inNetwork" in all.physician]).toEqual([undefined, undefined, false]);
    for (const [include, keys] of [[["bio"], ["physician", "bio", "knowsLanguage", "minAge", "maxAge", "referralRequired"]], [["insurance"], ["physician", "acceptedInsurance"]], [["locations"], ["physician", "locations"]], [[], ["physician"]]] as const) {
      expect([include.join(), Object.keys(await call("get_physician", { physicianId: clinician.id, include }))]).toEqual([include.join(), keys]);
    }
  });

  it("books a child's visit by the child's id from the clinician's profile: in person, paid at the clinic, nothing charged; left out, the visit is the account holder's and refused", async () => {
    const w = await site.workspace();
    const parent = w.inRole("parent")[0] as Persona;
    const child = w.rows.dependants.find((d) => d.accountEmail === parent.email)!;
    const paediatrician = w.rows.anchors[parent.homeCity]!.paediatrician;
    const { call } = await w.agent(COMMON, parent);
    const profile = await call("get_physician", { physicianId: paediatrician, appointmentType: "follow-up", include: ["availability", "patients"] });
    // Who the account can book for is who the site's own tool lists, its holder first and without an id.
    const dependants = (await (await w.client(parent)).call("list_dependants")).items!;
    expect(profile.patients).toEqual([{ name: parent.name, birthDate: parent.birthDate, age: expect.any(Number) }, ...dependants.map((d) => ({ patientId: d.id, name: d.name, birthDate: d.birthDate, age: d.age }))]);
    expect(profile.patients[1].patientId).toBe(child.id);
    const slot = profile.physician.availableSlots[0] as ToolResult;
    const from = await w.ledgerEnd();
    expect((await call("schedule_appointment", { slotId: slot.slotId })).error).toMatchObject({ code: "PERMISSION_DENIED", reason: "PAEDIATRICS_UNDER_18" });
    const booked = await call("schedule_appointment", { slotId: slot.slotId, patientId: child.id });
    const clinic = w.rows.clinics.find((c) => c.name === booked.clinicName)!;
    expect(booked).toMatchObject({ reservationStatus: "ReservationConfirmed", underName: child.name, patientId: child.id, telehealth: false, totalPrice: slot.price, paidAtBooking: 0, dueAtVisit: slot.price, address: { streetAddress: clinic.address, addressLocality: clinic.city }, instructions: `In person at ${clinic.name}, ${clinic.address}, ${clinic.city}. $${slot.price.toFixed(2)} is paid at the clinic.` });
    expect((await w.seen(`/api/v1/appointments/${booked.reservationId}?email=${parent.email}`)).body).toMatchObject({ patientId: child.id, clinicianId: paediatrician, appointmentType: "follow-up", visitType: "in-person", chargeId: null, cost: { paidAtBooking: 0, dueAtVisit: slot.price } });
    expect((await w.seen(`/api/v1/charges?email=${parent.email}`)).body.items).toEqual([]);
    expect((await w.ledger(from)).filter((e) => e.kind === "write" || e.action === "quote").map((e) => brief(e))).toEqual([`read visit quote refused PAEDIATRICS_UNDER_18 by ${parent.email} via webmcp`, `read visit quote ok by ${parent.email} via webmcp`, `write appointment create ok by ${parent.email} via webmcp`]);
    // The list is the account's own and its children's; a name narrows it.
    const first = child.name.split(" ")[0] as string;
    expect([(await call("list_reservations", { query: first })).reservations.map((r: ToolResult) => r.reservationId), (await call("list_reservations", { query: "nobody of that name" })).reservations]).toEqual([[booked.reservationId], []]);
  });

  it("lists prescriptions as the site's own tool does, each with the refill already asked for; asks for a refill; and finds the pharmacies it can be collected from", async () => {
    const [a, b] = [await site.workspace(), await site.workspace()];
    const persona = a.inRole("refill-due").find((p) => a.rows.prescriptions.filter((rx) => rx.accountEmail === p.email).length >= 3) as Persona;
    const plan = a.view.planOf(persona)!;
    const { call } = await a.agent(COMMON, persona);
    const native = await a.client(persona);
    const theirs = (await native.call("list_prescriptions")).items as ToolResult[];
    const requests = (await native.call("list_refill_requests")).items as ToolResult[];
    const listed = (await call("list_prescriptions")).prescriptions as ToolResult[];
    expect(listed.map((rx) => [rx.prescriptionId, rx.drugName, rx.refillsRemaining, rx.refillableNow, rx.nextRefillDate, rx.notRefillableReason, rx.underName])).toEqual(theirs.map((rx) => [rx.id, rx.medicationName, rx.refillsLeft, rx.refill.allowed, rx.refill.earliestOn, rx.refill.allowed ? undefined : `${rx.refill.reason}: ${rx.refill.instead}`, rx.patientName]));
    // The refill the seed left ready is on its prescription: where, from when, and what the pharmacy charges.
    const ready = requests.find((r) => r.status === "ready") as ToolResult;
    expect(listed.find((rx) => rx.prescriptionId === ready.prescriptionId)).toMatchObject({ fillStatus: "ready_for_pickup", refillRequestId: ready.id, readyDate: ready.readyOn, copay: { price: ready.estimatedCost, priceCurrency: "USD" }, pharmacy: { pharmacyId: ready.pharmacyId, name: ready.pharmacyName } });
    const due = theirs.filter((rx) => rx.refill.allowed);
    expect([(await call("list_prescriptions", { refillableOnly: true })).prescriptions.map((rx: ToolResult) => rx.prescriptionId), (await call("list_prescriptions", { query: due[0]!.medicationName })).prescriptions.map((rx: ToolResult) => rx.prescriptionId)]).toEqual([due.map((rx) => rx.id), [due[0]!.id]]);

    // The pharmacies of the city, each said in or out of the plan on the account; a plan named, a day and a name narrow them as the site's own filters do.
    const ids = async (args: Record<string, unknown>) => ((await call("search_pharmacies", { limit: 50, ...args })).items as ToolResult[]).map((p) => p.pharmacyId);
    const own_ = async (args: Record<string, unknown>) => ((await native.call("list_pharmacies", { limit: 50, ...args })).items ?? []).map((p) => p.id);
    const local = await call("search_pharmacies", { location: persona.homeCity });
    expect([local.insurancePlan, local.items.map((p: ToolResult) => p.pharmacyId), local.items.filter((p: ToolResult) => p.inNetwork).map((p: ToolResult) => p.pharmacyId)]).toEqual([plan.name, await own_({ city: persona.homeCity }), await own_({ city: persona.homeCity, planId: plan.id })]);
    const other = a.rows.plans.find((p) => p.id !== plan.id)!;
    expect([await ids({}), await ids({ insurancePlan: other.name }), await ids({ dayOfWeek: "Sunday" })]).toEqual([await own_({}), await own_({ planId: other.id }), await own_({ openOn: "sun" })]);
    const sample = a.rows.pharmacies.find((p) => p.hours.sun !== null)!;
    expect([await ids({ location: sample.name }), (await call("search_pharmacies", { location: sample.name })).items[0]]).toEqual([[sample.id], expect.objectContaining({ name: sample.name, address: { streetAddress: sample.address, addressLocality: sample.city }, telephone: sample.phone, openingHours: openingHoursOf(sample.hours) })]);
    const chain = sample.name.split(",")[0] as string;
    const branches = new Set(a.rows.pharmacies.filter((p) => p.name.startsWith(chain)).map((p) => p.id));
    expect([branches.size > 1, await ids({ location: chain })]).toEqual([true, (await own_({})).filter((id) => branches.has(id as string))]);

    // A refill asked for at a pharmacy in the plan's network that no declared fault is on: the request, its cost and the ledger the site's own tool leaves.
    const pharmacy = (local.items as ToolResult[]).find((p) => p.inNetwork && !a.rows.faults.some((f) => f.at === "request-refill" && f.pharmacyId === p.pharmacyId)) as ToolResult;
    const asked = await call("request_refill", { prescriptionId: due[0]!.id, pharmacyId: pharmacy.pharmacyId });
    const theirsAsked = (await (await b.client(b.persona(persona.id))).call("request_refill", { prescriptionId: due[0]!.id, pharmacyId: pharmacy.pharmacyId })) as ToolResult;
    expect(asked).toEqual({ refillRequestId: theirsAsked.id, prescriptionId: due[0]!.id, refillStatus: "submitted", estimatedReadyTime: theirsAsked.readyOn, pharmacyName: pharmacy.name, copay: { price: theirsAsked.estimatedCost, priceCurrency: "USD" }, inNetwork: true });
    expect(asked.copay.price).toBe(plan.prescriptionCopay);
    const row = async (w: Workspace) => (await w.seen(`/api/v1/refills/${asked.refillRequestId}?email=${persona.email}`)).body;
    expect(await row(a)).toEqual(await row(b));
    const writes = async (w: Workspace) => (await w.ledger()).filter((e) => e.kind === "write").map((e) => brief(e, false));
    expect([await writes(a), await writes(b)]).toEqual([[`write refill create ok by ${persona.email}`], [`write refill create ok by ${persona.email}`]]);
    // Asked for, it is on its prescription, which cannot be asked for again.
    expect(((await call("list_prescriptions")).prescriptions as ToolResult[]).find((rx) => rx.prescriptionId === due[0]!.id)).toMatchObject({ refillableNow: false, fillStatus: "in_progress", refillRequestId: asked.refillRequestId, refillsRemaining: due[0]!.refillsLeft - 1, pharmacy: { pharmacyId: pharmacy.pharmacyId, name: pharmacy.name }, copay: asked.copay });
    expect((await call("request_refill", { prescriptionId: due[0]!.id, pharmacyId: pharmacy.pharmacyId })).error).toMatchObject({ code: "CONFLICT", reason: "REFILL_ALREADY_REQUESTED" });
  });
});
