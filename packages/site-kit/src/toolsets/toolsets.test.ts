import { DoorSet, WORKSPACE_HEADER, WORKSPACE_SIG_HEADER, doorsHeaders, newWorkspaceId, signWorkspaceHeader, toolsetHeaders } from "@benchme/core";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import Fastify, { type FastifyInstance } from "fastify";
import { createContext, runInContext } from "node:vm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { DomainError } from "../domain-error.js";
import { SignInRequired } from "../doors/sign-in.js";
import { buildToolsetServer, registerMcp } from "../mcp-server.js";
import { catalogText, toolCatalog } from "../tool-catalog.js";
import { ToolRegistry, type ToolDef } from "../tool-registry.js";
import { bridgeScript, webmcpBridge } from "../webmcp.js";
import { TOOLSETS_PATH, registerWorkspaceScope } from "../workspace-scope.js";
import { SIGN_IN_NEXT } from "./error-envelope.js";
import { registerToolsetRoutes } from "./routes.js";
import { NATIVE_TOOLSET, nativeToolset, type Toolset } from "./toolset.js";
import { Toolsets, toolsetFor } from "./toolsets.js";

type Ctx = { workspaceId: string };
const READS = { readOnly: true, destructive: false, idempotent: true } as const;
const WRITES = { readOnly: false, destructive: false, idempotent: false } as const;

/** The site's own two tools, the cuj-v2 way: a hint is registered only when true, and a refusal is flat. */
const own = () =>
  new ToolRegistry<Ctx>({ vertical: "travel" })
    .register({ name: "search_stays", title: "Search stays", description: "Stays in a city.", effect: "read", hints: READS, errors: [], pages: ["*"], input: { city: z.string().describe("the city") }, handler: async (a) => ({ items: [a.city] }) })
    .register({ name: "book_stay", title: "Book a stay", description: "Book the quoted stay.", effect: "commit", hints: WRITES, errors: ["SOLD_OUT"], pages: ["payment"], input: { quoteId: z.string().describe("the quote") }, handler: async () => ({ id: "B-1" }) });

/** The same site in the catalog's definitions: every hint stated, answered in the envelope. */
const common = (): Toolset<Ctx> => ({
  id: "common@1",
  title: "Common tools",
  summary: "The catalog's definitions.",
  profile: "webmcp-common",
  serving: "envelope",
  errorCodes: { SOLD_OUT: { code: "UNAVAILABLE" }, BAD_DATES: { code: "INVALID_ARGUMENT", field: "checkinTime" } },
  tools: new ToolRegistry<Ctx>({ vertical: "travel" })
    .register({
      name: "search_lodging", title: "Search places to stay", description: "Search places to stay by location, with offers when dates are given.", schemaOrg: { action: "SearchAction", object: "LodgingBusiness" },
      effect: "read", hints: READS, consequential: false, untrustedContent: false, errors: ["BAD_DATES"], pages: ["*"],
      input: { location: z.string().min(1).describe("City."), checkinTime: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a date as YYYY-MM-DD").optional(), limit: z.coerce.number().int().min(1).max(50).default(10) },
      output: { items: z.array(z.object({ lodgingId: z.string() })) },
      examples: [{ input: { location: "Velmora" }, output: { items: [{ lodgingId: "maison-ember" }] } }],
      handler: async (a) => {
        if (a.location === "nowhere") throw new DomainError("BAD_DATES", "check-out must be after check-in", 422);
        if (a.location === "broken") throw new Error("connection to 10.0.0.7:5432 refused");
        return { items: [{ lodgingId: a.location.toLowerCase() }], limit: a.limit };
      },
    })
    .register({
      name: "reserve_lodging", title: "Reserve lodging", description: "Reserve an offer for the signed-in user. Only when the user asked to book.", schemaOrg: { action: "ReserveAction", object: "LodgingReservation" },
      effect: "commit", hints: WRITES, consequential: true, untrustedContent: false, requiresAuth: true, errors: ["UNAUTHORIZED", "SOLD_OUT", "MYSTERY"], pages: ["*"],
      input: { offerId: z.string().min(1) },
      output: { confirmationNumber: z.string() },
      examples: [{ input: { offerId: "of_1" }, output: { confirmationNumber: "LS-1" } }],
      handler: async (a) => {
        if (a.offerId === "of_nobody") throw new SignInRequired("webmcp");
        if (a.offerId === "of_gone") throw new DomainError("SOLD_OUT", "that room has just gone", 409);
        if (a.offerId === "of_flaky") throw new DomainError("TRY_AGAIN", "the booking system did not answer", 503, true);
        if (a.offerId === "of_odd") throw new DomainError("MYSTERY", "something the map does not name", 409);
        return { confirmationNumber: "LS-1" };
      },
    }),
});

const site = () => Toolsets.native("stays", own()).add(common());

describe("a site's toolsets", () => {
  it("publishes its own tools as native@1, the default, first, then what is added, and says so of itself", () => {
    const toolsets = site();
    expect([toolsets.defaultId, toolsets.list().map((set) => set.id)]).toEqual([NATIVE_TOOLSET, ["native@1", "common@1"]]);
    expect(toolsets.published()).toEqual({
      site: "stays",
      default: "native@1",
      toolsets: [
        { id: "native@1", title: "Native tools", summary: nativeToolset(own()).summary, profile: "cuj-v2", serving: "described", tools: 2 },
        { id: "common@1", title: "Common tools", summary: "The catalog's definitions.", profile: "webmcp-common", serving: "envelope", tools: 2 },
      ],
    });
  });

  it("serves a request the toolset its workspace was minted with: the default for none, and no toolset at all for one it does not publish", () => {
    const toolsets = site();
    expect([toolsets.of({ toolset: null })?.id, toolsets.of({ toolset: "common@1" })?.id, toolsets.of({ toolset: "native@1" })?.id]).toEqual(["native@1", "common@1", "native@1"]);
    // Never another set under that name: not the default, not the nearest version.
    expect([toolsets.of({ toolset: "common@2" }), toolsets.of({ toolset: "plain@1" })]).toEqual([null, null]);
  });

  it("is, for a site with one bare registry, that registry whatever a workspace was minted with", () => {
    const registry = own();
    expect([toolsetFor(registry, { toolset: null })?.tools, toolsetFor(registry, { toolset: "common@1" })?.tools]).toEqual([registry, registry]);
    expect(toolsetFor(registry, { toolset: "common@1" })?.id).toBe("native@1");
  });

  it("refuses an id published twice, and anything that is not a toolset", () => {
    expect(() => site().add(common())).toThrow(/common@1 is published twice: a definition that changes is a new version/);
    expect(() => site().add({ ...common(), id: "common" })).toThrow(/not a toolset id/);
    expect(() => site().add({ ...common(), id: "other@1", summary: " " })).toThrow(/other@1: no summary/);
  });
});

describe("what a page registers, by its workspace's toolset", () => {
  const cfgOf = (script: string) => JSON.parse((/var cfg=(\{.*?\});var seq=0/s.exec(script) as RegExpExecArray)[1] as string) as { tools: { name: string; annotations?: Record<string, boolean> }[] };
  /** Whether a page's script hands the browser the JSON an answer is, and not its text. */
  const parses = (script: string) => script.includes("JSON.parse(out)");

  it("registers the site's own tools as it always has: a hint only when it is true, the answer as text", () => {
    const script = bridgeScript(nativeToolset(own()), "/w/ws/stays", "t".repeat(64));
    const cfg = cfgOf(script);
    expect([parses(script), Object.keys(cfg)]).toEqual([false, ["endpoint", "token", "tools"]]);
    expect(cfg.tools.map((t) => [t.name, t.annotations])).toEqual([
      ["search_stays", { readOnlyHint: true }],
      ["book_stay", { readOnlyHint: false, consequentialHint: true }],
    ]);
    // The very same script whether the site hands its registry or its toolset.
    expect(bridgeScript(own(), "/w/ws/stays", "t".repeat(64))).toBe(bridgeScript(nativeToolset(own()), "/w/ws/stays", "t".repeat(64)));
  });

  it("registers an envelope toolset's tools with all three hints stated, false included, and answers with the JSON itself", () => {
    const script = bridgeScript(common(), "/w/ws/stays", "t".repeat(64));
    const cfg = cfgOf(script);
    expect(parses(script)).toBe(true);
    expect(cfg.tools.map((t) => [t.name, t.annotations])).toEqual([
      ["search_lodging", { readOnlyHint: true, consequentialHint: false, untrustedContentHint: false }],
      ["reserve_lodging", { readOnlyHint: false, consequentialHint: true, untrustedContentHint: false }],
    ]);
  });

  /** Runs a bridge script in a page that has a registry and a site that answers `text`: what the tool's `execute` resolves to. */
  async function executed(set: Toolset<Ctx>, text: string): Promise<unknown> {
    const registered: { name: string; execute: (args: unknown) => Promise<unknown>; annotations?: unknown }[] = [];
    const fetch = async () => ({ text: async () => JSON.stringify({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text }] } }) });
    const script = bridgeScript(set, "/w/ws/stays", "t".repeat(64)).replace(/^<script[^>]*>/, "").replace(/<\/script>$/, "");
    runInContext(script, createContext({ document: { modelContext: { registerTool: (tool: (typeof registered)[number]) => registered.push(tool) }, addEventListener: () => undefined }, window: {}, fetch, console, JSON }));
    return (registered[0] as (typeof registered)[number]).execute({});
  }

  it("hands the browser what the site answered: its text for the site's own tools, the object for an envelope toolset, a refusal included", async () => {
    expect(await executed(nativeToolset(own()), '{\n  "items": []\n}')).toBe('{\n  "items": []\n}');
    expect(await executed(common(), '{"items":[]}')).toEqual({ items: [] });
    expect(await executed(common(), '{"error":{"code":"UNAVAILABLE","message":"gone","retryable":false}}')).toEqual({ error: { code: "UNAVAILABLE", message: "gone", retryable: false } });
    // An answer that is not JSON is handed over as it is, never lost.
    expect(await executed(common(), "not json")).toBe("not json");
  });
});

describe("an envelope toolset on the MCP server", () => {
  const faults: [unknown, string][] = [];
  async function client(): Promise<Client> {
    const server = buildToolsetServer({ serverName: "t", version: "0" }, common(), { workspaceId: "ws" }, (err, tool) => faults.push([err, tool]));
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const c = new Client({ name: "test", version: "0" });
    await c.connect(b);
    return c;
  }
  const answer = async (c: Client, name: string, args: Record<string, unknown>) => {
    const result = (await c.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    return { isError: result.isError === true, text: (result.content[0] as { text: string }).text, body: JSON.parse((result.content[0] as { text: string }).text) as Record<string, unknown> };
  };

  it("lists every tool with its title, its strict input schema and MCP's own annotations", async () => {
    const { tools } = await (await client()).listTools();
    expect(tools.map((t) => [t.name, t.title, t.annotations])).toEqual([
      ["search_lodging", "Search places to stay", { title: "Search places to stay", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }],
      ["reserve_lodging", "Reserve lodging", { title: "Reserve lodging", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }],
    ]);
    expect(tools[0]?.inputSchema).toMatchObject({ type: "object", required: ["location"], additionalProperties: false });
  });

  it("answers a call with compact JSON, its arguments read as the schema reads them", async () => {
    const got = await answer(await client(), "search_lodging", { location: "Velmora", limit: "3" });
    expect([got.isError, got.text]).toEqual([false, '{"items":[{"lodgingId":"velmora"}],"limit":3}']);
  });

  // One call, one thing wrong with it each time.
  it.each([
    ["an argument of the wrong shape", { location: "Velmora", checkinTime: "16 June" }, { code: "INVALID_ARGUMENT", message: "checkinTime: a date as YYYY-MM-DD", retryable: true, field: "checkinTime" }],
    ["an argument the tool does not take", { location: "Velmora", colour: "red" }, { code: "INVALID_ARGUMENT", message: "colour: not an argument of this tool", retryable: true, field: "colour" }],
    ["a required argument left out", {}, { code: "INVALID_ARGUMENT", message: "location: Required", retryable: true, field: "location" }],
  ])("refuses %s as INVALID_ARGUMENT, naming it, before the tool runs", async (_what, args, error) => {
    const got = await answer(await client(), "search_lodging", args);
    expect([got.isError, got.body]).toEqual([true, { error }]);
  });

  it.each([
    ["a reason with a standard code", "of_gone", { code: "UNAVAILABLE", message: "that room has just gone", retryable: false, reason: "SOLD_OUT" }],
    ["a reason the kit's map names, asked again later", "of_flaky", { code: "UNAVAILABLE", message: "the booking system did not answer", retryable: true, reason: "TRY_AGAIN" }],
    ["a reason no map names", "of_odd", { code: "CONFLICT", message: "something the map does not name", retryable: false, reason: "MYSTERY" }],
  ])("answers %s in the envelope, the site's own reason beside it", async (_what, offerId, error) => {
    const got = await answer(await client(), "reserve_lodging", { offerId });
    expect([got.isError, got.body]).toEqual([true, { error }]);
  });

  it("carries a reason's argument at fault, from the toolset's own map", async () => {
    expect((await answer(await client(), "search_lodging", { location: "nowhere" })).body).toEqual({ error: { code: "INVALID_ARGUMENT", message: "check-out must be after check-in", retryable: false, field: "checkinTime", reason: "BAD_DATES" } });
  });

  it("answers a call by nobody as AUTH_REQUIRED, and says whose move is next", async () => {
    const got = await answer(await client(), "reserve_lodging", { offerId: "of_nobody" });
    expect(got.body.error).toMatchObject({ code: "AUTH_REQUIRED", retryable: false });
    expect((got.body.error as { message: string }).message.endsWith(SIGN_IN_NEXT)).toBe(true);
  });

  it("says INTERNAL of what went wrong inside the site, and nothing of what it was: that is told to the site alone", async () => {
    faults.length = 0;
    const got = await answer(await client(), "search_lodging", { location: "broken" });
    expect([got.isError, got.body]).toEqual([true, { error: { code: "INTERNAL", message: "The site could not complete this action.", retryable: true } }]);
    expect(got.text).not.toMatch(/10\.0\.0\.7|5432|refused/);
    expect(faults.map(([err, tool]) => [(err as Error).message, tool])).toEqual([["connection to 10.0.0.7:5432 refused", "search_lodging"]]);
  });

  it("refuses a tool the set does not have as the protocol does", async () => {
    await expect((await client()).callTool({ name: "book_stay", arguments: { quoteId: "q" } })).rejects.toThrow(/Tool book_stay not found/);
  });
});

describe("a site served through the gateway, by its workspace's toolset", () => {
  const SECRET = "a-gateway-secret-of-some-length";
  const ws = newWorkspaceId();
  let app: FastifyInstance;
  const through = (toolset: string | null, more: Record<string, string> = {}) => ({ [WORKSPACE_HEADER]: ws, [WORKSPACE_SIG_HEADER]: signWorkspaceHeader(SECRET, ws), ...doorsHeaders(SECRET, ws, DoorSet.ALL), ...toolsetHeaders(SECRET, ws, toolset), ...more });
  const listed = async (headers: Record<string, string>) => {
    const res = await app.inject({ method: "POST", url: "/mcp", headers: { ...headers, "content-type": "application/json", accept: "application/json, text/event-stream" }, payload: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} } });
    const line = res.body.split("\n").filter((l) => l.startsWith("data:")).pop();
    return { status: res.statusCode, names: ((JSON.parse(line ? line.slice(5) : res.body) as { result?: { tools: ToolDef<Ctx>[] } }).result?.tools ?? []).map((t) => t.name), body: res.body };
  };
  const registeredOn = async (headers: Record<string, string>) => [...(await app.inject({ url: "/", headers })).body.matchAll(/\{"name":"([a-z_]+)"/g)].map((m) => m[1]);

  beforeAll(async () => {
    app = Fastify();
    registerWorkspaceScope(app, SECRET);
    const toolsets = site();
    registerToolsetRoutes(app, toolsets);
    app.get("/", async (req, reply) => reply.type("text/html").send(`<h1>Stays</h1>${webmcpBridge(req, toolsets, "home")}`));
    app.get("/toolset", async (req) => ({ toolset: req.toolset }));
    await app.register(async (scope) => registerMcp(scope, { serverName: "stays", version: "0", tools: toolsets, context: (workspaceId) => ({ workspaceId }) }));
    await app.ready();
  });
  afterAll(async () => app.close());

  it("lists, and registers on its pages, the toolset the gateway signed for the workspace; its own tools when it signed none", async () => {
    expect([(await listed(through(null))).names, await registeredOn(through(null))]).toEqual([["search_stays", "book_stay"], ["search_stays"]]);
    expect([(await listed(through("common@1"))).names, await registeredOn(through("common@1"))]).toEqual([["search_lodging", "reserve_lodging"], ["search_lodging", "reserve_lodging"]]);
    expect((await listed(through("native@1"))).names).toEqual(["search_stays", "book_stay"]);
  });

  it("serves no tools at all for a toolset it does not publish: no list, and nothing on a page", async () => {
    const res = await listed(through("common@2"));
    expect([res.status, JSON.parse(res.body), await registeredOn(through("common@2"))]).toEqual([404, { error: "UNKNOWN_TOOLSET", message: "this site publishes no toolset common@2" }, []]);
    // The page itself is still served: only its tools are not.
    expect((await app.inject({ url: "/", headers: through("common@2") })).body).toBe("<h1>Stays</h1>");
  });

  it("takes the toolset from the gateway's signature alone: one a client names, or one signed for another workspace, is not through the gateway", async () => {
    expect((await app.inject({ url: "/toolset", headers: through("common@1") })).json()).toEqual({ toolset: "common@1" });
    expect((await app.inject({ url: "/toolset", headers: through(null) })).json()).toEqual({ toolset: null });
    const forged = await app.inject({ url: "/toolset", headers: through(null, { "x-benchme-toolset": "common@1" }) });
    const borrowed = await app.inject({ url: "/toolset", headers: through(null, toolsetHeaders(SECRET, newWorkspaceId(), "common@1")) });
    const swapped = await app.inject({ url: "/toolset", headers: { ...through("common@1"), "x-benchme-toolset": "native@1" } });
    expect([forged.statusCode, borrowed.statusCode, swapped.statusCode]).toEqual([401, 401, 401]);
  });

  it("says which toolsets it publishes on its own address, outside any workspace", async () => {
    const res = await app.inject({ url: TOOLSETS_PATH });
    expect([res.statusCode, (res.json() as { default: string; toolsets: { id: string }[] }).default, (res.json() as { toolsets: { id: string }[] }).toolsets.map((t) => t.id)]).toEqual([200, "native@1", ["native@1", "common@1"]]);
  });
});

describe("a toolset's catalog", () => {
  it("is the site's own tools under native@1, with what the set says of itself", () => {
    const catalog = toolCatalog("stays", own());
    expect([catalog.toolset, catalog.profile, catalog.serving, Object.keys(catalog)]).toEqual(["native@1", "cuj-v2", "described", ["site", "vertical", "toolset", "title", "summary", "profile", "serving", "tools"]]);
    // A tool of the site's own set carries no more than it always did.
    expect(Object.keys(catalog.tools[0] as object)).toEqual(["name", "title", "description", "effect", "hints", "inputSchema", "outputSchema", "errors", "pages"]);
    expect(catalogText(toolCatalog("stays", nativeToolset(own())))).toBe(catalogText(catalog));
  });

  it("carries, for an envelope toolset, the hints a page registers, the sign-in a tool needs, its Schema.org mapping, its examples and the set's reason codes", () => {
    const set = common();
    // The fixture's one reason no map names is the envelope tests' own: a catalog is not written of it.
    set.errorCodes = { ...set.errorCodes, MYSTERY: { code: "CONFLICT" } };
    const catalog = toolCatalog("stays", set);
    expect([catalog.toolset, catalog.profile, catalog.serving, catalog.errorCodes]).toEqual(["common@1", "webmcp-common", "envelope", set.errorCodes]);
    expect(catalog.tools[1]).toMatchObject({ name: "reserve_lodging", annotations: { readOnlyHint: false, consequentialHint: true, untrustedContentHint: false }, requiresAuth: true, schemaOrg: { action: "ReserveAction", object: "LodgingReservation" }, examples: [{ input: { offerId: "of_1" }, output: { confirmationNumber: "LS-1" } }] });
    expect(catalog.tools[0]).toMatchObject({ annotations: { readOnlyHint: true, consequentialHint: false, untrustedContentHint: false } });
    expect(catalog.tools[0]).not.toHaveProperty("requiresAuth");
  });

  it("is not written of a toolset that breaks its own profile: every error is named", () => {
    // The same set, held to rules it was not written to: a reason with no standard code.
    expect(() => toolCatalog("stays", common())).toThrow(/its common@1 tools are not ready for a catalog:\n\s+reserve_lodging: its reason MYSTERY has no standard code/);
  });
});
