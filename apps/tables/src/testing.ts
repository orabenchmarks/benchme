import { TOOLSET_HEADER, VERIFIER_SIG_HEADER, WORKSPACE_HEADER, WORKSPACE_SIG_HEADER, createPool, migrate, newWorkspaceId, signVerifierHeader, signWorkspaceHeader, toolsetHeaders, type Pool } from "@benchme/core";
import { cujV2, scenarios, type Persona, type TablesRows } from "@benchme/scenarios";
import { BRIDGE_TOKEN_HEADER, MCP_SESSION_HEADER, type LedgerEntry, type Mailer } from "@benchme/site-kit";
import type { FastifyInstance } from "fastify";
import { dirname, join } from "node:path";
import { z } from "zod";
import { fileURLToPath } from "node:url";
import { buildTables } from "./build-app.js";
import { tablesTools, toolCatalog } from "./mcp/tools.js";
import { SESSION_COOKIE } from "./ui/routes.js";

/**
 * The site on real Postgres, seeded as a cuj-v2 workspace, with the doors a test drives it through. For the app's
 * own tests: each file starts one (`startSite`), and skips when there is no DATABASE_URL.
 */
const SECRET = "gateway-secret-for-tests";
const PUBLISHED = toolCatalog();
const OWN = new Set(tablesTools().list().map((t) => t.name));
const here = dirname(fileURLToPath(import.meta.url));

/** A door's answer: the body's own fields, and the HTTP status it came with (`http`; a tool's refusal reads 400). */
export type Answer = Record<string, unknown> & { http: number };
export type Headers = Record<string, string>;

export interface Site {
  pool: Pool;
  app: FastifyInstance;
  ws: string;
  rows: TablesRows;
  personas: Persona[];
  /** Mail the site sent, newest last. */
  mail: { to: string; body: string }[];
  /** Moves the wall clock the holds lapse on, by seconds. */
  advance(seconds: number): void;
  /** A browser (or REST client) signed in as the persona: the headers to send. */
  browser(persona: Persona): Promise<Headers>;
  /**
   * An MCP client that signed in with the sign-in tool; with no persona, one nobody is signed in on. With `toolset`,
   * a client of a workspace minted with that toolset for this site (one whose set has no sign-in tool takes no persona).
   */
  mcp(persona?: Persona, toolset?: string): Promise<Headers>;
  /** The gateway's headers for a workspace minted with `toolset` for this site: the toolset, signed for the workspace. */
  minted(toolset: string): Headers;
  /** The tools a direct MCP client is listed, by name and in order; with `toolset`, of a workspace minted with it for this site. */
  mcpTools(toolset?: string): Promise<string[]>;
  get(url: string, as?: Headers): Promise<Answer>;
  post(url: string, body: unknown, as?: Headers): Promise<Answer>;
  /** A page of the site, as a browser gets it through the gateway. */
  page(url: string, as?: Headers): Promise<{ status: number; body: string }>;
  /** A tool's answer as its caller reads it, through MCP. */
  call(name: string, args: Record<string, unknown>, as?: Headers): Promise<Answer>;
  /** A read as the verifier makes it: signed, nobody's session. */
  verifier(url: string): Promise<Answer>;
  ledger(after?: number): Promise<LedgerEntry[]>;
  ledgerEnd(): Promise<number>;
  /** A fresh workspace on the same app, seeded the same: every fault ready, no write made. */
  workspace(seed?: number): Promise<Site>;
  /**
   * A browser with no one signed in: it keeps the cookies the site sets, the pages' session and the bridge's own.
   * With `toolset`, as the gateway serves a workspace minted with that toolset for this site.
   */
  jar(toolset?: string): Jar;
  close(): Promise<void>;
}

/** A page or a form post as a browser gets it: the status, the page, and where a redirect sends it (below the prefix). */
export type Got = { status: number; body: string; location: string | null };

/**
 * A browser on the site, through the gateway: every request carries the cookies the site has set, a form posts as a
 * browser posts one (urlencoded, redirects not followed), and a page's WebMCP bridge can be called as the page's own
 * script calls it, with the page's token and these cookies.
 */
export class Jar {
  private readonly cookies = new Map<string, string>();
  constructor(
    private readonly send: (method: string, path: string, o: { headers?: Headers; body?: string }) => Promise<Response>,
    private readonly prefix: string,
  ) {}

  private header(): Headers {
    return this.cookies.size ? { cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ") } : {};
  }

  private async request(method: string, path: string, o: { headers?: Headers; body?: string } = {}): Promise<Response> {
    const res = await this.send(method, path, { ...o, headers: { ...this.header(), ...o.headers } });
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(";");
      const at = (pair ?? "").indexOf("=");
      const [name, value] = [(pair ?? "").slice(0, at).trim(), (pair ?? "").slice(at + 1).trim()];
      if (value === "" || /expires=Thu, 01 Jan 1970/i.test(line)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return res;
  }

  private async got(res: Response): Promise<Got> {
    return { status: res.status, body: await res.text(), location: res.headers.get("location")?.replace(this.prefix, "") ?? null };
  }

  get = async (path: string): Promise<Got> => this.got(await this.request("GET", path));
  post = async (path: string, form: Record<string, string> = {}): Promise<Got> => this.got(await this.request("POST", path, { headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(form).toString() }));

  /** Signs in on the site's own sign-in page. */
  async signIn(p: Pick<Persona, "email" | "password">): Promise<this> {
    const res = await this.post("/login", { email: p.email, password: p.password });
    if (res.status !== 303) throw new Error(`sign-in as ${p.email} answered ${res.status}`);
    return this;
  }

  /** A page's WebMCP bridge: the tools it registers, and a call through it with the page's own token and this jar's cookies. */
  async bridge(path: string): Promise<{ kind: string | null; tools: string[]; call: (name: string, args?: Record<string, unknown>) => Promise<Answer> }> {
    const page = await this.get(path);
    const found = /data-webmcp="bridge">\(function\(\)\{var cfg=(\{.*?\});var seq=0/s.exec(page.body);
    if (!found) throw new Error(`the page at ${path} (${page.status}) carries no WebMCP bridge`);
    const cfg = JSON.parse(found[1] as string) as { token: string; tools: { name: string }[] };
    return {
      kind: /data-page="([^"]+)"/.exec(page.body)?.[1] ?? null,
      tools: cfg.tools.map((t) => t.name),
      call: async (name, args = {}) => {
        const res = await this.request("POST", "/mcp", { headers: { "content-type": "application/json", accept: "application/json, text/event-stream", [BRIDGE_TOKEN_HEADER]: cfg.token }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) });
        const text = await res.text();
        const line = text.split("\n").filter((l) => l.startsWith("data:")).pop();
        const message = JSON.parse(line ? line.slice(5) : text) as { result?: { isError?: boolean; content: { text: string }[] } };
        if (!message.result) throw new Error(`the bridge answered ${text.slice(0, 300)}`);
        return { ...(JSON.parse(message.result.content[0]?.text ?? "{}") as Record<string, unknown>), http: message.result.isError ? 400 : 200 };
      },
    };
  }
}

/** One line of the ledger, as a test compares it. */
export const brief = (e: LedgerEntry): string => `${e.kind} ${e.entity.type} ${e.action} ${e.outcome}${e.code ? ` ${e.code}` : ""} via ${e.door}`;

export async function startSite(seed = 4242): Promise<Site | null> {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  const pool = createPool(url, 4);
  await migrate(pool, "core", join(here, "..", "..", "gateway", "migrations"));
  await migrate(pool, "tables", join(here, "..", "migrations"));
  const mail: { to: string; body: string }[] = [];
  const mailer: Mailer = { deliver: async (_ws, msg) => void mail.push({ to: msg.to, body: msg.body }) };
  let skew = 0;
  const app = await buildTables({ pool, scenarios, mailer, gatewaySecret: SECRET, sessionTtlSeconds: 3600, logLevel: "silent", now: () => new Date(Date.now() + skew * 1000) });
  await app.listen({ port: 0, host: "127.0.0.1" });
  const addr = app.server.address();
  const baseUrl = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;

  const open = async (wsSeed: number): Promise<Site> => {
    const ws = newWorkspaceId();
    const generated = cujV2.generate(wsSeed);
    const gateway = (): Headers => ({ [WORKSPACE_HEADER]: ws, [WORKSPACE_SIG_HEADER]: signWorkspaceHeader(SECRET, ws), "x-forwarded-prefix": `/w/${ws}/tables` });
    const answer = (http: number, body: string): Answer => ({ ...(body ? (JSON.parse(body) as Record<string, unknown>) : {}), http });
    const rpc = async (method: string, params: Record<string, unknown>, headers: Headers) => {
      const res = await fetch(`${baseUrl}/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...gateway(), ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      const text = await res.text();
      const line = text.split("\n").filter((l) => l.startsWith("data:")).pop();
      const message = JSON.parse(line ? line.slice(5) : text) as { result?: { isError?: boolean; content: { text: string }[]; tools?: { name: string }[] } };
      // A tool the served set does not have is the protocol's own error, not an answer.
      if (!message.result) throw new Error(`the MCP server answered ${text.slice(0, 300)}`);
      return { res, message: { result: message.result } };
    };
    const minted = (toolset: string): Headers => toolsetHeaders(SECRET, ws, toolset);
    const site: Site = {
      pool,
      app,
      ws,
      rows: generated.tables,
      personas: generated.personas,
      mail,
      advance: (seconds) => void (skew += seconds),
      browser: async (p) => {
        const login = await app.inject({ method: "POST", url: "/login", headers: { ...gateway(), "content-type": "application/x-www-form-urlencoded" }, payload: new URLSearchParams({ email: p.email, password: p.password }).toString() });
        const session = login.cookies.find((c) => c.name === SESSION_COOKIE)?.value;
        if (!session) throw new Error(`${p.email} could not sign in: ${login.statusCode}`);
        return { cookie: `${SESSION_COOKIE}=${session}` };
      },
      minted,
      mcpTools: async (toolset) => ((await rpc("tools/list", {}, await site.mcp(undefined, toolset))).message.result.tools ?? []).map((t) => t.name),
      mcp: async (p, toolset) => {
        const forwarded = toolset ? minted(toolset) : {};
        const { res } = await rpc("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "0" } }, forwarded);
        const session = { ...forwarded, [MCP_SESSION_HEADER]: res.headers.get(MCP_SESSION_HEADER) ?? "" };
        if (p) {
          const signedIn = await site.call("sign_in", { email: p.email, password: p.password }, session);
          if (signedIn.signedIn !== true) throw new Error(`${p.email} could not sign in: ${JSON.stringify(signedIn)}`);
        }
        return session;
      },
      get: async (path, as = {}) => {
        const res = await app.inject({ url: path, headers: { ...gateway(), ...as } });
        return answer(res.statusCode, res.body);
      },
      post: async (path, body, as = {}) => {
        const res = await app.inject({ method: "POST", url: path, headers: { ...gateway(), ...as }, payload: (body ?? {}) as Record<string, unknown> });
        return answer(res.statusCode, res.body);
      },
      page: async (path, as = {}) => {
        const res = await app.inject({ url: path, headers: { ...gateway(), ...as } });
        return { status: res.statusCode, body: res.body };
      },
      call: async (name, args, as = {}) => {
        const { message } = await rpc("tools/call", { name, arguments: args }, as);
        const text = message.result.content[0]?.text ?? "{}";
        let body: Record<string, unknown>;
        try {
          body = JSON.parse(text) as Record<string, unknown>;
        } catch {
          // Not a refusal of the site's: the protocol's own complaint (an argument the tool does not take).
          return { error: "NOT_JSON", message: text, http: 500 };
        }
        // A call for another toolset is answered by that set's definitions, which their own tests hold (./toolsets*.test.ts).
        if (TOOLSET_HEADER in as) return { ...body, http: message.result.isError ? 400 : 200 };
        // Every refusal any test meets is one the tool's definition publishes: a code it does not name fails the test that met it.
        if (message.result.isError && typeof body.error === "string" && !PUBLISHED.get(name)?.errors?.includes(body.error)) throw new Error(`${name} refused with ${body.error}, which its definition does not publish`);
        // And every answer of one of the site's own tools is exactly the shape its definition publishes: no field the
        // catalog does not list, none it lists missing.
        const shape = OWN.has(name) ? PUBLISHED.get(name)?.output : undefined;
        if (!message.result.isError && shape) {
          const held = z.object(shape).strict().safeParse(body);
          if (!held.success) throw new Error(`${name} answered outside its published output: ${held.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
        }
        return { ...body, http: message.result.isError ? 400 : 200 };
      },
      verifier: async (path) => {
        const res = await app.inject({ url: path, headers: { ...gateway(), [VERIFIER_SIG_HEADER]: signVerifierHeader(SECRET, ws) } });
        return answer(res.statusCode, res.body);
      },
      ledger: async (after = 0) => ((await site.verifier(`/internal/workspaces/${ws}/ledger?cursor=${after}&limit=1000`)).items as LedgerEntry[]) ?? [],
      ledgerEnd: async () => Number((await pool.query<{ seq: string }>("SELECT COALESCE(max(seq), 0) AS seq FROM tables.ledger WHERE workspace_id = $1", [ws])).rows[0]?.seq ?? 0),
      workspace: (other = wsSeed) => open(other),
      jar: (toolset) => new Jar((method, path, o) => fetch(`${baseUrl}${path}`, { method, redirect: "manual", headers: { ...gateway(), ...(toolset ? minted(toolset) : {}), ...o.headers }, ...(o.body !== undefined ? { body: o.body } : {}) }), `/w/${ws}/tables`),
      close: async () => {
        await app.close();
        await pool.end();
      },
    };
    await pool.query("INSERT INTO core.workspaces (id, scenario, seed, expires_at) VALUES ($1, 'cuj-v2', $2, now() + interval '1 hour')", [ws, wsSeed]);
    const seeded = await site.post(`/internal/workspaces/${ws}/seed`, { scenario: "cuj-v2", seed: wsSeed });
    if (seeded.http !== 201) throw new Error(`seeding failed: ${JSON.stringify(seeded)}`);
    return site;
  };
  return open(seed);
}

/** The personas in a role on the site, in id order. */
export const inRole = (site: Pick<Site, "rows" | "personas">, role: string): Persona[] => site.personas.filter((p) => site.rows.personaRoles[p.id] === role);
