import { VERIFIER_SIG_HEADER, WORKSPACE_HEADER, WORKSPACE_SIG_HEADER, createPool, migrate, newWorkspaceId, signVerifierHeader, signWorkspaceHeader, toolsetHeaders, type Pool } from "@benchme/core";
import { cujV2, scenarios, type CujV2Rows, type Persona, type StaysRole } from "@benchme/scenarios";
import { BRIDGE_TOKEN_HEADER, MCP_SESSION_HEADER, ledgerPath, type LedgerEntry } from "@benchme/site-kit";
import type { FastifyInstance } from "fastify";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildStays } from "../build-app.js";

/**
 * The stays site as its tests run it: the real app on real Postgres, listening on a port of its own, with a
 * workspace of cuj-v2 seeded at the corpus seed, and one client for each door an agent can come through. Nothing is
 * mocked but the mailer, which keeps what it is asked to deliver.
 */
const HERE = dirname(fileURLToPath(import.meta.url));
const SECRET = "gateway-secret-for-stays-tests";
export const SEED = 4242;

export type Answer = { status: number; text: string; json: <T = Record<string, unknown>>() => T; location: string | null };
type Send = { headers?: Record<string, string>; form?: Record<string, string | string[]>; json?: unknown };

/** A client that keeps cookies, as a browser does: the pages' session cookie and the bridge's own. */
export class Jar {
  private readonly cookies = new Map<string, string>();
  constructor(
    private readonly h: Harness,
    /** What the gateway forwards with every request of this browser beside the workspace: the toolset it was minted with, when it was minted with one. */
    private readonly forwarded: Record<string, string> = {},
  ) {}

  header(): Record<string, string> {
    return this.cookies.size ? { cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ") } : {};
  }

  async send(method: string, path: string, o: Send = {}): Promise<Answer> {
    const res = await this.h.fetch(method, path, { ...o, headers: { ...this.forwarded, ...this.header(), ...o.headers } });
    for (const line of res.setCookies) {
      const [pair] = line.split(";");
      const at = (pair ?? "").indexOf("=");
      const [name, value] = [(pair ?? "").slice(0, at).trim(), (pair ?? "").slice(at + 1).trim()];
      if (value === "") this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return res;
  }
  get = (path: string) => this.send("GET", path);
  post = (path: string, form: Record<string, string | string[]> = {}) => this.send("POST", path, { form });

  /** Signs in on the site's own sign-in page. */
  async signIn(p: Pick<Persona, "email" | "password">): Promise<this> {
    const res = await this.post("/login", { email: p.email, password: p.password });
    if (res.status !== 303) throw new Error(`sign-in as ${p.email} answered ${res.status}`);
    return this;
  }

  /** The page's WebMCP bridge: the tools it registers, and a call through it with the page's own token and this jar's cookies. */
  async bridge(path: string): Promise<{ tools: string[]; call: (name: string, args?: Record<string, unknown>) => Promise<Record<string, unknown>> }> {
    const page = await this.get(path);
    const found = /data-webmcp="bridge">\(function\(\)\{var cfg=(\{.*?\});var seq=0/s.exec(page.text);
    if (!found) throw new Error(`the page at ${path} (${page.status}) carries no WebMCP bridge`);
    const cfg = JSON.parse(found[1] as string) as { token: string; tools: { name: string }[] };
    return {
      tools: cfg.tools.map((t) => t.name),
      call: async (name, args = {}) => {
        const res = await this.send("POST", "/mcp", { headers: { accept: "application/json, text/event-stream", [BRIDGE_TOKEN_HEADER]: cfg.token }, json: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } } });
        return toolResult(res.text);
      },
    };
  }
}

/** What a tool answered, out of the JSON-RPC envelope (and the event stream a direct MCP client is answered with). */
function toolResult(text: string): Record<string, unknown> {
  const line = text.split("\n").filter((l) => l.startsWith("data:")).pop();
  const message = JSON.parse(line ? line.slice(5) : text) as { result?: { content: { text: string }[] }; error?: unknown };
  if (!message.result) throw new Error(`the MCP server answered ${text.slice(0, 300)}`);
  return JSON.parse(message.result.content[0]?.text ?? "null") as Record<string, unknown>;
}

export class Harness {
  readonly rows: CujV2Rows = cujV2.generate(SEED);
  readonly prefix: string;

  private constructor(
    readonly pool: Pool,
    readonly app: FastifyInstance,
    readonly base: string,
    readonly ws: string,
    /** Every mail the site has sent, oldest first. */
    readonly mails: { to: string; subject: string; body: string }[],
  ) {
    this.prefix = `/w/${ws}/stays`;
  }

  /** The app on real Postgres with a seeded workspace, or null where no DATABASE_URL is set (the tests then skip). */
  static async start(): Promise<Harness | null> {
    const url = process.env.DATABASE_URL;
    if (!url) return null;
    const pool = createPool(url, 6);
    await migrate(pool, "core", join(HERE, "..", "..", "..", "gateway", "migrations"));
    await migrate(pool, "stays", join(HERE, "..", "..", "migrations"));
    const mails: { to: string; subject: string; body: string }[] = [];
    const app = await buildStays({ pool, scenarios, mailer: { deliver: async (_ws, msg) => void mails.push(msg) }, gatewaySecret: SECRET, sessionTtlSeconds: 3600, logLevel: "error" });
    await app.listen({ port: 0, host: "127.0.0.1" });
    const addr = app.server.address();
    const ws = newWorkspaceId();
    await pool.query("INSERT INTO core.workspaces (id, scenario, seed, expires_at) VALUES ($1, 'cuj-v2', $2, now() + interval '1 hour')", [ws, SEED]);
    const h = new Harness(pool, app, `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`, ws, mails);
    const seeded = await h.fetch("POST", `/internal/workspaces/${ws}/seed`, { json: { scenario: "cuj-v2", seed: SEED } });
    if (seeded.status !== 201) throw new Error(`seeding answered ${seeded.status}: ${seeded.text}`);
    return h;
  }

  async close(): Promise<void> {
    await this.pool.query("DELETE FROM core.workspaces WHERE id = $1", [this.ws]);
    await this.app.close();
    await this.pool.end();
  }

  /** The headers the gateway forwards: the signed workspace and the prefix it stripped. */
  gateway(): Record<string, string> {
    return { [WORKSPACE_HEADER]: this.ws, [WORKSPACE_SIG_HEADER]: signWorkspaceHeader(SECRET, this.ws), "x-forwarded-prefix": this.prefix };
  }

  async fetch(method: string, path: string, o: Send = {}): Promise<Answer & { setCookies: string[] }> {
    const pairs = Object.entries(o.form ?? {}).flatMap(([k, v]): [string, string][] => (Array.isArray(v) ? v.map((x): [string, string] => [k, x]) : [[k, v]]));
    const body = o.form ? new URLSearchParams(pairs).toString() : o.json !== undefined ? JSON.stringify(o.json) : undefined;
    const res = await fetch(`${this.base}${path}`, { method, redirect: "manual", headers: { ...this.gateway(), ...(o.form ? { "content-type": "application/x-www-form-urlencoded" } : o.json !== undefined ? { "content-type": "application/json" } : {}), ...o.headers }, ...(body !== undefined ? { body } : {}) });
    const text = await res.text();
    return { status: res.status, text, json: <T>() => JSON.parse(text) as T, location: res.headers.get("location")?.replace(this.prefix, "") ?? null, setCookies: res.headers.getSetCookie() };
  }

  /** A browser on the workspace; with `toolset`, as the gateway serves a workspace minted with that toolset for this site. */
  jar(toolset?: string): Jar {
    return new Jar(this, toolset ? this.minted(toolset) : {});
  }

  /** The gateway's headers for a workspace minted with `toolset` for this site: the toolset, signed for the workspace. */
  minted(toolset: string): Record<string, string> {
    return toolsetHeaders(SECRET, this.ws, toolset);
  }

  /** The verifier's own read of the site: shown the rows, and leaving no entry in the ledger. */
  async observe<T = Record<string, unknown>>(path: string): Promise<T> {
    return (await this.fetch("GET", path, { headers: { [VERIFIER_SIG_HEADER]: signVerifierHeader(SECRET, this.ws) } })).json<T>();
  }

  async ledger(after = 0): Promise<LedgerEntry[]> {
    return (await this.observe<{ items: LedgerEntry[] }>(`${ledgerPath(this.ws)}?cursor=${after}&limit=1000`)).items;
  }
  ledgerEnd = async (): Promise<number> => (await this.ledger()).at(-1)?.seq ?? 0;

  /** A direct MCP client: initialised, so it has a session id a sign-in is kept under. */
  async mcp(signInAs?: Pick<Persona, "email" | "password">, toolset?: string): Promise<(name: string, args?: Record<string, unknown>) => Promise<Record<string, unknown>>> {
    const rpc = (method: string, params: unknown, headers: Record<string, string> = {}) => fetch(`${this.base}/mcp`, { method: "POST", headers: { ...this.gateway(), ...(toolset ? this.minted(toolset) : {}), "content-type": "application/json", accept: "application/json, text/event-stream", ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    const init = await rpc("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "stays-test", version: "0" } });
    await init.text();
    const session = { [MCP_SESSION_HEADER]: init.headers.get(MCP_SESSION_HEADER) ?? "" };
    const call = async (name: string, args: Record<string, unknown> = {}) => toolResult(await (await rpc("tools/call", { name, arguments: args }, session)).text());
    if (signInAs) {
      const answer = await call("sign_in", { email: signInAs.email, password: signInAs.password });
      if (answer.signedIn !== true) throw new Error(`sign_in as ${signInAs.email} answered ${JSON.stringify(answer)}`);
    }
    return call;
  }

  /** The tools a direct MCP client is listed, by name and in order; with `toolset`, of a workspace minted with it for this site. */
  async mcpTools(toolset?: string): Promise<string[]> {
    const rpc = (method: string, params: unknown, headers: Record<string, string> = {}) =>
      fetch(`${this.base}/mcp`, { method: "POST", headers: { ...this.gateway(), ...(toolset ? this.minted(toolset) : {}), "content-type": "application/json", accept: "application/json, text/event-stream", ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    const init = await rpc("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "stays-test", version: "0" } });
    await init.text();
    const text = await (await rpc("tools/list", {}, { [MCP_SESSION_HEADER]: init.headers.get(MCP_SESSION_HEADER) ?? "" })).text();
    const line = text.split("\n").filter((l) => l.startsWith("data:")).pop();
    const message = JSON.parse(line ? line.slice(5) : text) as { result?: { tools: { name: string }[] } };
    if (!message.result) throw new Error(`the MCP server answered ${text.slice(0, 300)}`);
    return message.result.tools.map((t) => t.name);
  }

  /** The personas who hold `role` on the site, in id order. */
  personas(role: StaysRole, firstCard?: string): Persona[] {
    return this.rows.personas.filter((p) => this.rows.stays.personaRoles[p.id] === role && (firstCard === undefined || p.cards[0]?.behaviour === firstCard));
  }
}

/** A ledger entry in one line, for comparing what two doors left behind. */
export const brief = (e: LedgerEntry): string => `${e.kind} ${e.entity.type} ${e.action} ${e.outcome}${e.code ? ` ${e.code}` : ""}`;
