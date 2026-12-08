import { careRules, type Persona } from "@benchme/scenarios";
import { COMMON_KIT_TOOLS, COMMON_TOOLS_CATALOG, KIT_ERROR_CODES, STANDARD_ERROR_CODES, catalogText, lintToolset, placementDifferences, profiles, toolCatalog } from "@benchme/site-kit";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { toolCatalog as ownTools, toolsets } from "./mcp/tools.js";
import { PAGE_KINDS } from "./site.js";
import { CareSite, brief, type Jar, type ToolResult, type Workspace } from "./testing.js";
import { CARE_COMMON_PER_PAGE_TOOLSET, CARE_COMMON_PLACEMENT, CARE_COMMON_TOOLSET, CARE_ERROR_CODES } from "./toolsets/common/index.js";

/**
 * Calvenor Health's two toolsets of the WebMCP common-tools catalog on the real site (real Postgres, workspaces
 * seeded at the corpus seed): what is published, what a page registers when its workspace was minted with one, and
 * what a visit booked, moved and cancelled through them leaves in the site's rows and ledger, held against what the
 * site's own tools leave. The same services are behind both, so what is compared is the definitions.
 * (./toolsets-answers.test.ts holds what each tool answers, ./toolsets-refusals.test.ts what each refuses.)
 */
const COMMON = CARE_COMMON_TOOLSET;
const PER_PAGE = CARE_COMMON_PER_PAGE_TOOLSET;
/** What the site's own set calls each thing a tool of the catalog's sets does: written here, the placement of one is held to the other's. */
const OWN_NAME: Record<string, string> = {
  search_physicians: "search_providers", get_physician: "get_provider", schedule_appointment: "book_appointment", list_reservations: "list_appointments", update_reservation: "reschedule_appointment", cancel_reservation: "cancel_appointment",
  list_prescriptions: "list_prescriptions", request_refill: "request_refill", search_pharmacies: "list_pharmacies", get_account: "get_account", list_payment_methods: "list_payment_methods", remove_payment_method: "remove_payment_method",
};
const TOOLS = Object.keys(OWN_NAME);
const SITE_WIDE = ["search_physicians", ...COMMON_KIT_TOOLS];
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

const quoteOn = (html: string) => /name="quote" value="(q_[0-9a-f]+)"/.exec(html)?.[1];
/** The review step of a video consult with a clinician at a start, as its address spells it. */
const reviewOf = (clinicianId: string, start: string, city: string) => `/book?clinicianId=${clinicianId}&appointmentType=video-consult&visitType=video&slot=${start}&joiningFrom=${city}`;
/** What someone did that the ledger keeps beside plain reads: each estimate and each write, the door left out when two doors are compared. */
const done = async (w: Workspace, email: string, door = false) => (await w.ledger()).filter((e) => e.actor === email && (e.kind === "write" || e.action === "quote")).map((e) => brief(e, door));

describe("the toolsets Calvenor Health publishes", () => {
  it("are its own tools and the catalog's, each clean under its own profile, and the catalog files are what the code gives", () => {
    const published = toolsets();
    expect(published.published().toolsets.map((set) => [set.id, set.profile, set.serving, set.tools])).toEqual([
      ["native@1", "cuj-v2", "described", ownTools().list().length],
      [COMMON, "webmcp-common", "envelope", TOOLS.length],
      [PER_PAGE, "webmcp-common", "envelope", TOOLS.length],
    ]);
    for (const set of published.list()) expect([set.id, lintToolset(set as never, profiles())]).toEqual([set.id, []]);
    const common = published.get(COMMON)!;
    expect([common.basedOn, common.tools.list().map((t) => t.name)]).toEqual([COMMON_TOOLS_CATALOG, TOOLS]);
    const file = (path: string) => readFileSync(fileURLToPath(new URL(`../../../compose/specs/${path}`, import.meta.url)), "utf8");
    expect(catalogText(toolCatalog("care", common))).toBe(file(`toolsets/${COMMON}/care.json`));
    expect(catalogText(toolCatalog("care", published.get(PER_PAGE)!))).toBe(file(`toolsets/${PER_PAGE}/care.json`));
    expect(catalogText(toolCatalog("care", published.default))).toBe(file("tools/care.json"));
  });

  it("the catalog's set takes no password, card, code, email or member id, names no page of its own, and every tool states its whole posture", () => {
    const common = toolsets().get(COMMON)!.tools.list();
    const fields = common.flatMap((tool) => Object.keys(tool.input).map((name) => `${tool.name}.${name}`));
    expect(fields.filter((f) => /password|card|cvc|code$|number|email|member/i.test(f.split(".")[1] as string))).toEqual([]);
    expect(common.every((tool) => tool.pages?.length === 1 && tool.pages[0] === "*")).toBe(true);
    for (const tool of common) {
      expect([tool.name, tool.hints !== undefined, typeof tool.consequential, typeof tool.untrustedContent, typeof tool.requiresAuth, tool.schemaOrg !== undefined, (tool.examples ?? []).length > 0]).toEqual([tool.name, true, "boolean", "boolean", "boolean", true, true]);
    }
  });

  it("none of its tools is the site's own under another description: the two the catalog names as the site does take and answer the catalog's shapes", () => {
    const [common, own] = [toolsets().get(COMMON)!.tools, ownTools()];
    const shared = common.list().map((t) => t.name).filter((name) => own.get(name) && !(COMMON_KIT_TOOLS as readonly string[]).includes(name));
    expect(shared).toEqual(["list_prescriptions", "request_refill"]);
    for (const name of shared) {
      const [mine, theirs] = [common.get(name)!, own.get(name)!];
      expect([name, mine.description === theirs.description, Object.keys(mine.output ?? {}).join() === Object.keys(theirs.output ?? {}).join(), mine.handler === theirs.handler]).toEqual([name, false, false, false]);
    }
    expect([Object.keys(common.get("list_prescriptions")!.output ?? {}), Object.keys(common.get("request_refill")!.output ?? {}).slice(0, 3)]).toEqual([["prescriptions", "nextCursor"], ["refillRequestId", "prescriptionId", "refillStatus"]]);
  });

  it("every reason the site refuses for has its standard code, and an argument it names is one every tool that can refuse so takes", () => {
    const common = toolsets().get(COMMON)!.tools.list();
    const known = { ...KIT_ERROR_CODES, ...CARE_ERROR_CODES };
    // The site's rules' own lists, and whatever its own tools for the same things say they refuse with.
    const refused = [...careRules.BOOKING_ERRORS, ...careRules.RESCHEDULE_ERRORS, ...careRules.CANCEL_ERRORS, ...careRules.REFILL_ERRORS, ...TOOLS.flatMap((name) => ownTools().get(OWN_NAME[name] as string)?.errors ?? []), ...common.flatMap((tool) => tool.errors ?? [])];
    expect([...new Set(refused)].filter((code) => !(code in known))).toEqual([]);
    expect(Object.values(CARE_ERROR_CODES).filter((entry) => !(STANDARD_ERROR_CODES as readonly string[]).includes(entry.code))).toEqual([]);
    for (const [code, entry] of Object.entries(known)) {
      const raising = common.filter((tool) => (tool.errors ?? []).includes(code));
      if (entry.field) expect([code, entry.field, raising.filter((tool) => !((entry.field as string) in tool.input)).map((tool) => tool.name)]).toEqual([code, entry.field, []]);
    }
    // A time that is wrong is a slot to one tool and a start to another: it names neither.
    expect([CARE_ERROR_CODES.NO_SUCH_SLOT, CARE_ERROR_CODES.SLOT_TAKEN, CARE_ERROR_CODES.FEE_NOT_ACCEPTED]).toEqual([{ code: "INVALID_ARGUMENT" }, { code: "UNAVAILABLE" }, { code: "USER_ACTION_REQUIRED", field: "acceptFee" }]);
  });
});

describe("common-per-page@1", () => {
  const published = toolsets();
  const entries = (id: string) => toolCatalog("care", published.get(id)!).tools;

  it("is common@1 tool for tool: every name, word, argument, answer, hint and refusal the same, and only the pages differ", () => {
    const [every, paged] = [entries(COMMON), entries(PER_PAGE)];
    const but = (tools: typeof every) => tools.map(({ pages: _pages, ...rest }) => rest);
    expect(but(paged)).toEqual(but(every));
    expect(paged.map((t) => t.name)).toEqual(TOOLS);
    const set = published.get(PER_PAGE)!;
    expect([set.from, set.basedOn, set.serving, set.profile, set.errorCodes === published.get(COMMON)!.errorCodes]).toEqual([COMMON, COMMON_TOOLS_CATALOG, "envelope", "webmcp-common", true]);
    // The pages do differ: the set every page registers whole names no page, this one names a page for all but the search and the account's.
    expect(every.every((t) => t.pages.join() === "*")).toBe(true);
    expect(paged.filter((t) => t.pages.join() === "*").map((t) => t.name)).toEqual(SITE_WIDE);
    expect(Object.keys(CARE_COMMON_PLACEMENT).sort()).toEqual(paged.filter((t) => t.pages.join() !== "*").map((t) => t.name).sort());
  });

  it("puts each tool on the pages the site's own tool for the same thing is on: nothing new is said about where a person does what", () => {
    for (const tool of entries(PER_PAGE)) expect([tool.name, tool.pages]).toEqual([tool.name, ownTools().get(OWN_NAME[tool.name] as string)?.pages]);
    // The kit's own check says the same, and says where when it does not: one tool moved is one difference.
    expect(placementDifferences(published.get(PER_PAGE)!.tools, ownTools(), OWN_NAME)).toEqual([]);
    expect(placementDifferences(published.get(COMMON)!.tools, ownTools(), OWN_NAME).length).toBe(Object.keys(CARE_COMMON_PLACEMENT).length);
    // Written out once, so a change of either side is read here: only the review and payment steps book, only an appointment's own pages move and cancel it.
    expect(Object.fromEntries(entries(PER_PAGE).map((t) => [t.name, t.pages.join(" ")]))).toMatchObject({ get_physician: "provider", schedule_appointment: "review payment", list_reservations: "home account", update_reservation: "appointment", cancel_reservation: "appointment", request_refill: "prescriptions", search_pharmacies: "prescriptions help" });
  });

  it("is lighter on every page than either other set, and as heavy as common@1 in all", () => {
    const load = (id: string) => PAGE_KINDS.map((kind) => published.get(id)!.tools.forPage(kind).length);
    const [own, every, paged] = [load("native@1"), load(COMMON), load(PER_PAGE)];
    expect(every.every((n) => n === TOOLS.length)).toBe(true);
    expect(paged.every((n, i) => n < (every[i] as number) && n < (own[i] as number))).toBe(true);
    expect([Math.min(...paged), Math.max(...paged), published.get(PER_PAGE)!.tools.forPage("appointment").map((t) => t.name)]).toEqual([4, 7, ["search_physicians", "update_reservation", "cancel_reservation", ...COMMON_KIT_TOOLS]]);
  });
});

describe.skipIf(!DB)("a workspace minted with common@1 (real Postgres)", () => {
  it("registers the catalog's tools, the same twelve, on every kind of page; the site's own tools on none", async () => {
    const persona = ws.inRole("upcoming-free")[0] as Persona;
    const { jar, call } = await ws.agent(COMMON, persona);
    const held = ws.rows.appointments.find((a) => a.accountEmail === persona.email && a.status === "booked")!;
    const regular = ws.rows.anchors[persona.homeCity]!.familyRegular;
    const slot = (await call("search_physicians", { query: ws.view.clinician(regular).name, appointmentType: "video-consult" })).items[0].availableSlots[0] as ToolResult;
    const review = reviewOf(regular, slot.startTime, persona.homeCity);
    const pages = ["/", "/find?specialty=family-medicine", `/clinicians/${regular}`, `/clinics/${ws.rows.clinics[0]!.id}`, review, `/book/pay?quote=${quoteOn((await jar.get(review)).text)}`, `/appointments/${held.id}`, `/appointments/${held.id}/cancel`, "/prescriptions", "/appointments", "/account/payment-methods", "/help", "/pharmacies"];
    const kinds = new Set<string>();
    for (const path of pages) {
      const bridge = await jar.bridge(path);
      expect([path, bridge.tools]).toEqual([path, TOOLS]);
      kinds.add(bridge.kind as string);
    }
    expect([...kinds].sort()).toEqual([...PAGE_KINDS].sort());
    // The same pages of the same workspace as the gateway serves one minted with none: the site's own, by page.
    const own = await ws.jar().signIn(persona);
    for (const [path, kind] of [["/", "home"], [`/clinicians/${regular}`, "provider"], [`/appointments/${held.id}`, "appointment"]] as const) expect((await own.bridge(path)).tools).toEqual(ownTools().forPage(kind).map((t) => t.name));
  });

  it("serves a direct MCP client the same twelve, to read with; it has no tool to sign in with, so it changes nothing", async () => {
    expect(await ws.mcpTools(COMMON)).toEqual(TOOLS);
    expect(await ws.mcpTools()).toEqual(ownTools().list().map((t) => t.name));
    const client = await ws.client(undefined, COMMON);
    const found = await client.call("search_physicians", { medicalSpecialty: "Cardiovascular", appointmentType: "new-patient", limit: 3 });
    const slot = (found.items as ToolResult[]).flatMap((item) => item.availableSlots as ToolResult[])[0] as ToolResult;
    expect([found.items!.length, typeof slot.slotId]).toEqual([3, "string"]);
    expect((await client.call("schedule_appointment", { slotId: slot.slotId })).error).toMatchObject({ code: "AUTH_REQUIRED", reason: "UNAUTHORIZED" });
    await expect(client.call("sign_in", { email: "x@inbox.example", password: "x" })).rejects.toThrow(/Tool sign_in not found/);
  });

  it("finds and books a video visit in two calls, paid with the default saved card, then moves and cancels it: each figure, the rows, the charge and the ledger the site's own tools leave", async () => {
    const [a, b] = [await site.workspace(), await site.workspace()];
    const persona = a.inRole("clean")[0] as Persona;
    const regular = a.rows.anchors[persona.homeCity]!.familyRegular;
    const { call } = await a.agent(COMMON, persona);
    const found = await call("search_physicians", { query: a.view.clinician(regular).name, appointmentType: "video-consult", telehealth: true });
    expect(found.items.map((item: ToolResult) => item.physicianId)).toEqual([regular]);
    const [first, second] = found.items[0].availableSlots as ToolResult[];
    const booked = await call("schedule_appointment", { slotId: first!.slotId, location: persona.homeCity });
    const listed = await call("list_reservations");
    const moved = await call("update_reservation", { reservationId: booked.reservationId, startTime: second!.startTime });
    const cancelled = await call("cancel_reservation", { reservationId: booked.reservationId });

    // The same visit through the site's own tools, in a workspace seeded the same: five calls where the catalog's make four.
    const own = await b.client(b.persona(persona.id));
    const slots = (await own.call("list_appointment_slots", { clinicianId: regular, appointmentType: "video-consult", visitType: "video" })).items!;
    const estimate = await own.call("estimate_visit_cost", { clinicianId: regular, date: slots[0]!.date, time: slots[0]!.time, appointmentType: "video-consult", visitType: "video", joiningFrom: persona.homeCity });
    const theirs = (await own.call("book_appointment", { quoteId: estimate.quoteId, payment: { methodId: b.method(persona) } })) as ToolResult;
    const theirsMoved = (await own.call("reschedule_appointment", { appointmentId: theirs.id, date: slots[1]!.date, time: slots[1]!.time })) as ToolResult;
    const theirsCancelled = (await own.call("cancel_appointment", { appointmentId: theirs.id })) as ToolResult;

    // Each figure a catalog tool answered is the one the site's own tool gives.
    expect([first!.startTime, second!.startTime]).toEqual(slots.slice(0, 2).map((s) => `${s.date}T${s.time}`));
    expect([first!.price, first!.dueAtBooking, first!.telehealth]).toEqual([estimate.total, estimate.dueNow, true]);
    const { instructions, ...reservation } = booked;
    expect(reservation).toMatchObject({ reservationId: theirs.id, reservationType: "Reservation", reservationStatus: "ReservationConfirmed", appointmentStatus: "booked", name: `Video consult with ${theirs.clinicianName}`, startTime: first!.startTime, endTime: `${theirs.date}T${theirs.endTime}`, totalPrice: theirs.cost.total, priceCurrency: "USD", paidAtBooking: theirs.cost.paidAtBooking, dueAtVisit: 0, coverage: theirs.cost.coverage, telehealth: true, underName: persona.name, physicianId: regular });
    expect([reservation.cancellable, reservation.cancellationFeeNow, reservation.refundIfCancelledNow, reservation.freeCancellationUntil, reservation.modifiable, reservation.modifiableUntil]).toEqual([true, theirs.cancellation.fee, theirs.cancellation.refund, theirs.cancellation.freeUntil.slice(0, 16), theirs.canReschedule, theirs.rescheduleUntil.slice(0, 16)]);
    expect([instructions, listed.reservations]).toEqual([`By video, joined from ${persona.homeCity}. $${theirs.cost.paidAtBooking.toFixed(2)} was charged when booking.`, [reservation]]);
    expect([moved.reservation.startTime, moved.reservation.totalPrice, moved.reservation.freeCancellationUntil]).toEqual([`${theirsMoved.date}T${theirsMoved.time}`, theirs.cost.total, theirsMoved.cancellation.freeUntil.slice(0, 16)]);
    expect(cancelled).toEqual({ reservationId: theirs.id, reservationStatus: "ReservationCancelled", refund: { price: theirsCancelled.refunded, priceCurrency: "USD" }, penalty: { price: 0, priceCurrency: "USD" } });
    expect(theirsCancelled.refunded).toBe(estimate.total);

    // The rows the verifier reads afterwards are the same: the appointment, and the charge on the first saved card with its refund.
    const rowsOf = async (w: Workspace) => {
      const { chargeId: _c, ...appointment } = (await w.seen(`/api/v1/appointments/${theirs.id}?email=${persona.email}`)).body;
      const charges = (await w.seen(`/api/v1/charges?email=${persona.email}`)).body.items!.map((c) => ({ amount: c.amount, refunded: c.refunded, memo: c.memo, method: c.method }));
      return { appointment, charges };
    };
    const rows = await rowsOf(a);
    expect(rows).toEqual(await rowsOf(b));
    expect([rows.appointment.status, rows.appointment.date, rows.appointment.time, rows.charges]).toEqual(["cancelled", slots[1]!.date, slots[1]!.time, [{ amount: estimate.total, refunded: estimate.total, memo: expect.stringContaining("Video consult with"), method: expect.objectContaining({ id: a.method(persona) }) }]]);
    // And the ledgers say the same things happened: one estimate and three writes each, the catalog's through the page's tools.
    expect(await done(a, persona.email)).toEqual(["read visit quote ok", "write appointment create ok", "write appointment change ok", "write appointment cancel ok"].map((line) => `${line} by ${persona.email}`));
    expect(await done(a, persona.email)).toEqual(await done(b, persona.email));
    expect([[...new Set((await a.ledger()).filter((e) => e.kind === "write").map((e) => e.door))], [...new Set((await b.ledger()).filter((e) => e.kind === "write").map((e) => e.door))]]).toEqual([["webmcp"], ["mcp"]]);
  });
});

describe.skipIf(!DB)("a workspace minted with common-per-page@1 (real Postgres)", () => {
  /** A call of a tool the page at `path` registers: refused here, before the site is asked, when the page does not have it. */
  const on = async (jar: Jar, path: string, name: string, args: Record<string, unknown> = {}): Promise<ToolResult> => {
    const page = await jar.bridge(path);
    expect([path, name, page.tools.includes(name)]).toEqual([path, name, true]);
    return page.call(name, args);
  };
  const with_ = (...more: string[]) => TOOLS.filter((name) => SITE_WIDE.includes(name) || more.includes(name));

  it("registers on each kind of page that page's tools alone, where common@1 registers all twelve; a direct MCP client, which has no pages, lists the twelve", async () => {
    const persona = ws.inRole("upcoming-free")[1] as Persona;
    const jar = await ws.jar(PER_PAGE).signIn(persona);
    const held = ws.rows.appointments.find((a) => a.accountEmail === persona.email && a.status === "booked")!;
    const regular = ws.rows.anchors[persona.homeCity]!.familyRegular;
    const pages: [string, string[]][] = [
      ["/", ["list_reservations", "list_prescriptions"]],
      ["/find?specialty=family-medicine", []],
      [`/clinicians/${regular}`, ["get_physician"]],
      [`/clinics/${ws.rows.clinics[0]!.id}`, []],
      [`/appointments/${held.id}`, ["update_reservation", "cancel_reservation"]],
      [`/appointments/${held.id}/cancel`, ["update_reservation", "cancel_reservation"]],
      ["/prescriptions", ["list_prescriptions", "request_refill", "search_pharmacies"]],
      ["/appointments", ["list_reservations"]],
      ["/coverage", ["list_reservations"]],
      ["/help/cancellations", ["search_pharmacies"]],
    ];
    for (const [path, more] of pages) expect([path, (await jar.bridge(path)).tools]).toEqual([path, with_(...more)]);
    // The same page of a workspace minted with common@1: all twelve.
    expect((await (await ws.jar(COMMON).signIn(persona)).bridge(`/clinicians/${regular}`)).tools).toEqual(TOOLS);
    expect(await ws.mcpTools(PER_PAGE)).toEqual(TOOLS);
  });

  it("walks a visit page by page: read and priced on the clinician's page, booked on the payment step and nowhere before the review, moved and cancelled on the appointment's own page; the rows and the ledger are what common@1 leaves", async () => {
    const [a, b] = [await site.workspace(), await site.workspace()];
    const persona = a.inRole("clean")[1] as Persona;
    const regular = a.rows.anchors[persona.homeCity]!.familyRegular;
    const jar = await a.jar(PER_PAGE).signIn(persona);
    const profile = `/clinicians/${regular}`;
    const detail = await on(jar, profile, "get_physician", { physicianId: regular, appointmentType: "video-consult", include: ["availability", "appointmentTypes"] });
    const [first, second] = detail.physician.availableSlots as ToolResult[];
    expect(detail.appointmentTypes.find((t: ToolResult) => t.appointmentType === "video-consult").price).toBe(first!.price);
    // The clinician's page has no tool that books: a person reviews first, and a visit paid when booked is paid on the payment step.
    const review = await jar.bridge(reviewOf(regular, first!.startTime, persona.homeCity));
    expect([(await jar.bridge(profile)).tools, review.kind, review.tools]).toEqual([with_("get_physician"), "review", with_("schedule_appointment")]);
    const payment = `/book/pay?quote=${quoteOn(review.text)}`;
    expect((await jar.bridge(payment)).tools).toEqual(with_("schedule_appointment"));
    const booked = await on(jar, payment, "schedule_appointment", { slotId: first!.slotId, location: persona.homeCity });
    expect(booked).toMatchObject({ reservationStatus: "ReservationConfirmed", physicianId: regular, startTime: first!.startTime, totalPrice: first!.price, paidAtBooking: first!.dueAtBooking });
    const id = booked.reservationId as string;
    expect((await jar.bridge(`/appointments/${id}/booked`)).tools).toEqual(with_("update_reservation", "cancel_reservation"));
    expect((await on(jar, "/appointments", "list_reservations")).reservations.map((r: ToolResult) => r.reservationId)).toEqual([id]);
    const moved = await on(jar, `/appointments/${id}`, "update_reservation", { reservationId: id, startTime: second!.startTime });
    const cancelled = await on(jar, `/appointments/${id}/cancel`, "cancel_reservation", { reservationId: id });
    expect([moved.reservation.startTime, cancelled.reservationStatus, cancelled.refund.price]).toEqual([second!.startTime, "ReservationCancelled", first!.price]);

    // The same calls from the front page of a workspace minted with common@1: the same appointment, charge and ledger lines.
    const { call } = await b.agent(COMMON, b.persona(persona.id));
    const there = await call("schedule_appointment", { slotId: first!.slotId, location: persona.homeCity });
    await call("update_reservation", { reservationId: there.reservationId, startTime: second!.startTime });
    await call("cancel_reservation", { reservationId: there.reservationId });
    const rowsOf = async (w: Workspace) => {
      const { chargeId: _c, ...appointment } = (await w.seen(`/api/v1/appointments/${id}?email=${persona.email}`)).body;
      return { appointment, charges: (await w.seen(`/api/v1/charges?email=${persona.email}`)).body.items!.map((c) => ({ amount: c.amount, refunded: c.refunded, method: c.method })) };
    };
    expect(await rowsOf(a)).toEqual(await rowsOf(b));
    // One estimate, one booking, one move, one cancellation through the pages' tools. Opening the review step estimated once more, as it does for a person: that one is the page's.
    const viaTools = (lines: string[]) => lines.filter((line) => line.endsWith("via webmcp"));
    expect(viaTools(await done(a, persona.email, true))).toEqual(await done(b, persona.email, true));
    expect((await done(a, persona.email, true)).filter((line) => !line.endsWith("via webmcp"))).toEqual([`read visit quote ok by ${persona.email} via page`]);
  });
});
