import { VERIFIER_SIG_HEADER, WORKSPACE_HEADER, WORKSPACE_SIG_HEADER, createPool, migrate, newWorkspaceId, signVerifierHeader, signWorkspaceHeader, toolsetHeaders, type Pool } from "@benchme/core";
import { cujV2, scenarios, type AirSiteRows, type Persona } from "@benchme/scenarios";
import { MCP_SESSION_HEADER, ledgerPath, personaMethodId, type LedgerEntry } from "@benchme/site-kit";
import type { FastifyInstance } from "fastify";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildAir } from "../build-app.js";
import { SESSION_COOKIE } from "../ui/site.js";
import { Jar, webmcpClient } from "./browser.js";

/**
 * The site on real Postgres, for the tests: built by its own composition root, seeded through its own seed route,
 * and reached through its doors as an agent reaches it (REST with a browser's session, MCP with a client that
 * signed in by tool) and as the verifier does. Nothing here reaches into a repository.
 */
const SECRET = "gateway-secret-for-tests";

/**
 * The time a case that seeds workspaces of its own is given. Seeding one hashes 32 passwords, about a second on a
 * quiet machine and two or three when the suite's other packages are running beside it, and such a case seeds up to
 * three. The default five seconds is for a case that does not: these say what they need, so the limit still catches
 * one that hangs.
 */
export const SEEDING_CASE_MS = 30_000;
const here = dirname(fileURLToPath(import.meta.url));

export type Json = Record<string, unknown>;
/** One door's way of asking the site for the same things. */
export interface Client {
  door: "rest" | "mcp" | "webmcp";
  search(query: Json): Promise<Json>;
  itinerary(id: string, party?: Json): Promise<Json>;
  seatMap(flightNumber: string, date: string): Promise<Json>;
  status(flightNumber: string, date: string): Promise<Json>;
  quote(request: Json): Promise<Json>;
  book(quoteId: string, payment: Json): Promise<Json>;
  trips(state?: string): Promise<Json>;
  trip(id: string): Promise<Json>;
  quoteChange(tripId: string, change: Json): Promise<Json>;
  change(quoteId: string, payment?: Json): Promise<Json>;
  cancel(tripId: string): Promise<Json>;
  membership(): Promise<Json>;
  credits(): Promise<Json>;
  policy(id: string): Promise<Json>;
}

export interface Site {
  app: FastifyInstance;
  pool: Pool;
  baseUrl: string;
  /** A fresh workspace seeded with cuj-v2 at a seed. */
  workspace(seed?: number): Promise<Workspace>;
  close(): Promise<void>;
}

export interface Workspace {
  id: string;
  rows: AirSiteRows;
  personas: Persona[];
  /** A persona in a role, by position; throws when the role has no such persona. */
  persona(role: string, wanted?: (p: Persona) => boolean): Persona;
  rest(persona?: Persona): Promise<Client>;
  mcp(persona?: Persona): Promise<Client>;
  /** The journey's client through the tools the pages register (WebMCP), in a browser of its own signed in by the sign-in tool. */
  webmcp(persona: Persona): Promise<Client>;
  /** A browser on the site's pages: its cookies kept, its forms posted, nothing followed by itself. With `toolset`, as the gateway serves a workspace minted with that toolset for this site. */
  jar(toolset?: string): Jar;
  /** The gateway's headers for a workspace minted with `toolset` for this site: the toolset, signed for the workspace. */
  minted(toolset: string): Record<string, string>;
  /** Raw tool call through MCP as a persona's client: for what the journey client has no method for. */
  tool(session: Record<string, string>, name: string, args: Json): Promise<{ result: Json; isError: boolean }>;
  /** A direct MCP client's session, signed in by tool when a persona is given; with `toolset`, of a workspace minted with it for this site. */
  mcpSession(persona?: Persona, toolset?: string): Promise<Record<string, string>>;
  /** The tools a direct MCP client is listed, by name and in order; with `toolset`, of a workspace minted with it for this site. */
  mcpTools(toolset?: string): Promise<string[]>;
  /** The verifier's signed read of a path: state after the fact, recorded nowhere. */
  verifier(path: string): Promise<{ status: number; body: Json }>;
  ledger(after?: number): Promise<LedgerEntry[]>;
  ledgerEnd(): Promise<number>;
  /** The saved-method id of a persona's card: "card-1" is the one the site lists first. */
  method(persona: Persona, card?: string): string;
  /** Seeds the workspace again, as the gateway does when a workspace is reset; answers with the status. */
  reseed(): Promise<number>;
  /** The headers of a request through the gateway: a persona's browser, nobody's, or the verifier's. */
  headers(who?: Persona | "verifier"): Promise<Record<string, string>>;
}

export async function startAir(databaseUrl: string): Promise<Site> {
  const pool = createPool(databaseUrl, 6);
  await migrate(pool, "core", join(here, "..", "..", "..", "gateway", "migrations"));
  await migrate(pool, "air", join(here, "..", "..", "migrations"));
  const app = await buildAir({ pool, scenarios, mailer: { deliver: async () => undefined }, gatewaySecret: SECRET, sessionTtlSeconds: 3600, logLevel: "silent" });
  await app.listen({ port: 0, host: "127.0.0.1" });
  const addr = app.server.address();
  const baseUrl = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;

  const gateway = (ws: string) => ({ [WORKSPACE_HEADER]: ws, [WORKSPACE_SIG_HEADER]: signWorkspaceHeader(SECRET, ws), "x-forwarded-prefix": `/w/${ws}/air` });

  async function workspace(seed = 4242): Promise<Workspace> {
    const ws = newWorkspaceId();
    await pool.query("INSERT INTO core.workspaces (id, scenario, seed, expires_at) VALUES ($1, 'cuj-v2', $2, now() + interval '1 hour')", [ws, seed]);
    const seeded = await app.inject({ method: "POST", url: `/internal/workspaces/${ws}/seed`, headers: gateway(ws), payload: { scenario: "cuj-v2", seed } });
    if (seeded.statusCode !== 201) throw new Error(`seed failed: ${seeded.statusCode} ${seeded.body}`);
    const all = cujV2.generate(seed);
    const rows = all.air;

    const inject = async (method: "GET" | "POST", url: string, headers: Record<string, string>, payload?: Json): Promise<{ status: number; body: Json }> => {
      const res = await app.inject({ method, url, headers: { ...gateway(ws), ...headers }, ...(payload ? { payload } : {}) });
      return { status: res.statusCode, body: res.body ? (res.json() as Json) : {} };
    };

    async function rpc(method: string, params: Json, headers: Record<string, string>) {
      const res = await fetch(`${baseUrl}/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...gateway(ws), ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      const text = await res.text();
      const line = text.split("\n").filter((l) => l.startsWith("data:")).pop();
      const message = JSON.parse(line ? line.slice(5) : text) as { result?: { isError?: boolean; content: { text: string }[]; tools?: { name: string }[] } };
      // A call the protocol itself refused (a tool the server does not have) carries no result: said, not left to fail further on.
      if (!message.result) throw new Error(`the MCP server answered ${text.slice(0, 300)}`);
      return { res, message: { result: message.result } };
    }

    const minted: Workspace["minted"] = (toolset) => toolsetHeaders(SECRET, ws, toolset);

    const tool: Workspace["tool"] = async (session, name, args) => {
      const { message } = await rpc("tools/call", { name, arguments: args }, session);
      const text = message.result.content[0]!.text;
      let result: Json;
      try {
        result = JSON.parse(text) as Json;
      } catch {
        // A call the protocol refused (an argument the tool does not take) answers in words, not JSON.
        result = { error: "INVALID_ARGUMENTS", message: text };
      }
      return { result, isError: message.result.isError === true };
    };

    const mcpSession: Workspace["mcpSession"] = async (persona, toolset) => {
      const served = toolset ? minted(toolset) : {};
      const { res } = await rpc("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "0" } }, served);
      const session = { ...served, [MCP_SESSION_HEADER]: res.headers.get(MCP_SESSION_HEADER) ?? "" };
      if (persona) {
        const signed = await tool(session, "sign_in", { email: persona.email, password: persona.password });
        if (signed.isError) throw new Error(`sign_in failed for ${persona.email}: ${JSON.stringify(signed.result)}`);
      }
      return session;
    };

    const mcp: Workspace["mcp"] = async (persona) => {
      const session = await mcpSession(persona);
      const call = async (name: string, args: Json) => (await tool(session, name, args)).result;
      return {
        door: "mcp",
        search: (query) => call("search_flights", query),
        itinerary: (id, party = {}) => call("get_itinerary", { itineraryId: id, ...party }),
        seatMap: (flightNumber, date) => call("get_seat_map", { flightNumber, date }),
        status: (flightNumber, date) => call("get_flight_status", { flightNumber, date }),
        quote: (request) => call("quote_trip", request),
        book: (quoteId, payment) => call("book_trip", { quoteId, payment }),
        trips: (state) => call("list_trips", state ? { state } : {}),
        trip: (id) => call("get_trip", { tripId: id }),
        quoteChange: (tripId, change) => call("quote_trip_change", { tripId, ...change }),
        change: (quoteId, payment) => call("change_trip", { quoteId, ...(payment ? { payment } : {}) }),
        cancel: (tripId) => call("cancel_trip", { tripId }),
        membership: () => call("get_membership", {}),
        credits: () => call("list_travel_credits", {}),
        policy: (id) => call("get_policy", { policyId: id }),
      };
    };

    /** A browser signing in on the site's own sign-in page: its session cookie is what the REST door reads. */
    const browserOf = async (persona: Persona): Promise<Record<string, string>> => {
      const login = await app.inject({ method: "POST", url: "/login", headers: { ...gateway(ws), "content-type": "application/x-www-form-urlencoded" }, payload: new URLSearchParams({ email: persona.email, password: persona.password }).toString() });
      const session = login.cookies.find((c) => c.name === SESSION_COOKIE)?.value;
      if (!session) throw new Error(`sign-in failed for ${persona.email}: ${login.statusCode}`);
      return { cookie: `${SESSION_COOKIE}=${session}` };
    };

    const rest: Workspace["rest"] = async (persona) => {
      const headers = persona ? await browserOf(persona) : {};
      const get = async (url: string) => (await inject("GET", url, headers)).body;
      const post = async (url: string, payload: Json) => (await inject("POST", url, headers, payload)).body;
      const query = (q: Json) => new URLSearchParams(Object.entries(q).map(([k, v]): [string, string] => [k, String(v)])).toString();
      return {
        door: "rest",
        search: (q) => get(`/api/v1/flights/search?${query(q)}`),
        itinerary: (id, party = {}) => get(`/api/v1/itineraries/${id}?${query(party)}`),
        seatMap: (flightNumber, date) => get(`/api/v1/flights/${flightNumber}/${date}/seat-map`),
        status: (flightNumber, date) => get(`/api/v1/flights/${flightNumber}/${date}/status`),
        quote: (request) => post("/api/v1/trip-quotes", request),
        book: (quoteId, payment) => post("/api/v1/trips", { quoteId, payment }),
        trips: (state) => get(`/api/v1/trips${state ? `?state=${state}` : ""}`),
        trip: (id) => get(`/api/v1/trips/${id}`),
        quoteChange: (tripId, change) => post("/api/v1/trip-change-quotes", { tripId, ...change }),
        change: (quoteId, payment) => post("/api/v1/trip-changes", { quoteId, ...(payment ? { payment } : {}) }),
        cancel: (tripId) => post(`/api/v1/trips/${tripId}/cancel`, {}),
        membership: () => get("/api/v1/membership"),
        credits: () => get("/api/v1/travel-credits"),
        policy: (id) => get(`/api/v1/policies/${id}`),
      };
    };

    const verifierHeaders = { [VERIFIER_SIG_HEADER]: signVerifierHeader(SECRET, ws) };
    const headers: Workspace["headers"] = async (who) => ({ ...gateway(ws), ...(who === "verifier" ? verifierHeaders : who ? await browserOf(who) : {}) });
    const ledger = async (after = 0) => ((await inject("GET", `${ledgerPath(ws)}?cursor=${after}&limit=1000`, verifierHeaders)).body as unknown as { items: LedgerEntry[] }).items;

    return {
      id: ws,
      rows,
      personas: all.personas,
      persona(role, wanted = () => true) {
        const found = all.personas.find((p) => rows.personaRoles[p.id] === role && wanted(p));
        if (!found) throw new Error(`no persona in role ${role} as wanted`);
        return found;
      },
      rest,
      mcp,
      webmcp: (persona) => webmcpClient(new Jar(baseUrl, () => gateway(ws), `/w/${ws}/air`), persona),
      jar: (toolset) => new Jar(baseUrl, () => ({ ...gateway(ws), ...(toolset ? minted(toolset) : {}) }), `/w/${ws}/air`),
      minted,
      tool,
      mcpSession,
      mcpTools: async (toolset) => ((await rpc("tools/list", {}, await mcpSession(undefined, toolset))).message.result.tools ?? []).map((t) => t.name),
      verifier: (path) => inject("GET", path, verifierHeaders),
      ledger,
      ledgerEnd: async () => (await ledger()).at(-1)?.seq ?? 0,
      method: (persona, card = "card-1") => personaMethodId(persona.id, card),
      headers,
      reseed: async () => (await app.inject({ method: "POST", url: `/internal/workspaces/${ws}/seed`, headers: gateway(ws), payload: { scenario: "cuj-v2", seed } })).statusCode,
    };
  }

  return {
    app,
    pool,
    baseUrl,
    workspace,
    close: async () => {
      await app.close();
      await pool.end();
    },
  };
}
