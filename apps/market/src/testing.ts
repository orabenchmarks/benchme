import { VERIFIER_SIG_HEADER, WORKSPACE_HEADER, WORKSPACE_SIG_HEADER, createPool, migrate, newWorkspaceId, signVerifierHeader, signWorkspaceHeader, type Pool } from "@benchme/core";
import { cujV2, scenarios, type MarketRole, type MarketRows, type Persona } from "@benchme/scenarios";
import { BRIDGE_TOKEN_HEADER, MCP_SESSION_HEADER, type LedgerEntry, type Mailer } from "@benchme/site-kit";
import type { FastifyInstance } from "fastify";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildMarket } from "./build-app.js";
import { SESSION_COOKIE } from "./ui/routes.js";

/**
 * A running store on real Postgres for the tests: the app as its composition root builds it, workspaces seeded from
 * cuj-v2, and a client for each door a test drives. Nothing here is a mock.
 */
const SECRET = "gateway-secret-for-tests";
const here = dirname(fileURLToPath(import.meta.url));

export type Answer = { status: number; body: Record<string, unknown> & { items?: Record<string, unknown>[] } };
/** A door as a test drives it: the same five verbs, whatever is behind them. */
export interface RestClient {
  get(url: string): Promise<Answer>;
  post(url: string, body?: unknown): Promise<Answer>;
  patch(url: string, body?: unknown): Promise<Answer>;
  del(url: string): Promise<Answer>;
}
export type ToolAnswer = Record<string, unknown> & { items?: Record<string, unknown>[] };
export interface McpClient {
  /** A tool's answer as the caller reads it: its result, or `{ error, message, retryable }`. */
  call(name: string, args?: Record<string, unknown>): Promise<ToolAnswer>;
}

export class CapturingMailer implements Mailer {
  sent: { ws: string; to: string; subject: string; body: string }[] = [];
  async deliver(ws: string, msg: { to: string; subject: string; body: string }) {
    this.sent.push({ ws, ...msg });
  }
}

export class Store {
  private constructor(
    readonly pool: Pool,
    readonly app: FastifyInstance,
    readonly baseUrl: string,
    readonly mailer: CapturingMailer,
  ) {}

  static async start(url: string): Promise<Store> {
    const pool = createPool(url, 6);
    await migrate(pool, "core", join(here, "..", "..", "gateway", "migrations"));
    await migrate(pool, "market", join(here, "..", "migrations"));
    const mailer = new CapturingMailer();
    const app = await buildMarket({ pool, scenarios, mailer, gatewaySecret: SECRET, sessionTtlSeconds: 3600, logLevel: "silent" });
    await app.listen({ port: 0, host: "127.0.0.1" });
    const addr = app.server.address();
    return new Store(pool, app, `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`, mailer);
  }

  async close(): Promise<void> {
    await this.app.close();
    await this.pool.end();
  }

  /** A fresh workspace seeded from cuj-v2 at `seed`, with the rows it was seeded from. */
  async workspace(seed = 4242): Promise<Shop> {
    const ws = newWorkspaceId();
    await this.pool.query("INSERT INTO core.workspaces (id, scenario, seed, expires_at) VALUES ($1, 'cuj-v2', $2, now() + interval '1 hour')", [ws, seed]);
    const shop = new Shop(this, ws, cujV2.generate(seed).market, cujV2.generate(seed).personas);
    const seeded = await this.app.inject({ method: "POST", url: `/internal/workspaces/${ws}/seed`, headers: shop.gateway(), payload: { scenario: "cuj-v2", seed } });
    if (seeded.statusCode !== 201) throw new Error(`seeding failed: ${seeded.statusCode} ${seeded.body}`);
    return shop;
  }
}

/** One workspace of the store, and the people in it. */
export class Shop {
  constructor(
    readonly store: Store,
    readonly ws: string,
    readonly rows: MarketRows,
    readonly personas: Persona[],
  ) {}

  /** The public path the gateway serves the store at in this workspace: every link, form and redirect starts with it. */
  get prefix(): string {
    return `/w/${this.ws}/market`;
  }

  gateway(): Record<string, string> {
    return { [WORKSPACE_HEADER]: this.ws, [WORKSPACE_SIG_HEADER]: signWorkspaceHeader(SECRET, this.ws), "x-forwarded-prefix": this.prefix };
  }

  /** A browser on the store's pages, signed in on the sign-in page when a persona is given. */
  async browser(p?: Persona): Promise<Browser> {
    const b = new Browser(this);
    await b.get("/");
    if (p) {
      const signedIn = await b.post("/login", { email: p.email, password: p.password, next: "/" });
      if (!b.has(SESSION_COOKIE)) throw new Error(`sign-in on the page failed for ${p.email}: ${signedIn.status}`);
    }
    return b;
  }

  /** The personas of a role, in id order; `firstCard` narrows to those whose first card behaves so. */
  cast(role: MarketRole, firstCard?: string): Persona[] {
    return this.personas.filter((p) => this.rows.personaRoles[p.id] === role && (firstCard === undefined || p.cards[0]?.behaviour === firstCard));
  }
  byEmail(email: string): Persona {
    return this.personas.find((p) => p.email.toLowerCase() === email.toLowerCase()) as Persona;
  }

  private async inject(method: "GET" | "POST" | "PATCH" | "DELETE", url: string, headers: Record<string, string>, body?: unknown): Promise<Answer> {
    const res = await this.store.app.inject({ method, url, headers: { ...this.gateway(), ...headers }, ...(body !== undefined ? { payload: body as Record<string, unknown> } : {}) });
    return { status: res.statusCode, body: res.body ? (res.json() as Answer["body"]) : {} };
  }
  private client(headers: Record<string, string>): RestClient {
    return { get: (url) => this.inject("GET", url, headers), post: (url, body) => this.inject("POST", url, headers, body ?? {}), patch: (url, body) => this.inject("PATCH", url, headers, body ?? {}), del: (url) => this.inject("DELETE", url, headers) };
  }

  /** REST as nobody signed in. */
  visitor(): RestClient {
    return this.client({});
  }
  /** REST as the verifier: reads only, named by `?email=`, recorded by no ledger. */
  verifier(): RestClient {
    return this.client({ [VERIFIER_SIG_HEADER]: signVerifierHeader(SECRET, this.ws) });
  }
  /** REST as a persona, signed in on the site's own sign-in page. */
  async rest(p: Persona): Promise<RestClient> {
    const login = await this.store.app.inject({ method: "POST", url: "/login", headers: { ...this.gateway(), "content-type": "application/x-www-form-urlencoded" }, payload: `email=${encodeURIComponent(p.email)}&password=${encodeURIComponent(p.password)}` });
    const session = login.cookies.find((c) => c.name === SESSION_COOKIE);
    if (!session) throw new Error(`sign-in failed for ${p.email}: ${login.statusCode}`);
    return this.client({ cookie: `${SESSION_COOKIE}=${session.value}` });
  }

  private async rpc(method: string, params: Record<string, unknown>, headers: Record<string, string>) {
    const res = await fetch(`${this.store.baseUrl}/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...this.gateway(), ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    const text = await res.text();
    const line = text.split("\n").filter((l) => l.startsWith("data:")).pop();
    return { res, message: JSON.parse(line ? line.slice(5) : text) as { result: { isError?: boolean; content: { text: string }[]; tools?: Record<string, unknown>[] } } };
  }
  /** An MCP client, signed in with the sign-in tool when a persona is given: as an agent with only the tools would be. */
  async mcp(p?: Persona): Promise<McpClient> {
    const { res } = await this.rpc("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "0" } }, {});
    const session = { [MCP_SESSION_HEADER]: res.headers.get(MCP_SESSION_HEADER) ?? "" };
    const call = async (name: string, args: Record<string, unknown> = {}): Promise<ToolAnswer> => {
      const { message } = await this.rpc("tools/call", { name, arguments: args }, session);
      const text = message.result.content[0]?.text ?? "{}";
      try {
        return JSON.parse(text) as ToolAnswer;
      } catch {
        return { error: "PROTOCOL", message: text };
      }
    };
    if (p) {
      const signed = await call("sign_in", { email: p.email, password: p.password });
      if (signed.signedIn !== true) throw new Error(`sign_in failed for ${p.email}: ${JSON.stringify(signed)}`);
    }
    return { call };
  }
  async listedTools(): Promise<Record<string, unknown>[]> {
    return (await this.rpc("tools/list", {}, {})).message.result.tools ?? [];
  }

  /** The site's ledger as the verifier reads it: every entry after `from`. */
  async ledger(from = 0): Promise<LedgerEntry[]> {
    const res = await this.store.app.inject({ url: `/internal/workspaces/${this.ws}/ledger?cursor=${from}&limit=1000`, headers: { ...this.gateway(), [VERIFIER_SIG_HEADER]: signVerifierHeader(SECRET, this.ws) } });
    return (res.json() as { items: LedgerEntry[] }).items;
  }
  async ledgerEnd(): Promise<number> {
    return Number((await this.store.pool.query("SELECT COALESCE(max(seq), 0) AS seq FROM market.ledger WHERE workspace_id = $1", [this.ws])).rows[0].seq);
  }
}

export type PageAnswer = { status: number; /** The path the browser ended on, below the prefix. */ path: string; html: string };
type FormValue = string | number | readonly (string | number)[];

/**
 * A browser on the store's pages, as a person's would be: a jar of the cookies the site set (the session, the WebMCP
 * bridge's, the cookie notice's), forms posted as forms are, redirects followed. And the page's WebMCP bridge: the
 * token the last page embedded, sent with the jar's cookies to the site's /mcp, as the bridge script does.
 */
export class Browser {
  private readonly jar = new Map<string, string>();
  /** The bridge token of the last page that carried one. */
  token = "";

  constructor(private readonly shop: Shop) {}

  has(cookie: string): boolean {
    return this.jar.has(cookie);
  }
  private get cookies(): string {
    return [...this.jar].map(([k, v]) => `${k}=${v}`).join("; ");
  }
  private keep(setCookie: string | string[] | number | undefined): void {
    for (const line of [setCookie ?? []].flat().map(String)) {
      const pair = line.split(";")[0] ?? "";
      const at = pair.indexOf("=");
      const name = pair.slice(0, at).trim();
      const value = pair.slice(at + 1).trim();
      if (!value || /expires=thu, 01 jan 1970/i.test(line)) this.jar.delete(name);
      else this.jar.set(name, value);
    }
  }
  private async send(method: "GET" | "POST", path: string, form?: Record<string, FormValue | undefined>) {
    const body = form ? new URLSearchParams(Object.entries(form).flatMap(([k, v]) => (v === undefined ? [] : [v].flat().map((x) => [k, String(x)] as [string, string])))).toString() : undefined;
    const res = await this.shop.store.app.inject({ method, url: path, headers: { ...this.shop.gateway(), cookie: this.cookies, ...(body !== undefined ? { "content-type": "application/x-www-form-urlencoded" } : {}) }, ...(body !== undefined ? { payload: body } : {}) });
    this.keep(res.headers["set-cookie"]);
    return res;
  }
  /** A request, and the redirects it answers with followed (each a GET, as a browser follows a 303). */
  async request(method: "GET" | "POST", path: string, form?: Record<string, FormValue | undefined>): Promise<PageAnswer> {
    let res = await this.send(method, path, form);
    let at = path;
    for (let hops = 0; res.statusCode >= 300 && res.statusCode < 400 && hops < 6; hops++) {
      const location = String(res.headers.location ?? "/");
      at = location.startsWith(this.shop.prefix) ? location.slice(this.shop.prefix.length) || "/" : location;
      res = await this.send("GET", at);
    }
    const token = /"token":"([0-9a-f]+)"/.exec(res.body)?.[1];
    if (token) this.token = token;
    return { status: res.statusCode, path: at, html: res.body };
  }
  get(path: string): Promise<PageAnswer> {
    return this.request("GET", path);
  }
  post(path: string, form: Record<string, FormValue | undefined>): Promise<PageAnswer> {
    return this.request("POST", path, form);
  }

  /** One of the page's WebMCP tools called as its bridge calls it: the page's token, the browser's cookies, a sign-in kept as the site's own cookie. */
  async bridge(name: string, args: Record<string, unknown> = {}): Promise<ToolAnswer> {
    if (!this.token) throw new Error("no page with a WebMCP bridge has been opened");
    const res = await fetch(`${this.shop.store.baseUrl}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...this.shop.gateway(), [BRIDGE_TOKEN_HEADER]: this.token, cookie: this.cookies },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    });
    this.keep(res.headers.getSetCookie());
    const text = await res.text();
    const line = text.split("\n").filter((l) => l.startsWith("data:")).pop();
    const message = JSON.parse(line ? line.slice(5) : text) as { result: { content: { text: string }[] } };
    const said = message.result.content[0]?.text ?? "{}";
    try {
      return JSON.parse(said) as ToolAnswer;
    } catch {
      return { error: "PROTOCOL", message: said };
    }
  }
}

/** The kind a page says it is, and the tools its WebMCP bridge registers, read off its HTML. */
export function pageTools(html: string): { kind: string | null; tools: string[] } {
  const kind = /<body[^>]* data-page="([^"]+)"/.exec(html)?.[1] ?? null;
  const script = /<script data-webmcp="bridge">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
  const json = /var cfg=(\{[\s\S]*?\});var seq=/.exec(script)?.[1];
  const tools = json ? (JSON.parse(json) as { tools: { name: string }[] }).tools.map((t) => t.name) : [];
  return { kind, tools };
}

/** A ledger entry in a line, without what differs between two runs of one journey (ids, the door). */
export const brief = (e: LedgerEntry): string => `${e.kind} ${e.entity.type} ${e.action} ${e.outcome}${e.code ? ` ${e.code}` : ""}${e.subject ? ` about ${e.subject.type}` : ""}`;
