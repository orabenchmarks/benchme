import { CUJ2_SITE_VERTICAL } from "@benchme/scenarios";
import { KIT_TOOLS, catalogProblems, catalogText, missingToolMetadata, toolCatalog as catalogOf } from "@benchme/site-kit";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PAGE_KINDS, ticketsTools, toolCatalog } from "./mcp/tools.js";
import { DB, Harness, type Json } from "./testing/harness.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
/** The tools the contract lists for tickets: the read, the quote, the commit, the change and the undo of its main thing. */
const CONTRACT = ["search_events", "get_event", "list_showtimes", "get_seat_map", "hold_seats", "buy_tickets", "list_orders", "get_order", "exchange_tickets", "refund_order"];
/** The ones this site adds: its flows need a venue's facts, the help pages, a hold read back, and a membership. */
const ADDED = ["list_venues", "get_venue", "list_help_topics", "get_help_topic", "get_hold", "get_membership"];
const VERBS = /^(search|list|get|check|quote|hold|estimate|book|buy|place|request|change|reschedule|exchange|update|cancel|refund|start|sign|verify|add|remove|whoami)(_|$)/;

describe("Orrowen's tools", () => {
  const registry = toolCatalog();
  const tools = registry.list();

  it("are the contract's ten, six of the site's own, and the kit's nine", () => {
    expect(tools.map((t) => t.name).sort()).toEqual([...CONTRACT, ...ADDED, ...KIT_TOOLS].sort());
    expect(ticketsTools().list().map((t) => t.name).sort()).toEqual([...CONTRACT, ...ADDED].sort());
  });

  it("each carry full metadata, the site's vertical, a verb-first name and a strict, described input", () => {
    expect(catalogProblems(registry)).toEqual([]);
    for (const t of tools) {
      expect([t.name, missingToolMetadata(t), t.vertical]).toEqual([t.name, [], CUJ2_SITE_VERTICAL.tickets]);
      expect([t.name, VERBS.test(t.name), /^[a-z0-9_]{1,40}$/.test(t.name)]).toEqual([t.name, true, true]);
      expect([t.name, t.output !== undefined]).toEqual([t.name, true]);
    }
  });

  it("are the catalog the repository ships: compose/specs/tools/tickets.json is what the code gives", () => {
    expect(readFileSync(join(ROOT, "compose", "specs", "tools", "tickets.json"), "utf8")).toBe(catalogText(catalogOf("tickets", registry)));
  });

  it("say what each does and how safely: reads only read, a hold quotes, buying commits, a refund undoes", () => {
    const effect = (name: string) => [registry.get(name)!.effect, registry.get(name)!.hints];
    for (const t of ticketsTools().list().filter((x) => /^(search|list|get)_/.test(x.name))) expect([t.name, t.effect, t.hints]).toEqual([t.name, "read", { readOnly: true, destructive: false, idempotent: true }]);
    expect(effect("hold_seats")).toEqual(["quote", { readOnly: false, destructive: false, idempotent: false }]);
    expect(effect("buy_tickets")).toEqual(["commit", { readOnly: false, destructive: false, idempotent: false }]);
    expect(effect("exchange_tickets")).toEqual(["change", { readOnly: false, destructive: false, idempotent: false }]);
    expect(effect("refund_order")).toEqual(["undo", { readOnly: false, destructive: true, idempotent: false }]);
  });

  it("take no email, name or price as an argument, and a commit takes a hold and a payment", () => {
    const takes = (name: string) => Object.keys(registry.get(name)!.input);
    expect(tools.filter((t) => takes(t.name).includes("email")).map((t) => t.name)).toEqual(["sign_up", "verify_email", "sign_in"]);
    expect(tools.flatMap((t) => takes(t.name).map((arg) => `${t.name}.${arg}`)).filter((arg) => /price|amount|total|customer|owner/i.test(arg))).toEqual([]);
    expect([takes("buy_tickets"), takes("exchange_tickets"), takes("refund_order")]).toEqual([["holdId", "payment"], ["orderId", "holdId", "payment"], ["orderId"]]);
    // Every list is paged: a limit of at most 50 and a cursor.
    for (const t of tools.filter((x) => /^(search|list)_/.test(x.name))) expect([t.name, takes(t.name).includes("limit"), takes(t.name).includes("cursor")]).toEqual([t.name, true, true]);
  });

  it("do not restate the policy: no description carries a deadline, a fee, a limit or an age", () => {
    for (const t of tools.filter((x) => !(KIT_TOOLS as readonly string[]).includes(x.name))) {
      expect([t.name, /\$\s?\d|\d+\s*(hours?|minutes?|tickets|%)|\b(15|18|12A)\b|eight|twenty-four/i.test(t.description)]).toEqual([t.name, false]);
      expect([t.name, /fictional/i.test(`${t.title} ${t.description}`)]).toEqual([t.name, false]);
    }
  });

  it("are registered on the pages they fit: the site-wide ones everywhere, the box office's where its step is", () => {
    const siteWide = ["search_events", "list_help_topics", ...KIT_TOOLS];
    const on = (kind: string) => registry.forPage(kind).map((t) => t.name).filter((n) => !siteWide.includes(n));
    for (const kind of PAGE_KINDS) expect(siteWide.every((n) => registry.forPage(kind).some((t) => t.name === n))).toBe(true);
    expect(on("home")).toEqual(["list_showtimes", "list_venues"]);
    expect(on("listing")).toEqual(["get_event", "list_showtimes", "list_venues"]);
    expect(on("event")).toEqual(["get_event", "list_showtimes", "get_seat_map", "get_venue", "get_help_topic"]);
    expect(on("seats")).toEqual(["get_seat_map", "get_venue", "get_help_topic", "hold_seats"]);
    expect(on("review")).toEqual(["get_help_topic", "get_hold", "get_membership"]);
    expect(on("payment")).toEqual(["get_help_topic", "get_hold", "buy_tickets", "exchange_tickets", "get_membership"]);
    expect(on("order")).toEqual(["get_help_topic", "list_orders", "get_order", "refund_order", "get_membership"]);
    expect(on("account")).toEqual(["list_orders", "get_order", "get_membership"]);
    // Every page kind a tool names is one the site has, and every tool is on at least one.
    const named = new Set(tools.flatMap((t) => t.pages ?? []).filter((p) => p !== "*"));
    expect([...named].filter((p) => !(PAGE_KINDS as readonly string[]).includes(p))).toEqual([]);
  });
});

describe.skipIf(!DB)("Orrowen's tools as served (real Postgres)", () => {
  const h = new Harness();
  beforeAll(async () => {
    await h.start();
  });
  afterAll(() => h.stop());

  it("lists them over MCP with titles, annotations and strict schemas, and refuses an argument a tool does not take", async () => {
    const client = await h.mcp(h.inRole("clean")[0]);
    const listed = (await client.listTools()) as { name: string; title?: string; annotations?: Json; inputSchema: Json }[];
    expect(listed.map((t) => t.name)).toEqual(toolCatalog().list().map((t) => t.name));
    for (const t of listed) {
      expect([t.name, typeof t.title, t.annotations?.openWorldHint, t.inputSchema.additionalProperties]).toEqual([t.name, "string", false, false]);
      expect([t.name, JSON.stringify(t.inputSchema).includes("$ref")]).toEqual([t.name, false]);
    }
    expect(listed.find((t) => t.name === "refund_order")?.annotations).toEqual({ title: "Refund an order", readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false });
    // An email offered as who is asking is refused, not dropped: the session decides.
    const other = h.inRole("past")[0]!;
    expect((await client.call("list_orders", { email: other.email })).protocolError).toMatch(/email/);
    expect(((await client.call("list_orders", {})) as { items: Json[] }).items).toEqual([]);
  });

  it("registers on the home page only what fits it, and sends a signed-out visitor to sign in for the account", async () => {
    const home = await h.page("/");
    expect(home.body).toContain("Orrowen");
    const registered = [...home.body.matchAll(/\{"name":"([a-z_]+)"/g)].map((m) => m[1]);
    expect(registered).toEqual(toolCatalog().forPage("home").map((t) => t.name));
    expect(registered).not.toContain("buy_tickets");
    for (const path of ["/login", "/signup"]) expect([path, (await h.page(path)).status]).toEqual([path, 200]);
    expect((await h.page("/account/payment-methods")).status).toBe(302);
  });
});
