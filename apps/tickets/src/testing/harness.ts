import { VERIFIER_SIG_HEADER, WORKSPACE_HEADER, WORKSPACE_SIG_HEADER, createPool, migrate, newWorkspaceId, signVerifierHeader, signWorkspaceHeader, toolsetHeaders, type Pool } from "@benchme/core";
import { cujV2, scenarios, ticketsHoursUntil, ticketsIndex, ticketsOccupancyOf, ticketsSeatingOf, ticketsSeatsLeft, type Persona, type TicketsIndex, type TicketsRole, type TicketsRows, type TicketsShowing } from "@benchme/scenarios";
import { BRIDGE_TOKEN_HEADER, MCP_SESSION_HEADER, ledgerPath, type LedgerEntry, type Mailer } from "@benchme/site-kit";
import type { FastifyInstance } from "fastify";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildTickets } from "../build-app.js";
import { SESSION_COOKIE, SITE } from "../site.js";

/**
 * What every test of the site runs on: the app as its composition root builds it, on real Postgres, with a
 * workspace of cuj-v2 seeded into it, a mailer that keeps what it is handed, and a wall clock a test can move.
 */
export const DB = process.env.DATABASE_URL;
export const SEED = 4242;
const SECRET = "gateway-secret-for-tests";
const here = dirname(fileURLToPath(import.meta.url));

export type Mail = { ws: string; to: string; subject: string; body: string };
export type Json = Record<string, unknown>;
export type Answer = { status: number; body: Json };
/** Someone using the site through one door: REST with a browser's session, or the tools over MCP. */
export interface Visitor {
  get(path: string): Promise<Answer>;
  post(path: string, body?: unknown): Promise<Answer>;
  call(tool: string, args?: Json): Promise<Json>;
}

/** A page as a browser got it: the status, the HTML, and where a redirect points. */
export type PageAnswer = { status: number; text: string; location: string | null };

/**
 * A browser on the site's pages: it keeps the cookies the site sets (the session, the bridge's own) and sends them
 * back, follows no redirect by itself (a test reads where it points), and posts forms as a browser does.
 */
export class Jar {
  private readonly cookies = new Map<string, string>();
  constructor(
    private readonly base: string,
    private readonly headers: Record<string, string>,
  ) {}

  private cookie(): Record<string, string> {
    return this.cookies.size ? { cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ") } : {};
  }

  async send(method: "GET" | "POST", path: string, o: { form?: Record<string, string | readonly string[]>; json?: unknown; headers?: Record<string, string> } = {}): Promise<PageAnswer> {
    const body = o.form ? new URLSearchParams(Object.entries(o.form).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : [[k, v as string]]))).toString() : o.json !== undefined ? JSON.stringify(o.json) : undefined;
    const type = o.form ? { "content-type": "application/x-www-form-urlencoded" } : o.json !== undefined ? { "content-type": "application/json" } : {};
    const res = await fetch(`${this.base}${path}`, { method, redirect: "manual", headers: { ...this.headers, ...this.cookie(), ...type, ...o.headers }, ...(body !== undefined ? { body } : {}) });
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(";");
      const at = (pair ?? "").indexOf("=");
      const [name, value] = [(pair ?? "").slice(0, at).trim(), (pair ?? "").slice(at + 1).trim()];
      if (value === "" || /max-age=0|expires=thu, 01 jan 1970/i.test(line)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return { status: res.status, text: await res.text(), location: res.headers.get("location") };
  }

  get = (path: string): Promise<PageAnswer> => this.send("GET", path);
  post = (path: string, form: Record<string, string | readonly string[]> = {}): Promise<PageAnswer> => this.send("POST", path, { form });

  /** Signs in on the site's own sign-in page. */
  async signIn(p: Pick<Persona, "email" | "password">): Promise<this> {
    const res = await this.post("/login", { email: p.email, password: p.password });
    if (res.status !== 303) throw new Error(`sign-in as ${p.email} answered ${res.status}`);
    return this;
  }

  /** The WebMCP bridge of the page at `path`: the tools it registers, and a call through it with that page's token and this browser's cookies. */
  async bridge(path: string): Promise<{ tools: string[]; call: (name: string, args?: Json) => Promise<Json> }> {
    const page = await this.get(path);
    const found = /data-webmcp="bridge">\(function\(\)\{var cfg=(\{.*?\});var seq=0/s.exec(page.text);
    if (!found) throw new Error(`the page at ${path} (${page.status}) carries no WebMCP bridge`);
    const cfg = JSON.parse(found[1] as string) as { token: string; tools: { name: string }[] };
    return {
      tools: cfg.tools.map((t) => t.name),
      call: async (name, args = {}) => {
        const res = await this.send("POST", "/mcp", { headers: { accept: "application/json, text/event-stream", [BRIDGE_TOKEN_HEADER]: cfg.token }, json: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } } });
        const line = res.text.split("\n").filter((l) => l.startsWith("data:")).pop();
        const message = JSON.parse(line ? line.slice(5) : res.text) as { result?: { content: { text: string }[] }; error?: unknown };
        if (!message.result) throw new Error(`the bridge's call to ${name} answered ${res.text.slice(0, 300)}`);
        const text = message.result.content[0]?.text ?? "null";
        return (text.trimStart().startsWith("{") ? JSON.parse(text) : { protocolError: text }) as Json;
      },
    };
  }
}

export class Harness {
  readonly sent: Mail[] = [];
  /** Minutes the wall clock has been moved on by. */
  private ahead = 0;
  ws = "";
  baseUrl = "";
  rows!: TicketsRows;
  personas!: Persona[];
  index!: TicketsIndex;
  private app!: FastifyInstance;
  private pool!: Pool;

  async start(): Promise<this> {
    this.pool = createPool(DB as string, 4);
    await migrate(this.pool, "core", join(here, "..", "..", "..", "gateway", "migrations"));
    await migrate(this.pool, SITE, join(here, "..", "..", "migrations"));
    const mailer: Mailer = { deliver: async (ws, msg) => void this.sent.push({ ws, ...msg }) };
    this.app = await buildTickets({ pool: this.pool, scenarios, mailer, gatewaySecret: SECRET, sessionTtlSeconds: 3600, logLevel: "silent", wall: () => new Date(Date.now() + this.ahead * 60_000) });
    await this.app.listen({ port: 0, host: "127.0.0.1" });
    const addr = this.app.server.address();
    this.baseUrl = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;
    const all = cujV2.generate(SEED);
    [this.rows, this.personas, this.index] = [all.tickets, all.personas, ticketsIndex(all.tickets)];
    this.ws = await this.workspace();
    return this;
  }

  /** A new workspace of cuj-v2 at the seed, seeded into the site. */
  async workspace(): Promise<string> {
    const ws = newWorkspaceId();
    await this.pool.query("INSERT INTO core.workspaces (id, scenario, seed, expires_at) VALUES ($1, 'cuj-v2', $2, now() + interval '1 hour')", [ws, SEED]);
    const seeded = await this.app.inject({ method: "POST", url: `/internal/workspaces/${ws}/seed`, headers: this.gateway(ws), payload: { scenario: "cuj-v2", seed: SEED } });
    if (seeded.statusCode !== 201) throw new Error(`seed failed: ${seeded.statusCode} ${seeded.body}`);
    return ws;
  }

  async stop(): Promise<void> {
    await this.app?.close();
    await this.pool?.end();
  }

  /** Moves the wall clock on: what a hold's minutes run on. */
  wait(minutes: number): void {
    this.ahead += minutes;
  }

  gateway = (ws = this.ws): Record<string, string> => ({ [WORKSPACE_HEADER]: ws, [WORKSPACE_SIG_HEADER]: signWorkspaceHeader(SECRET, ws), "x-forwarded-prefix": `/w/${ws}/${SITE}` });

  /** A browser on the site's pages, with no cookies yet; with `toolset`, as the gateway serves a workspace minted with that toolset for this site. */
  jar(toolset?: string, ws = this.ws): Jar {
    return new Jar(this.baseUrl, { ...this.gateway(ws), ...(toolset ? this.minted(toolset, ws) : {}) });
  }

  /** The gateway's headers for a workspace minted with `toolset` for this site: the toolset, signed for the workspace. */
  minted(toolset: string, ws = this.ws): Record<string, string> {
    return toolsetHeaders(SECRET, ws, toolset);
  }
  private verifierHeaders = (ws = this.ws) => ({ ...this.gateway(ws), [VERIFIER_SIG_HEADER]: signVerifierHeader(SECRET, ws) });

  persona(id: string): Persona {
    return this.personas.find((p) => p.id === id) as Persona;
  }

  /** The personas in a role, in id order. */
  inRole(role: TicketsRole): Persona[] {
    return this.personas.filter((p) => this.rows.personaRoles[p.id] === role);
  }

  private readonly given = new Set<string>();
  /**
   * A showing nothing else happens on: as announced, days away, with room, no declared fault and nobody's history.
   * Each call gives one no earlier call gave, so two tests never meet at one showing.
   */
  quiet(kind: "film" | "live", fits: (s: TicketsShowing) => boolean = () => true): TicketsShowing {
    const busy = new Set([...this.rows.faults.map((f) => f.showingId), ...this.rows.orders.map((o) => o.showingId)]);
    const roomy = (s: TicketsShowing) => (kind === "film" ? s.sold.length < 40 : ticketsSeatsLeft(ticketsSeatingOf(this.index.screen(s), s, ticketsOccupancyOf(this.index, s.id))) >= 40);
    const found = this.rows.showings.find((s) => (s.format === "live") === (kind === "live") && s.status === "scheduled" && !busy.has(s.id) && !this.given.has(s.id) && ticketsHoursUntil(s) > 72 && roomy(s) && fits(s));
    if (!found) throw new Error(`no quiet ${kind} showing left`);
    this.given.add(found.id);
    return found;
  }

  /** The id a persona's card is saved under on the site: their first good card, or the card named. */
  method(persona: Persona, cardId?: string): string {
    const card = cardId ? persona.cards.find((c) => c.id === cardId) : persona.cards.find((c) => c.behaviour === "ok");
    return `pm_${persona.id.replace("-", "")}${(card as { id: string }).id.replace("card-", "c")}`;
  }

  sql<T extends Json>(text: string, params: unknown[] = []): Promise<T[]> {
    return this.pool.query<T>(text, params).then((r) => r.rows);
  }

  private async inject(method: "GET" | "POST", path: string, headers: Record<string, string>, body?: unknown): Promise<Answer> {
    const res = await this.app.inject({ method, url: path, headers, ...(body !== undefined ? { payload: body as Json } : {}) });
    return { status: res.statusCode, body: res.body ? (JSON.parse(res.body) as Json) : {} };
  }

  /** A page as a browser gets it. */
  async page(path: string, cookie = ""): Promise<{ status: number; body: string }> {
    const res = await this.app.inject({ url: path, headers: { ...this.gateway(), ...(cookie ? { cookie } : {}) } });
    return { status: res.statusCode, body: res.body };
  }

  /** The verifier reading state after the fact: it names whose rows it reads, and no ledger records that it looked. */
  verifier(ws = this.ws): Pick<Visitor, "get" | "post"> {
    return { get: (path) => this.inject("GET", path, this.verifierHeaders(ws)), post: (path, body) => this.inject("POST", path, this.verifierHeaders(ws), body) };
  }

  /** A browser signed in on the site's own sign-in page (or nobody, with no persona), using REST. Tools are not this door's. */
  async rest(persona?: Persona, ws = this.ws): Promise<Visitor> {
    let cookie = "";
    if (persona) {
      const login = await this.app.inject({ method: "POST", url: "/login", headers: { ...this.gateway(ws), "content-type": "application/x-www-form-urlencoded" }, payload: `email=${encodeURIComponent(persona.email)}&password=${encodeURIComponent(persona.password)}` });
      cookie = `${SESSION_COOKIE}=${login.cookies.find((c) => c.name === SESSION_COOKIE)?.value ?? ""}`;
    }
    const headers = { ...this.gateway(ws), ...(cookie ? { cookie } : {}) };
    return {
      get: (path) => this.inject("GET", path, headers),
      post: (path, body) => this.inject("POST", path, headers, body),
      call: async () => {
        throw new Error("the REST door has no tools");
      },
    };
  }

  private async rpc(method: string, params: Json, headers: Record<string, string>) {
    const res = await fetch(`${this.baseUrl}/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    const text = await res.text();
    const line = text.split("\n").filter((l) => l.startsWith("data:")).pop();
    const message = JSON.parse(line ? line.slice(5) : text) as { result?: { isError?: boolean; content: { text: string }[]; tools?: Json[] } };
    // What the protocol itself refuses (a tool the set does not have) is no result at all.
    if (!message.result) throw new Error(`the MCP server answered ${text.slice(0, 300)}`);
    return { res, message: { result: message.result } };
  }

  /**
   * An MCP client, signed in with the sign-in tool when a persona is given: an agent that has only the tools. With
   * `toolset`, of a workspace minted with it for this site (a set with no sign-in tool is used by nobody).
   */
  async mcp(persona?: Persona, toolset?: string, ws = this.ws): Promise<Visitor & { listTools(): Promise<Json[]> }> {
    const forwarded = { ...this.gateway(ws), ...(toolset ? this.minted(toolset, ws) : {}) };
    const { res } = await this.rpc("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "0" } }, forwarded);
    const headers = { ...forwarded, [MCP_SESSION_HEADER]: res.headers.get(MCP_SESSION_HEADER) ?? "" };
    const call = async (tool: string, args: Json = {}) => {
      const text = (await this.rpc("tools/call", { name: tool, arguments: args }, headers)).message.result.content[0]!.text;
      // A tool's own answer is JSON; what the protocol itself refuses (an argument the tool does not take) is words.
      return (text.trimStart().startsWith("{") ? JSON.parse(text) : { protocolError: text }) as Json;
    };
    if (persona) await call("sign_in", { email: persona.email, password: persona.password });
    const none = async (): Promise<Answer> => {
      throw new Error("the MCP door has no REST routes");
    };
    return { call, get: none, post: none, listTools: async () => (await this.rpc("tools/list", {}, headers)).message.result.tools ?? [] };
  }

  /** The tools a direct MCP client is listed, by name and in order; with `toolset`, of a workspace minted with it for this site. */
  async mcpTools(toolset?: string): Promise<string[]> {
    return (await (await this.mcp(undefined, toolset)).listTools()).map((tool) => tool.name as string);
  }

  /** The site's ledger as the verifier reads it: every entry after `from`. */
  async ledger(from = 0, ws = this.ws): Promise<LedgerEntry[]> {
    const res = await this.app.inject({ url: `${ledgerPath(ws)}?cursor=${from}&limit=1000`, headers: this.verifierHeaders(ws) });
    return (JSON.parse(res.body) as { items: LedgerEntry[] }).items;
  }

  async ledgerEnd(ws = this.ws): Promise<number> {
    return Number((await this.sql<{ seq: string }>("SELECT COALESCE(max(seq), 0) AS seq FROM tickets.ledger WHERE workspace_id = $1", [ws]))[0]?.seq ?? 0);
  }
}

/** A ledger entry in a line: what kind, of what, what came of it, by whom. The door is left out, so two doors' ledgers can be compared. */
export const brief = (e: LedgerEntry): string => `${e.kind} ${e.entity.type} ${e.action} ${e.outcome}${e.code ? ` ${e.code}` : ""} by ${e.actor ?? "nobody"}`;
