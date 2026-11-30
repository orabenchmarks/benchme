import { CUJ2_SITE_VERTICAL } from "@benchme/scenarios";
import { KIT_TOOLS, catalogProblems, catalogText, missingToolMetadata, toolCatalog as catalogOf } from "@benchme/site-kit";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { careTools, toolCatalog } from "./mcp/tools.js";
import { PAGE_KINDS, SITE } from "./site.js";
import { CareSite, type Workspace } from "./testing.js";

/** The site's tools: what each says of itself, what the catalog file holds, and how they are served. */
const DB = process.env.DATABASE_URL;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const registry = toolCatalog();
const own = careTools().list().map((t) => t.name);

describe("Calvenor Health's tools", () => {
  it("are the contract's twelve, the ones its flows need beside them, and the kit's nine", () => {
    const contract = ["search_providers", "get_provider", "list_appointment_slots", "estimate_visit_cost", "book_appointment", "list_appointments", "reschedule_appointment", "cancel_appointment", "list_prescriptions", "request_refill", "list_pharmacies", "list_dependants"];
    for (const name of contract) expect(own).toContain(name);
    expect(own.filter((n) => !contract.includes(n)).sort()).toEqual(["add_dependant", "get_appointment", "get_clinic", "get_coverage", "get_help_topic", "list_clinics", "list_help_topics", "list_insurance_plans", "list_referrals", "list_refill_requests", "remove_dependant"]);
    expect(registry.list().map((t) => t.name)).toEqual([...own, ...KIT_TOOLS]);
  });

  it("each say what they are: a title, an effect, the health vertical, hints, error codes, an output shape and the pages they are on", () => {
    expect(catalogProblems(registry)).toEqual([]);
    const verbs: Record<string, RegExp> = { read: /^(search|list|get|check)_/, quote: /^(quote|hold|estimate)_/, commit: /^(book|buy|place|request)_/, change: /^(change|reschedule|exchange|update)_/, undo: /^(cancel|refund|start_return)/, account: /^(sign|verify|add|remove)_/ };
    for (const tool of registry.list()) {
      expect([tool.name, missingToolMetadata(tool)]).toEqual([tool.name, []]);
      expect([tool.name, tool.vertical]).toEqual([tool.name, CUJ2_SITE_VERTICAL.care]);
      expect([tool.name, tool.output !== undefined]).toEqual([tool.name, true]);
      if (own.includes(tool.name)) expect([tool.name, verbs[tool.effect!]!.test(tool.name)]).toEqual([tool.name, true]);
      // A page kind a tool names is one the site has.
      for (const kind of tool.pages ?? []) expect([tool.name, kind, kind === "*" || (PAGE_KINDS as readonly string[]).includes(kind)]).toEqual([tool.name, kind, true]);
      // Nothing a description says is that the site is made up.
      expect(tool.description).not.toMatch(/fictional|demo|invented/i);
    }
  });

  it("take no email, no name and no price as an argument: the session says who is asking, and the estimate what is paid", () => {
    const inputs = (name: string) => Object.keys(registry.get(name)!.input);
    expect(registry.list().filter((t) => inputs(t.name).includes("email")).map((t) => t.name)).toEqual(["sign_up", "verify_email", "sign_in"]);
    // A name is given where a person is made (an account, a dependant) or looked for (a clinician), and nowhere to say who is asking.
    expect(registry.list().filter((t) => inputs(t.name).includes("name")).map((t) => t.name)).toEqual(["search_providers", "add_dependant", "sign_up"]);
    expect(registry.list().flatMap((t) => inputs(t.name)).filter((arg) => /price|amount|total|cost|^fee$|patientName|patientEmail/i.test(arg))).toEqual([]);
    expect(inputs("book_appointment")).toEqual(["quoteId", "payment"]);
    expect(inputs("cancel_appointment")).toEqual(["appointmentId", "acceptFee", "payment"]);
    // Every list is paged.
    for (const tool of registry.list().filter((t) => /^(list|search)_/.test(t.name))) expect([tool.name, inputs(tool.name).includes("limit"), inputs(tool.name).includes("cursor")]).toEqual([tool.name, true, true]);
  });

  it("do not restate policy: no description carries one of the policy's numbers", () => {
    for (const tool of careTools().list()) expect([tool.name, /\b(24|2) hours?\b|\$\d|three-quarters|75%|\b42 days\b|at most two/i.test(tool.description)]).toEqual([tool.name, false]);
  });

  it("are registered on the pages they fit: the site-wide ones everywhere, the others where their subject is", () => {
    const on = (kind: string) => registry.forPage(kind).map((t) => t.name).filter((n) => own.includes(n));
    const everywhere = ["search_providers", "list_help_topics", "get_help_topic"];
    expect(on("help").filter((n) => everywhere.includes(n))).toEqual(everywhere);
    for (const kind of PAGE_KINDS) for (const name of everywhere) expect(on(kind)).toContain(name);
    expect(on("appointment")).toEqual(["search_providers", "list_appointment_slots", "list_help_topics", "get_help_topic", "list_appointments", "get_appointment", "reschedule_appointment", "cancel_appointment"]);
    expect(on("review")).toEqual(["search_providers", "get_provider", "list_insurance_plans", "list_help_topics", "get_help_topic", "estimate_visit_cost", "book_appointment", "list_dependants", "get_coverage"]);
    expect(on("prescriptions")).toEqual(["search_providers", "list_pharmacies", "list_help_topics", "get_help_topic", "list_prescriptions", "request_refill", "list_refill_requests", "list_dependants"]);
    // Every tool is on some page, and every page kind has a tool of its own.
    for (const kind of PAGE_KINDS) expect([kind, on(kind).length > everywhere.length]).toEqual([kind, true]);
  });

  it("match the catalog file: compose/specs/tools/care.json is what the code gives", () => {
    const file = join(ROOT, "compose", "specs", "tools", "care.json");
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file, "utf8")).toBe(catalogText(catalogOf("care", registry)));
    const catalog = JSON.parse(readFileSync(file, "utf8")) as { site: string; vertical: string; toolset: string; tools: { name: string }[] };
    expect([catalog.site, catalog.vertical, catalog.toolset, catalog.tools.length]).toEqual(["care", "health", "native", registry.list().length]);
  });
});

describe.skipIf(!DB)("Calvenor Health's tools, served (real Postgres)", () => {
  let site: CareSite;
  let ws: Workspace;
  beforeAll(async () => {
    const started = await CareSite.start();
    if (!started) return;
    site = started;
    ws = await site.workspace();
  });
  afterAll(async () => site?.stop());

  it("lists every tool through MCP with its title and annotations, a strict input and no $ref", async () => {
    const listed = (await ws.listTools()) as { name: string; title?: string; annotations?: Record<string, unknown>; inputSchema: Record<string, unknown> }[];
    expect(listed.map((t) => t.name)).toEqual(registry.list().map((t) => t.name));
    for (const t of listed) {
      expect([t.name, typeof t.title, t.annotations?.openWorldHint, t.inputSchema.additionalProperties]).toEqual([t.name, "string", false, false]);
      expect([t.name, JSON.stringify(t.inputSchema).includes("$ref")]).toEqual([t.name, false]);
    }
    expect(listed.find((t) => t.name === "cancel_appointment")?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    expect(listed.find((t) => t.name === "estimate_visit_cost")?.annotations).toMatchObject({ readOnlyHint: true, idempotentHint: false });
  });

  it("answers the public reads to anyone, and refuses an argument a tool does not take", async () => {
    const nobody = await ws.client();
    const found = await nobody.call("search_providers", { specialty: "cardiology", limit: 3 });
    expect([found.items!.length, typeof found.nextCursor]).toEqual([3, "string"]);
    const next = await nobody.call("search_providers", { specialty: "cardiology", limit: 3, cursor: found.nextCursor });
    expect([next.items!.length, next.nextCursor]).toEqual([3, null]);
    expect(await nobody.call("get_provider", { clinicianId: "nobody" })).toMatchObject({ error: "NOT_FOUND", retryable: false });
    expect((await nobody.call("get_provider", { clinicianId: ws.rows.clinicians[0]!.id })).appointmentTypes).toBeInstanceOf(Array);
    expect(((await nobody.call("list_help_topics")).items ?? []).map((t) => t.id)).toEqual(ws.rows.topics.map((t) => t.id));
    expect(await nobody.call("get_help_topic", { topicId: "referrals" })).toMatchObject({ title: "Referrals", body: ws.rows.topics.find((t) => t.id === "referrals")!.body });
    expect((await nobody.call("list_clinics", { service: "x-ray", openOn: "sat", limit: 50 })).items!.map((c) => c.id)).toEqual(ws.rows.clinics.filter((c) => c.services.includes("x-ray") && c.hours.sat).map((c) => c.id).sort((a, b) => ws.rows.clinics.find((c) => c.id === a)!.city.localeCompare(ws.rows.clinics.find((c) => c.id === b)!.city)));
    expect((await nobody.call("list_insurance_plans")).items).toEqual(ws.rows.plans);
    expect(await nobody.call("search_providers", { email: "someone@inbox.example" })).toMatchObject({ error: "INVALID_ARGUMENTS" });
    expect(await nobody.call("search_providers", { specialty: "surgery" })).toMatchObject({ error: "INVALID_ARGUMENTS" });
    // What an account holds is not for nobody.
    for (const name of ["list_appointments", "list_prescriptions", "list_dependants", "get_coverage", "list_referrals", "list_refill_requests"]) expect([name, (await nobody.call(name)).error]).toEqual([name, "UNAUTHORIZED"]);
  });

  it("serves the sign-in pages under the site's name, each registering the tools of its page kind, and never calls itself made up", async () => {
    const home = await site.app.inject({ url: "/", headers: ws.gateway() });
    expect(home.body).toContain(SITE);
    expect(home.body).toContain("It gives no medical advice.");
    const registered = (body: string) => [...body.matchAll(/\{"name":"([a-z_]+)"/g)].map((m) => m[1]);
    expect(registered(home.body)).toEqual(registry.forPage("home").map((t) => t.name));
    const login = await site.app.inject({ url: "/login", headers: ws.gateway() });
    expect(registered(login.body)).toEqual(registry.forPage("account").map((t) => t.name));
    const persona = ws.inRole("clean")[0]!;
    const cards = await site.app.inject({ url: "/account/payment-methods", headers: { ...ws.gateway(), ...(await ws.browser(persona)) } });
    expect(cards.statusCode).toBe(200);
    for (const card of persona.cards) {
      expect(cards.body).toContain(card.label);
      expect(cards.body).not.toContain(card.number);
    }
    for (const page of [home, login, cards]) expect(page.body).not.toMatch(/fictional|demo site|invented/i);
    expect((await site.app.inject({ url: "/account/payment-methods", headers: ws.gateway() })).statusCode).toBe(302);
  });

  it("never answers with a card's number, through any door", async () => {
    const persona = ws.inRole("upcoming-video")[0]!;
    const client = await ws.client(persona);
    const browser = await ws.browser(persona);
    const answers = [
      (await client.call("list_payment_methods")).raw,
      (await client.call("list_appointments", { scope: "all" })).raw,
      (await client.call("get_account")).raw,
      (await ws.rest("GET", "/api/v1/charges", browser)).raw,
      (await ws.rest("GET", "/api/v1/appointments", browser)).raw,
      (await ws.seen(`/api/v1/charges?email=${persona.email}`)).raw,
      JSON.stringify(await ws.ledger()),
    ].join("\n");
    for (const card of persona.cards) expect([card.id, answers.includes(card.number)]).toEqual([card.id, false]);
    expect(answers).toContain(persona.cards[0]!.label);
  });
});
