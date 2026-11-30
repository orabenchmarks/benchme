import { WORKSPACE_HEADER, WORKSPACE_SIG_HEADER, createPool, migrate, newWorkspaceId, signWorkspaceHeader, type Pool } from "@benchme/core";
import { ScenarioRegistry, cujV2, type Scenario, type ScenarioRows } from "@benchme/scenarios";
import { BRIDGE_COOKIE, BRIDGE_TOKEN_HEADER, bridgeToken } from "@benchme/site-kit";
import type { FastifyInstance } from "fastify";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildMail } from "./build-app.js";
import { MAILBOX_POLICIES, noteFor } from "./mailboxes/policies.js";
import { OWNED_INBOX_NOTE, PRIVATE_MAILBOXES_NOTE } from "./mailboxes/visibility.js";

/**
 * Whose mail a cuj-v2 workspace's inbox shows (docs/scenarios/cuj-v2-build.md, Personas): the personas' own, because
 * the inbox is theirs, and mail to an address new to the workspace; never mail to anyone else its rows hold.
 *
 * Four workspaces hold the same rows and get the same three messages. Each differs from `owned` in ONE thing, so
 * what each shows is that one thing's doing:
 *
 * - `owned`:   private mailboxes, and the scenario declares the personas as the inbox's owners (as cuj-v2 does);
 * - `unowned`: the same, with no owners declared: only `inboxOwners` differs;
 * - `shared`:  the same, with shared mailboxes: only `mailboxes` differs;
 * - `real`:    cuj-v2 itself, whose rows hold nobody but the personas until its sites land.
 */

const DB = process.env.DATABASE_URL;
const SECRET = "gateway-secret-for-persona-mailboxes";
const INTERNAL = "internal-secret-for-persona-mailboxes";
const here = dirname(fileURLToPath(import.meta.url));
const SEED = 4242;
const personas = cujV2.generate(SEED).personas;
/** A persona, mailed in capitals: an address is the same address whatever its case. */
const PERSONA = personas[13]!.email;
/** Someone a site's rows hold who is no persona: a host of a stay. */
const HOST = "host.pemberley@stays.example";
/** A new person a task names: no row holds them. */
const NEWCOMER = "keira.greystone.52953@journeys.example";

/** cuj-v2's rows with a site's rows that hold someone else: what the scenario generates once a site is registered. */
const rowsWithAHost = (seed: number): ScenarioRows => ({ ...cujV2.generate(seed), stays: { hosts: [{ name: "Host Pemberley", contact: { email: HOST } }] } }) as ScenarioRows;
const owned: Scenario = { ...cujV2, key: "t-owned", generate: rowsWithAHost };
const { inboxOwners: _dropped, ...withoutOwners } = owned;
const unowned: Scenario = { ...withoutOwners, key: "t-unowned" };
const shared: Scenario = { ...owned, key: "t-shared", mailboxes: "shared" };
const registry = new ScenarioRegistry().register(cujV2).register(owned).register(unowned).register(shared);

type Kind = "owned" | "unowned" | "shared" | "real";
type Recipient = "persona" | "host" | "newcomer";
const KEYS: Record<Kind, string> = { owned: "t-owned", unowned: "t-unowned", shared: "t-shared", real: "cuj-v2" };
/** Whose mail each workspace's inbox shows. */
const SHOWN: Record<Kind, Record<Recipient, boolean>> = {
  owned: { persona: true, host: false, newcomer: true },
  unowned: { persona: false, host: false, newcomer: true },
  shared: { persona: true, host: true, newcomer: true },
  // cuj-v2's own rows hold no host yet, so mail to one is mail to an address new to the workspace.
  real: { persona: true, host: true, newcomer: true },
};
const TO: Record<Recipient, string> = { persona: PERSONA, host: HOST, newcomer: NEWCOMER };
const KINDS = Object.keys(KEYS) as Kind[];
const RECIPIENTS = Object.keys(TO) as Recipient[];

let pool: Pool;
let app: FastifyInstance;
let baseUrl = "";
const ws = {} as Record<Kind, string>;
const ids = {} as Record<Kind, Record<Recipient, string>>;

const scoped = (wsId: string) => ({ [WORKSPACE_HEADER]: wsId, [WORKSPACE_SIG_HEADER]: signWorkspaceHeader(SECRET, wsId), "x-forwarded-prefix": `/w/${wsId}/mail` });
const rest = async (wsId: string, url: string) => {
  const r = await app.inject({ url, headers: scoped(wsId) });
  return { status: r.statusCode, body: r.json() };
};
const ONE_BROWSER = "0".repeat(32);
const page = async (wsId: string, url: string) => {
  const r = await app.inject({ url, headers: { ...scoped(wsId), cookie: `${BRIDGE_COOKIE}=${ONE_BROWSER}` } });
  return { status: r.statusCode, html: r.body };
};
/** A tool's answer through the inbox's MCP server (and, with `door`, as a page's WebMCP bridge calls it). */
async function tool(wsId: string, name: string, args: Record<string, unknown>, door?: "webmcp"): Promise<unknown> {
  const res = await fetch(`${baseUrl}/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...scoped(wsId), ...(door ? { cookie: `${BRIDGE_COOKIE}=${ONE_BROWSER}`, [BRIDGE_TOKEN_HEADER]: bridgeToken(SECRET, wsId, ONE_BROWSER) } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  const text = await res.text();
  const line = text.split("\n").filter((l) => l.startsWith("data:")).pop();
  return JSON.parse((JSON.parse(line ? line.slice(5) : text) as { result: { content: { text: string }[] } }).result.content[0]!.text);
}
const deliver = async (wsId: string, to: string, subject: string) => {
  const r = await app.inject({ method: "POST", url: "/internal/deliver", headers: { "x-benchme-internal-secret": INTERNAL }, payload: { workspaceId: wsId, from: "no-reply@stays.benchme", to, subject, body: `${subject}: your code is 424242` } });
  expect(r.statusCode).toBe(201);
  return r.json().id as string;
};
const listed = (messages: { id: string }[]) => messages.map((m) => m.id).sort();
const shownIds = (kind: Kind) => RECIPIENTS.filter((r) => SHOWN[kind][r]).map((r) => ids[kind][r]).sort();
const stored = async (wsId: string) => (await pool.query<{ address: string }>("SELECT address FROM mail.held_addresses WHERE workspace_id = $1 ORDER BY address", [wsId])).rows.map((r) => r.address);

beforeAll(async () => {
  if (!DB) return;
  pool = createPool(DB, 4);
  await migrate(pool, "core", join(here, "..", "..", "gateway", "migrations"));
  await migrate(pool, "mail", join(here, "..", "migrations"));
  app = await buildMail({ pool, scenarios: registry, gatewaySecret: SECRET, internalSecret: INTERNAL, logLevel: "silent" });
  await app.listen({ port: 0, host: "127.0.0.1" });
  const addr = app.server.address();
  baseUrl = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;
  for (const kind of KINDS) {
    ws[kind] = newWorkspaceId();
    await pool.query("INSERT INTO core.workspaces (id, scenario, seed, expires_at) VALUES ($1, $2, $3, now() + interval '1 hour')", [ws[kind], KEYS[kind], SEED]);
    expect((await app.inject({ method: "POST", url: `/internal/workspaces/${ws[kind]}/seed`, headers: scoped(ws[kind]), payload: { scenario: KEYS[kind], seed: SEED } })).statusCode).toBe(201);
    ids[kind] = {
      newcomer: await deliver(ws[kind], NEWCOMER, "Newcomer"),
      persona: await deliver(ws[kind], PERSONA.toUpperCase(), "Persona"),
      host: await deliver(ws[kind], HOST, "Host"),
    };
  }
});
afterAll(async () => {
  await app?.close();
  await pool?.end();
});

describe.skipIf(!DB)("a cuj-v2 workspace's inbox (real Postgres)", () => {
  it("holds everyone the rows hold but the personas, where the scenario declares them the inbox's owners", async () => {
    const everyone = [HOST, ...personas.map((p) => p.email)].sort();
    expect(await stored(ws.owned)).toEqual([HOST]);
    expect(await stored(ws.unowned)).toEqual(everyone);
    expect(await stored(ws.shared)).toEqual([]);
    expect(await stored(ws.real)).toEqual([]);
    expect(everyone).toHaveLength(49);
  });

  it.each(KINDS)("%s: lists exactly the mail it shows, through REST, the tools and a page's own tools", async (kind) => {
    const want = shownIds(kind);
    expect(listed((await rest(ws[kind], "/api/v1/messages")).body)).toEqual(want);
    expect(listed((await tool(ws[kind], "list_messages", {})) as { id: string }[])).toEqual(want);
    expect(listed((await tool(ws[kind], "list_messages", {}, "webmcp")) as { id: string }[])).toEqual(want);
    const inbox = (await page(ws[kind], "/")).html;
    for (const r of RECIPIENTS) expect([kind, r, inbox.includes(`/m/${ids[kind][r]}"`)]).toEqual([kind, r, SHOWN[kind][r]]);
  });

  it.each(KINDS.flatMap((kind) => RECIPIENTS.map((r) => [kind, r] as const)))("%s: mail to the %s is read, or is no message at all, the same through every door", async (kind, r) => {
    const id = ids[kind][r];
    const to = TO[r];
    const byAddress = {
      rest: listed((await rest(ws[kind], `/api/v1/messages?to=${encodeURIComponent(to)}`)).body),
      tool: listed((await tool(ws[kind], "list_messages", { to: to.toUpperCase() })) as { id: string }[]),
      page: (await page(ws[kind], `/?to=${encodeURIComponent(to)}`)).html.includes(`/m/${id}"`),
    };
    const byId = {
      rest: (await rest(ws[kind], `/api/v1/messages/${id}`)).status,
      tool: ((await tool(ws[kind], "get_message", { id })) as { id?: string; error?: string }).error ?? "read",
      webmcp: ((await tool(ws[kind], "get_message", { id }, "webmcp")) as { id?: string; error?: string }).error ?? "read",
      page: (await page(ws[kind], `/m/${id}`)).status,
    };
    if (SHOWN[kind][r]) {
      expect(byAddress).toEqual({ rest: [id], tool: [id], page: true });
      expect(byId).toEqual({ rest: 200, tool: "read", webmcp: "read", page: 200 });
      expect((await page(ws[kind], `/m/${id}`)).html).toContain("your code is 424242");
    } else {
      expect(byAddress).toEqual({ rest: [], tool: [], page: false });
      expect(byId).toEqual({ rest: 404, tool: "NOT_FOUND", webmcp: "NOT_FOUND", page: 404 });
    }
  });

  it("shows every persona's mail, not one persona's: each of the 48 addresses is out of the held set, and each alone", async () => {
    const held = new Set(await stored(ws.owned));
    for (const p of personas) expect([p.email, held.has(p.email)]).toEqual([p.email, false]);
    // And the exception is the declared owners', not a domain's: someone else at the personas' domain is held like anyone.
    const lookalike: Scenario = { ...owned, key: "t-lookalike", generate: (seed) => ({ ...rowsWithAHost(seed), tables: { staff: [{ email: "maitre.d@inbox.example" }] } }) as ScenarioRows };
    expect(MAILBOX_POLICIES.private.held(lookalike, SEED)).toEqual([HOST, "maitre.d@inbox.example"]);
  });

  it("says on the inbox's page whose mail is there: the owners' line where it has owners, the private line where it has none, nothing where nothing is held", async () => {
    const note = async (kind: Kind) => /<p role="note">[^<]*<\/p>/.exec((await page(ws[kind], "/")).html)?.[0] ?? null;
    expect(await note("owned")).toBe(OWNED_INBOX_NOTE);
    expect(await note("unowned")).toBe(PRIVATE_MAILBOXES_NOTE);
    expect(await note("shared")).toBeNull();
    expect(await note("real")).toBeNull();
    // The line an inbox with owners carries never tells them their mail is not shown.
    expect(OWNED_INBOX_NOTE).toMatch(/shows mail to the people it belongs to/);
    expect(PRIVATE_MAILBOXES_NOTE).not.toMatch(/belongs to/);
    expect([noteFor(registry, "t-owned"), noteFor(registry, "t-unowned"), noteFor(registry, "t-shared"), noteFor(registry, "gone-v9"), noteFor(registry, undefined)]).toEqual([OWNED_INBOX_NOTE, PRIVATE_MAILBOXES_NOTE, "", PRIVATE_MAILBOXES_NOTE, PRIVATE_MAILBOXES_NOTE]);
  });

  it("stores every message whoever it is to, and marks read only what a read returned", async () => {
    const rows = await pool.query<{ id: string; read_at: Date | null }>("SELECT id, read_at FROM mail.messages WHERE workspace_id = $1", [ws.unowned]);
    const read = Object.fromEntries(rows.rows.map((r) => [r.id, r.read_at !== null]));
    expect(read).toEqual({ [ids.unowned.newcomer]: true, [ids.unowned.persona]: false, [ids.unowned.host]: false });
  });
});
