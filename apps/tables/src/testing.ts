import { VERIFIER_SIG_HEADER, WORKSPACE_HEADER, WORKSPACE_SIG_HEADER, createPool, migrate, newWorkspaceId, signVerifierHeader, signWorkspaceHeader, type Pool } from "@benchme/core";
import { cujV2, scenarios, type Persona, type TablesRows } from "@benchme/scenarios";
import { MCP_SESSION_HEADER, type LedgerEntry, type Mailer } from "@benchme/site-kit";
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
  /** An MCP client that signed in with the sign-in tool; with no persona, one nobody is signed in on. */
  mcp(persona?: Persona): Promise<Headers>;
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
  close(): Promise<void>;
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
      return { res, message: JSON.parse(line ? line.slice(5) : text) as { result: { isError?: boolean; content: { text: string }[] } } };
    };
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
      mcp: async (p) => {
        const { res } = await rpc("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "0" } }, {});
        const session = { [MCP_SESSION_HEADER]: res.headers.get(MCP_SESSION_HEADER) ?? "" };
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
