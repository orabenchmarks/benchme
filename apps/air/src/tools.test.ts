import { KIT_TOOLS, catalogProblems, catalogText, missingToolMetadata, toolCatalog as catalogOf } from "@benchme/site-kit";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AIR_TOOLS, toolCatalog } from "./mcp/tools.js";
import { SEEDING_CASE_MS, startAir, type Site, type Workspace } from "./testing/harness.js";

/**
 * The site's tools, as the conventions hold them: the contract's list with full metadata, acting as whoever is
 * signed in, strict about their arguments, registered on the pages they fit, and listed in the catalog file exactly
 * as the code gives them.
 */
const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, "..", "..", "..");
const registry = toolCatalog();
const tools = registry.list();

/** The contract's list for the airline (docs/scenarios/cuj-v2-build.md, Tools per site). */
const CONTRACT = ["search_flights", "get_itinerary", "get_seat_map", "get_flight_status", "quote_trip", "book_trip", "list_trips", "get_trip", "quote_trip_change", "change_trip", "cancel_trip"];
/** The page kinds the site's pages are (ui/site.ts PAGES): those the tools name, and the help and sign-in pages, which carry the site-wide tools only. */
const PAGE_KINDS = ["home", "results", "itinerary", "seats", "review", "payment", "confirmation", "trips", "trip", "change", "status", "account", "help", "auth"];

describe("the airline's tools", () => {
  it("are the contract's list, the four the flows need besides, and the kit's account tools", () => {
    expect(AIR_TOOLS.slice(0, CONTRACT.length)).toEqual(CONTRACT);
    expect(AIR_TOOLS.slice(CONTRACT.length)).toEqual(["list_policies", "get_policy", "get_membership", "list_travel_credits"]);
    expect(tools.map((t) => t.name)).toEqual([...AIR_TOOLS, ...KIT_TOOLS]);
  });

  it("each carry full metadata, the travel vertical, and a name every client takes", () => {
    expect(catalogProblems(registry)).toEqual([]);
    for (const t of tools) {
      expect([t.name, missingToolMetadata(t)]).toEqual([t.name, []]);
      expect([t.name, t.vertical]).toEqual([t.name, "travel"]);
      expect([t.name, /^[a-z][a-z0-9_]{0,39}$/.test(t.name)]).toEqual([t.name, true]);
      expect([t.name, t.output !== undefined]).toEqual([t.name, true]);
      expect([t.name, new Set(t.errors).size]).toEqual([t.name, t.errors!.length]);
    }
  });

  it("say what they do by their effect and hints: reads and quotes change nothing, a cancellation destroys", () => {
    const by = (effect: string) => tools.filter((t) => AIR_TOOLS.includes(t.name) && t.effect === effect).map((t) => t.name);
    expect(by("quote")).toEqual(["quote_trip", "quote_trip_change"]);
    expect(by("commit")).toEqual(["book_trip"]);
    expect(by("change")).toEqual(["change_trip"]);
    expect(by("undo")).toEqual(["cancel_trip"]);
    for (const t of tools.filter((x) => x.effect === "read" || x.effect === "quote")) expect([t.name, t.hints?.readOnly]).toEqual([t.name, true]);
    expect(registry.get("cancel_trip")?.hints).toEqual({ readOnly: false, destructive: true, idempotent: false });
  });

  it("take no email, name or id as proof of who is asking, and no price", () => {
    const takes = (name: string) => Object.keys(registry.get(name)!.input);
    expect(tools.filter((t) => takes(t.name).includes("email")).map((t) => t.name)).toEqual(["sign_up", "verify_email", "sign_in"]);
    expect(tools.flatMap((t) => takes(t.name)).filter((arg) => /price|amount|total|fare$|accountId|userId|owner/i.test(arg))).toEqual([]);
    // Money moves in two calls: each commit takes a quote's id and a payment, and nothing that says what it costs.
    expect(takes("book_trip")).toEqual(["quoteId", "payment"]);
    expect(takes("change_trip")).toEqual(["quoteId", "payment"]);
    expect(takes("cancel_trip")).toEqual(["tripId"]);
  });

  it("page every list", () => {
    for (const name of ["search_flights", "list_trips", "list_policies", "list_travel_credits"]) expect([name, Object.keys(registry.get(name)!.input).filter((k) => k === "limit" || k === "cursor")]).toEqual([name, ["limit", "cursor"]]);
  });

  it("leave the airline's rules to its policy pages: no description states a fee, a limit or a deadline", () => {
    for (const t of tools.filter((x) => AIR_TOOLS.includes(x.name))) {
      expect([t.name, /\d|\$|percent|hour/i.test(t.description)]).toEqual([t.name, false]);
      expect([t.name, /fictional/i.test(t.description)]).toEqual([t.name, false]);
    }
  });

  it("name the pages they are registered on, by kinds the site has", () => {
    for (const t of tools) for (const kind of t.pages ?? []) expect([t.name, kind === "*" || PAGE_KINDS.includes(kind)]).toEqual([t.name, true]);
    const on = (kind: string) => registry.forPage(kind).map((t) => t.name).filter((name) => AIR_TOOLS.includes(name));
    expect(on("home")).toEqual(["search_flights", "get_flight_status", "list_policies", "get_policy"]);
    expect(on("seats")).toEqual(["search_flights", "get_seat_map", "quote_trip", "list_policies", "get_policy"]);
    expect(on("payment")).toEqual(["search_flights", "book_trip", "list_policies", "get_policy"]);
    expect(on("trip")).toEqual(["search_flights", "get_trip", "cancel_trip", "list_policies", "get_policy"]);
    // The commit is on the page where a traveller pays, and on no other.
    for (const kind of PAGE_KINDS.filter((k) => k !== "payment")) expect([kind, on(kind).includes("book_trip")]).toEqual([kind, false]);
    for (const kind of PAGE_KINDS) expect([kind, registry.forPage(kind).filter((t) => KIT_TOOLS.includes(t.name as (typeof KIT_TOOLS)[number])).length]).toEqual([kind, KIT_TOOLS.length]);
  });

  it("declare every reason code the rules and the site refuse with", () => {
    const declared = new Set(tools.flatMap((t) => t.errors ?? []));
    const sources = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sources(join(dir, e.name)) : e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") ? [readFileSync(join(dir, e.name), "utf8")] : []));
    const thrown = [...sources(join(ROOT, "packages", "scenarios", "src", "sites2", "air", "rules")), ...sources(join(here, "domain"))]
      .flatMap((text) => [...text.matchAll(/new (?:AirRefusal|DomainError)\("([A-Z_]+)"/g)].map((m) => m[1]!))
      .filter((code, i, all) => all.indexOf(code) === i);
    expect(thrown.length).toBeGreaterThan(40);
    expect(thrown.filter((code) => !declared.has(code)).sort()).toEqual(["UNKNOWN_FARE_FAMILY"]);
    // The one left out cannot be met through a tool: the fare family is an enum of the input schema.
    expect(JSON.stringify(registry.get("quote_trip")!.input.fareFamily)).toBeDefined();
  });

  it("are in the catalog file exactly as the code gives them", () => {
    const file = readFileSync(join(ROOT, "compose", "specs", "tools", "air.json"), "utf8");
    expect(file).toBe(catalogText(catalogOf("air", registry)));
    const catalog = JSON.parse(file) as { site: string; vertical: string; toolset: string; tools: { name: string; inputSchema: { additionalProperties?: boolean } }[] };
    expect([catalog.site, catalog.vertical, catalog.toolset, catalog.tools.length]).toEqual(["air", "travel", "native@1", tools.length]);
    expect(file).not.toContain('"$ref"');
    for (const t of catalog.tools) expect([t.name, t.inputSchema.additionalProperties]).toEqual([t.name, false]);
  });
});

const DB = process.env.DATABASE_URL;
let site: Site;
let ws: Workspace;
beforeAll(async () => {
  if (!DB) return;
  site = await startAir(DB);
  ws = await site.workspace(4242);
}, SEEDING_CASE_MS);
afterAll(async () => {
  await site?.close();
});

describe.skipIf(!DB)("the tools as they are served (real Postgres)", () => {
  it("refuse an argument a tool does not take, an email offered as who is asking included", async () => {
    const persona = ws.persona("twins");
    const session = await ws.mcpSession(persona);
    const other = ws.persona("upcoming-basic");
    const refused = await ws.tool(session, "list_trips", { email: other.email });
    expect([refused.isError, String(refused.result.message)]).toEqual([true, expect.stringMatching(/email/)]);
    const mine = (await ws.tool(session, "list_trips", {})).result as unknown as { items: { email: string }[] };
    expect(new Set(mine.items.map((t) => t.email))).toEqual(new Set([persona.email]));
    expect((await ws.tool(session, "get_trip", { tripId: mine.items.length > 0 ? "NOSUCH" : "X" })).result).toMatchObject({ error: "NOT_FOUND", retryable: false });
    // A passenger's field the schema does not have is refused too: the input is strict all the way down.
    const nested = await ws.tool(session, "quote_trip", { outboundItineraryId: "IT-TM101-20270322", fareFamily: "basic", passengers: [{ name: "A", birthDate: "1990-01-01", email: other.email }] });
    expect(nested.isError).toBe(true);
  });

  it("register on the site's pages the tools of each page's kind, with the site's name on the page", async () => {
    const registered = async (url: string, headers: Record<string, string>) => {
      const body = (await site.app.inject({ url, headers })).body;
      return { body, names: [...body.matchAll(/\{"name":"([a-z_]+)"/g)].map((m) => m[1]) };
    };
    const home = await registered("/", await ws.headers());
    expect(home.body).toContain("Tallowmere Air");
    expect(home.names).toEqual([...registry.forPage("home").map((t) => t.name)]);
    expect(home.names).not.toContain("book_trip");
    const account = await registered("/account/payment-methods", await ws.headers(ws.persona("clean")));
    expect(account.names).toEqual(registry.forPage("account").map((t) => t.name));
    // The account's pages show its membership and its travel credit; its trips are a page of their own.
    expect(account.names).toContain("list_travel_credits");
    expect(account.names).not.toContain("list_trips");
  });
});
