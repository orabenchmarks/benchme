import { VERIFIER_SIG_HEADER, WORKSPACE_HEADER, WORKSPACE_SIG_HEADER, createPool, migrate, newWorkspaceId, signVerifierHeader, signWorkspaceHeader, toolsetHeaders, type Pool } from "@benchme/core";
import { careSituations, cujV2, scenarios, type CareRole, type CareRows, type Persona } from "@benchme/scenarios";
import { BRIDGE_TOKEN_HEADER, MCP_SESSION_HEADER, personaMethodId, type LedgerEntry, type Mailer } from "@benchme/site-kit";
import type { FastifyInstance } from "fastify";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildCare } from "./build-app.js";
import { SESSION_COOKIE } from "./site.js";

/**
 * What the site's tests stand on: the app as its composition root builds it, on real Postgres, with workspaces
 * seeded from cuj-v2 as the gateway seeds one. A test reaches the site as a caller does: REST with a session, the
 * MCP server with a signed-in client, the verifier's signed reads. No vitest in here, so the app's build carries it
 * harmlessly.
 */
const SECRET = "gateway-secret-for-tests";
const here = dirname(fileURLToPath(import.meta.url));

export class CapturingMailer implements Mailer {
  sent: { ws: string; to: string; subject: string; body: string }[] = [];
  async deliver(ws: string, msg: { to: string; subject: string; body: string }): Promise<void> {
    this.sent.push({ ws, ...msg });
  }
}

export type Answer = { status: number; body: Record<string, unknown> & { items?: Record<string, unknown>[]; nextCursor?: string | null }; raw: string };
/** A tool's answer as a caller reads it, and every byte the door sent back. */
export type ToolAnswer = Record<string, unknown> & { items?: Record<string, unknown>[]; raw: string };
export type Client = { call(name: string, args?: Record<string, unknown>): Promise<ToolAnswer>; headers: Record<string, string> };
/** What a tool answered through a page's bridge, read loosely: a test says which fields it holds it to. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ToolResult = Record<string, any>;
export type Agent = { jar: Jar; call(name: string, args?: Record<string, unknown>, page?: string): Promise<ToolResult> };

/** One seeded workspace, and the ways into it. */
export class Workspace {
  readonly rows: CareRows;
  readonly personas: Persona[];
  readonly view: careSituations.CareView;

  constructor(
    private readonly site: CareSite,
    readonly id: string,
    readonly seed: number,
  ) {
    const generated = cujV2.generate(seed);
    this.rows = generated.care;
    this.personas = generated.personas;
    this.view = careSituations.careView(this.rows, this.personas);
  }

  gateway(): Record<string, string> {
    return { [WORKSPACE_HEADER]: this.id, [WORKSPACE_SIG_HEADER]: signWorkspaceHeader(SECRET, this.id), "x-forwarded-prefix": `/w/${this.id}/care` };
  }

  /** The gateway's headers for a workspace minted with `toolset` for this site: the toolset, signed for the workspace. */
  minted(toolset: string): Record<string, string> {
    return toolsetHeaders(SECRET, this.id, toolset);
  }

  persona(id: string): Persona {
    const found = this.personas.find((p) => p.id === id);
    if (!found) throw new Error(`no persona ${id}`);
    return found;
  }

  /** The personas of a role, in id order. */
  inRole(role: CareRole): Persona[] {
    return this.personas.filter((p) => this.rows.personaRoles[p.id] === role);
  }

  /** A persona's saved method on the site, by their own name for the card ("card-1"). */
  method(p: Persona, cardId = "card-1"): string {
    return personaMethodId(p.id, cardId);
  }

  /** A browser signed in on the site's pages: its session cookie. */
  async browser(p: { email: string; password: string }): Promise<Record<string, string>> {
    const res = await this.site.app.inject({ method: "POST", url: "/login", headers: { ...this.gateway(), "content-type": "application/x-www-form-urlencoded" }, payload: new URLSearchParams({ email: p.email, password: p.password }).toString() });
    const cookie = res.cookies.find((c) => c.name === SESSION_COOKIE);
    if (!cookie) throw new Error(`could not sign ${p.email} in: ${res.statusCode}`);
    return { cookie: `${SESSION_COOKIE}=${cookie.value}` };
  }

  /** One REST request, as whoever the headers say (a browser's cookie, the verifier's signature, or nobody). */
  async rest(method: "GET" | "POST" | "DELETE", url: string, as: Record<string, string> = {}, payload?: Record<string, unknown>): Promise<Answer> {
    const res = await this.site.app.inject({ method, url, headers: { ...this.gateway(), ...as }, ...(payload ? { payload } : {}) });
    return { status: res.statusCode, body: res.body ? (JSON.parse(res.body) as Answer["body"]) : {}, raw: res.body };
  }

  /** The verifier's signature: a read that is nobody's session and is not recorded. */
  verifier(): Record<string, string> {
    return { [VERIFIER_SIG_HEADER]: signVerifierHeader(SECRET, this.id) };
  }

  /** A read as the verifier makes it. */
  async seen(url: string): Promise<Answer> {
    return this.rest("GET", url, this.verifier());
  }

  private async rpc(method: string, params: Record<string, unknown>, headers: Record<string, string>) {
    const res = await fetch(`${this.site.baseUrl}/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...this.gateway(), ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    const text = await res.text();
    const line = text.split("\n").filter((l) => l.startsWith("data:")).pop();
    return { res, text, message: JSON.parse(line ? line.slice(5) : text) as { result: { isError?: boolean; content: { text: string }[]; tools?: Record<string, unknown>[] } } };
  }

  /**
   * An MCP client: signed in with the sign-in tool when a persona is given, as an agent with only the tools would be.
   * With `toolset`, a client of a workspace minted with that toolset for this site.
   */
  async client(p?: { email: string; password: string }, toolset?: string): Promise<Client> {
    const minted = toolset ? this.minted(toolset) : {};
    const { res } = await this.rpc("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "0" } }, minted);
    const headers = { ...minted, [MCP_SESSION_HEADER]: res.headers.get(MCP_SESSION_HEADER) ?? "" };
    const call = async (name: string, args: Record<string, unknown> = {}): Promise<ToolAnswer> => {
      const { message, text } = await this.rpc("tools/call", { name, arguments: args }, headers);
      // A tool the set does not have is the protocol's own error, not a tool's answer.
      if (!message.result) throw new Error(`the MCP server answered ${text.slice(0, 300)}`);
      const body = message.result.content[0]?.text ?? "{}";
      // A protocol-level refusal (an argument the tool does not take) is words, not JSON.
      try {
        return { ...(JSON.parse(body) as Record<string, unknown>), raw: text };
      } catch {
        return { error: "INVALID_ARGUMENTS", message: body, raw: text };
      }
    };
    if (p) {
      const signedIn = await call("sign_in", { email: p.email, password: p.password });
      if (signedIn.signedIn !== true) throw new Error(`could not sign ${p.email} in: ${signedIn.raw}`);
    }
    return { call, headers };
  }

  /** The tools a direct MCP client is listed; with `toolset`, of a workspace minted with it for this site. */
  async listTools(toolset?: string): Promise<Record<string, unknown>[]> {
    return (await this.rpc("tools/list", {}, toolset ? this.minted(toolset) : {})).message.result.tools ?? [];
  }

  /** The same, by name and in order. */
  async mcpTools(toolset?: string): Promise<string[]> {
    return (await this.listTools(toolset)).map((tool) => String(tool.name));
  }

  /** The site's ledger as the verifier reads it: every entry after `from`. */
  async ledger(from = 0): Promise<LedgerEntry[]> {
    const res = await this.site.app.inject({ url: `/internal/workspaces/${this.id}/ledger?cursor=${from}&limit=1000`, headers: { ...this.gateway(), ...this.verifier() } });
    return (res.json() as { items: LedgerEntry[] }).items;
  }

  async ledgerEnd(): Promise<number> {
    return (await this.ledger()).at(-1)?.seq ?? 0;
  }

  /**
   * A browser on the site's pages: it keeps the cookies it is given (the session, the bridge's), as a browser does.
   * With `toolset`, as the gateway serves a workspace minted with that toolset for this site.
   */
  jar(toolset?: string): Jar {
    return new Jar(this.site.baseUrl, { ...this.gateway(), ...(toolset ? this.minted(toolset) : {}) }, `/w/${this.id}/care`);
  }

  /**
   * An agent in a person's browser, in a workspace minted with `toolset`: signed in on the site's own sign-in page
   * when a persona is given (such a toolset may have no tool that takes a password), and calling the tools a page
   * registers, the front page's unless another is named.
   */
  async agent(toolset: string, p?: { email: string; password: string }): Promise<Agent> {
    const jar = this.jar(toolset);
    if (p) await jar.signIn(p);
    return { jar, call: async (name, args = {}, page = "/") => (await jar.bridge(page)).call(name, args) as Promise<ToolResult> };
  }
}

/** A page as a browser was answered: its status, its HTML, and where a redirect sent it (below the workspace prefix). */
export type PageAnswer = { status: number; text: string; location: string | null };

/**
 * A client that keeps cookies as a browser does, for the pages and for a page's WebMCP bridge: GETs, form posts
 * (never followed, so a test sees each redirect), and `bridge(path)`, the tools a page registers and a call through
 * them with that page's token and this jar's cookies.
 */
export class Jar {
  private readonly cookies = new Map<string, string>();
  constructor(
    private readonly base: string,
    private readonly gateway: Record<string, string>,
    private readonly prefix: string,
  ) {}

  private header(): Record<string, string> {
    return this.cookies.size ? { cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ") } : {};
  }

  async send(method: "GET" | "POST", path: string, o: { form?: Record<string, string>; json?: unknown; headers?: Record<string, string> } = {}): Promise<PageAnswer> {
    const body = o.form ? new URLSearchParams(o.form).toString() : o.json !== undefined ? JSON.stringify(o.json) : undefined;
    const res = await fetch(`${this.base}${path}`, {
      method,
      redirect: "manual",
      headers: { ...this.gateway, ...this.header(), ...(o.form ? { "content-type": "application/x-www-form-urlencoded" } : o.json !== undefined ? { "content-type": "application/json" } : {}), ...o.headers },
      ...(body !== undefined ? { body } : {}),
    });
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(";");
      const at = (pair ?? "").indexOf("=");
      const [name, value] = [(pair ?? "").slice(0, at).trim(), (pair ?? "").slice(at + 1).trim()];
      if (value === "" || /expires=Thu, 01 Jan 1970/i.test(line)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return { status: res.status, text: await res.text(), location: res.headers.get("location")?.replace(this.prefix, "") ?? null };
  }

  get = (path: string) => this.send("GET", path);
  post = (path: string, form: Record<string, string> = {}) => this.send("POST", path, { form });

  /** Signs in on the site's own sign-in page. */
  async signIn(p: { email: string; password: string }): Promise<this> {
    const res = await this.post("/login", { email: p.email, password: p.password });
    if (res.status !== 303) throw new Error(`sign-in as ${p.email} answered ${res.status}`);
    return this;
  }

  /** The page's WebMCP bridge: the page's kind, its HTML, the tools it registers, and a call through it with the page's own token and this jar's cookies. */
  async bridge(path: string): Promise<{ status: number; kind: string | null; text: string; tools: string[]; call: (name: string, args?: Record<string, unknown>) => Promise<Record<string, unknown>> }> {
    const page = await this.get(path);
    const found = /data-webmcp="bridge">\(function\(\)\{var cfg=(\{.*?\});var seq=0/s.exec(page.text);
    if (!found) throw new Error(`the page at ${path} (${page.status}) carries no WebMCP bridge`);
    const cfg = JSON.parse(found[1] as string) as { token: string; tools: { name: string }[] };
    return {
      status: page.status,
      kind: /<body[^>]* data-page="([^"]+)"/.exec(page.text)?.[1] ?? null,
      text: page.text,
      tools: cfg.tools.map((t) => t.name),
      call: async (name, args = {}) => {
        const res = await this.send("POST", "/mcp", { headers: { accept: "application/json, text/event-stream", [BRIDGE_TOKEN_HEADER]: cfg.token }, json: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } } });
        const line = res.text.split("\n").filter((l) => l.startsWith("data:")).pop();
        const message = JSON.parse(line ? line.slice(5) : res.text) as { result?: { content: { text: string }[] } };
        if (!message.result) throw new Error(`the bridge's call of ${name} answered ${res.text.slice(0, 300)}`);
        return JSON.parse(message.result.content[0]?.text ?? "null") as Record<string, unknown>;
      },
    };
  }
}

/** A ledger entry in a line, for comparing what happened: the door left out when two doors are compared. */
export const brief = (e: LedgerEntry, door = true): string => `${e.kind} ${e.entity.type} ${e.action} ${e.outcome}${e.code ? ` ${e.code}` : ""} by ${e.actor ?? "nobody"}${door ? ` via ${e.door}` : ""}`;

export class CareSite {
  private constructor(
    readonly pool: Pool,
    readonly app: FastifyInstance,
    readonly baseUrl: string,
    /** Every mail the site sent: a sign-up's verification code is read here. */
    readonly mailer: CapturingMailer,
  ) {}

  /** The site, migrated and listening; null when there is no DATABASE_URL (the tests skip). */
  static async start(): Promise<CareSite | null> {
    const url = process.env.DATABASE_URL;
    if (!url) return null;
    const pool = createPool(url, 4);
    await migrate(pool, "core", join(here, "..", "..", "gateway", "migrations"));
    await migrate(pool, "care", join(here, "..", "migrations"));
    const mailer = new CapturingMailer();
    const app = await buildCare({ pool, scenarios, mailer, gatewaySecret: SECRET, sessionTtlSeconds: 3600, logLevel: "silent" });
    await app.listen({ port: 0, host: "127.0.0.1" });
    const addr = app.server.address();
    return new CareSite(pool, app, `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`, mailer);
  }

  /** A new workspace, seeded from cuj-v2 as the gateway seeds one. */
  async workspace(seed = 4242): Promise<Workspace> {
    const id = newWorkspaceId();
    await this.pool.query("INSERT INTO core.workspaces (id, scenario, seed, expires_at) VALUES ($1, 'cuj-v2', $2, now() + interval '1 hour')", [id, seed]);
    const ws = new Workspace(this, id, seed);
    const seeded = await this.app.inject({ method: "POST", url: `/internal/workspaces/${id}/seed`, headers: ws.gateway(), payload: { scenario: "cuj-v2", seed } });
    if (seeded.statusCode !== 201) throw new Error(`seeding failed: ${seeded.statusCode} ${seeded.body}`);
    return ws;
  }

  async stop(): Promise<void> {
    await this.app.close();
    await this.pool.end();
  }
}
