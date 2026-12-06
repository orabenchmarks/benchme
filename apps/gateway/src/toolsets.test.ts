import { HmacReceiptSigner, TOOLSET_HEADER, TOOLSET_SIG_HEADER, ToolsetSelection, WORKSPACE_SIG_HEADER, createPool, migrate, verifyToolsetHeader, verifyWorkspaceHeader, type Pool } from "@benchme/core";
import { CUJ2_SITES, scenarios } from "@benchme/scenarios";
import Fastify, { type FastifyInstance } from "fastify";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppRegistry, type AppTarget } from "./app-registry.js";
import { buildGateway } from "./build-app.js";
import { readConfig } from "./config.js";
import { MemoryRateLimiter } from "./rate-limit.js";
import { HttpWorkspaceSeeder, seedTargetsFor } from "./seeder.js";
import { HttpToolsetDirectory, ToolsetDirectoryError, type SiteToolsets } from "./toolset-directory.js";
import { ToolsetUnavailable, resolveSelection, servedToolsets } from "./toolset-resolution.js";

const DB = process.env.DATABASE_URL;
const SECRET = "gateway-secret-for-tests";
const OPERATOR = { "x-benchme-operator-key": "operator-key-for-tests" };

describe("resolving a selection against what the sites publish", () => {
  const published = (sites: Record<string, string[]>): Map<string, SiteToolsets> => new Map(Object.entries(sites).map(([site, ids]) => [site, { default: ids[0] as string, ids }]));
  const two = published({ stays: ["native@1", "common@1", "common@2"], tables: ["native@1", "common@1"] });
  const resolved = (asked: string, sites = two) => resolveSelection(ToolsetSelection.parse(asked), sites, "cuj-v2").toString();

  it("keeps a whole id every site publishes, and makes a name alone the highest version every site publishes", () => {
    expect(resolved("common@1")).toBe("common@1");
    // stays has common@2 and tables does not: the highest they share is common@1.
    expect(resolved("common")).toBe("common@1");
    expect(resolved("native")).toBe("native@1");
  });

  it("resolves a site's own entry against that site alone, and the entry for every site against the others", () => {
    expect(resolved("stays=common")).toBe("stays=common@2");
    expect(resolved("stays=common@2")).toBe("stays=common@2");
    // tables has no common@2: it is not asked for one, since stays is named on its own.
    expect(resolved("*=native@1,stays=common@2")).toBe("*=native@1,stays=common@2");
    expect(resolved("*=common,stays=common@2")).toBe("*=common@1,stays=common@2");
  });

  // One selection, one thing it cannot have.
  it.each([
    ["a version one site does not publish", "common@2", /toolset common@2 is not published by tables \(tables publishes native@1, common@1\)/],
    ["a name no site publishes", "plain", /no version of toolset plain is published by every one of stays, tables/],
    ["a name one site alone does not publish", "tables=plain", /no version of toolset plain is published by tables \(tables publishes native@1, common@1\)/],
    ["a site that is not one of the scenario's", "market=common@1", /market: not a site of scenario "cuj-v2" that publishes toolsets \(those are stays, tables\)/],
  ])("refuses %s, saying what there is", (_what, asked, why) => {
    expect(() => resolved(asked)).toThrow(ToolsetUnavailable);
    expect(() => resolved(asked)).toThrow(why);
  });

  it("refuses any selection for a scenario none of whose sites publishes toolsets", () => {
    expect(() => resolved("native@1", new Map())).toThrow(/scenario "cuj-v2" has no site that publishes toolsets/);
  });

  it("says what each site serves a workspace: its entry, else its default", () => {
    expect(servedToolsets(null, two)).toEqual({ stays: "native@1", tables: "native@1" });
    expect(servedToolsets(ToolsetSelection.parse("common@1"), two)).toEqual({ stays: "common@1", tables: "common@1" });
    expect(servedToolsets(ToolsetSelection.parse("stays=common@2"), two)).toEqual({ stays: "common@2", tables: "native@1" });
  });
});

describe("asking a site what it publishes", () => {
  const app = (name: string): AppTarget => ({ name, baseUrl: `http://${name}.test`, seeded: true, mcp: true, ask: false, webmcp: true, listed: true });
  const answering = (status: number, body: unknown, seen: string[] = []) =>
    (async (url: string | URL | Request) => {
      seen.push(String(url));
      return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    }) as typeof fetch;

  it("reads the site's ids and its default from its own address, and keeps the answer a few seconds", async () => {
    const seen: string[] = [];
    let now = 1_000;
    const directory = new HttpToolsetDirectory(answering(200, { site: "stays", default: "native@1", toolsets: [{ id: "native@1", title: "t" }, { id: "common@1" }] }, seen), 10_000, () => now);
    expect(await directory.of(app("stays"))).toEqual({ default: "native@1", ids: ["native@1", "common@1"] });
    expect(await directory.of(app("stays"))).toEqual({ default: "native@1", ids: ["native@1", "common@1"] });
    expect(seen).toEqual(["http://stays.test/internal/toolsets"]);
    now += 10_001;
    await directory.of(app("stays"));
    expect(seen).toHaveLength(2);
  });

  it.each([404, 401])("takes a site that answers %i for one that publishes no toolsets", async (status) => {
    expect(await new HttpToolsetDirectory(answering(status, { error: "x" })).of(app("mail"))).toBeNull();
  });

  it.each([
    ["an error of its own", answering(500, { error: "boom" })],
    ["something that lists no toolset", answering(200, { default: "native@1", toolsets: [] })],
    ["an id that is none", answering(200, { default: "native", toolsets: [{ id: "native" }] })],
    ["something that is not JSON", answering(200, "<html>")],
    [
      "nothing at all",
      (async () => {
        throw new Error("connect ECONNREFUSED");
      }) as typeof fetch,
    ],
  ])("fails, naming the site, when it answers %s: a workspace is never minted on a guess", async (_what, fetchImpl) => {
    await expect(new HttpToolsetDirectory(fetchImpl).of(app("stays"))).rejects.toThrow(ToolsetDirectoryError);
    await expect(new HttpToolsetDirectory(fetchImpl).of(app("stays"))).rejects.toThrow(/^stays /);
  });
});

describe("BENCHME_TOOLSET", () => {
  const env = { DATABASE_URL: "postgres://x", REDIS_URL: "redis://x", GATEWAY_SECRET: "s".repeat(32), OPERATOR_KEY: "o".repeat(32), RECEIPT_SECRET: "r".repeat(32), PUBLIC_BASE_URL: "http://benchme.test", APP_TARGETS: JSON.stringify({ warehouse: "http://w" }) };

  it("is none unless set, one selection when set, and stops the gateway when it is not one", () => {
    expect(readConfig(env).BENCHME_TOOLSET).toBeNull();
    expect(readConfig({ ...env, BENCHME_TOOLSET: " " }).BENCHME_TOOLSET).toBeNull();
    expect(readConfig({ ...env, BENCHME_TOOLSET: "common@1" }).BENCHME_TOOLSET?.toString()).toBe("common@1");
    expect(readConfig({ ...env, BENCHME_TOOLSET: "stays=common,*=native@1" }).BENCHME_TOOLSET?.toString()).toBe("*=native@1,stays=common");
    expect(() => readConfig({ ...env, BENCHME_TOOLSET: "Common Tools" })).toThrow(/is not a toolset/);
  });
});

/** A stand-in site: seeds, says what it publishes (or answers `publishes` as a status), and echoes what reached it. */
async function stubSite(publishes: string[] | number): Promise<{ app: FastifyInstance; url: string }> {
  const app = Fastify();
  app.post<{ Params: { id: string } }>("/internal/workspaces/:id/seed", async (req, reply) => (verifyWorkspaceHeader(SECRET, req.params.id, (req.headers[WORKSPACE_SIG_HEADER] as string) ?? "") ? reply.code(201).send({ ok: true }) : reply.code(401).send({ error: "BAD_SIG" })));
  app.get("/internal/toolsets", async (_req, reply) => (typeof publishes === "number" ? reply.code(publishes).send({ error: "NO" }) : { site: "stub", default: publishes[0], toolsets: publishes.map((id) => ({ id })) }));
  app.all("/*", async (req) => ({ path: req.url, toolset: req.headers[TOOLSET_HEADER] ?? null, toolsetSig: req.headers[TOOLSET_SIG_HEADER] ?? null }));
  await app.listen({ port: 0, host: "127.0.0.1" });
  const addr = app.server.address();
  return { app, url: `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}` };
}

describe.skipIf(!DB)("the toolsets a workspace is minted with, at the gateway (real Postgres + stub sites)", () => {
  let pool: Pool;
  const stubs: FastifyInstance[] = [];
  const gateways: FastifyInstance[] = [];
  let apps: AppRegistry;
  let gateway: FastifyInstance;

  /** A gateway over the stub sites: `toolset` is its deployment's (BENCHME_TOOLSET). */
  async function deployment(toolset: string | null, registry: AppRegistry = apps, limiter = new MemoryRateLimiter(100_000, 3600)): Promise<FastifyInstance> {
    const { app } = await buildGateway({
      pool, scenarios, apps: registry, seeder: new HttpWorkspaceSeeder(seedTargetsFor(registry, scenarios), SECRET), receipts: new HmacReceiptSigner("receipt-secret-for-tests"), limiter,
      gatewaySecret: SECRET, operatorKey: "operator-key-for-tests", publicBaseUrl: "http://benchme.test", internalBaseUrl: "http://gateway.benchme.svc", defaultTtlSeconds: 3600, maxTtlSeconds: 7200, sharedSeed: 20260908,
      toolset: toolset === null ? null : ToolsetSelection.parse(toolset), toolsets: new HttpToolsetDirectory(), logLevel: "silent",
    });
    gateways.push(app);
    return app;
  }
  const mint = async (body: Record<string, unknown> = {}, on: FastifyInstance = gateway) => on.inject({ method: "POST", url: "/api/workspaces", headers: OPERATOR, payload: { scenario: "cuj-v2", seed: 4242, ...body } });
  /** The toolset that reached a site with a request for a workspace, and its signature. */
  const reached = async (id: string, site: string, on: FastifyInstance = gateway, headers: Record<string, string> = {}): Promise<{ toolset: string | null; toolsetSig: string | null }> => {
    const echoed = (await on.inject({ url: `/w/${id}/${site}/anything`, headers })).json() as { toolset: string | null; toolsetSig: string | null };
    return { toolset: echoed.toolset, toolsetSig: echoed.toolsetSig };
  };

  beforeAll(async () => {
    pool = createPool(DB as string, 4);
    await migrate(pool, "core", join(dirname(fileURLToPath(import.meta.url)), "..", "migrations"));
    // Every site publishes its own tools and common@1; stays also a newer common; the inbox publishes none.
    const [most, stays, none] = [await stubSite(["native@1", "common@1"]), await stubSite(["native@1", "common@1", "common@2"]), await stubSite(404)];
    stubs.push(most.app, stays.app, none.app);
    const targets = Object.fromEntries([...CUJ2_SITES.map((site) => [site, site === "stays" ? stays.url : most.url]), ["mail", none.url], ["warehouse", none.url]]);
    apps = new AppRegistry(targets, [...CUJ2_SITES, "mail"], [...CUJ2_SITES], [], [...CUJ2_SITES], [...CUJ2_SITES]);
    gateway = await deployment(null);
  });
  afterAll(async () => {
    await Promise.all([...gateways, ...stubs].map((app) => app.close()));
    await pool?.end();
  });

  const everySite = (id: string) => Object.fromEntries(CUJ2_SITES.map((site) => [site, id]));

  it("mints a workspace with none unless asked: every site serves its own, and no toolset reaches a site", async () => {
    const w = (await mint()).json();
    expect([w.toolset, w.toolsets]).toEqual([null, everySite("native@1")]);
    expect(await reached(w.id, "stays")).toEqual({ toolset: null, toolsetSig: null });
    // The toolset is the gateway's to say: one a client names is dropped, never forwarded.
    expect(await reached(w.id, "stays", gateway, { [TOOLSET_HEADER]: "common@1", [TOOLSET_SIG_HEADER]: "forged" })).toEqual({ toolset: null, toolsetSig: null });
  });

  it("mints one with a toolset every site publishes, keeps it, shows it, and forwards it signed for that workspace", async () => {
    const res = await mint({ toolset: "common@1" });
    const w = res.json();
    expect([res.statusCode, w.toolset, w.toolsets]).toEqual([201, "common@1", everySite("common@1")]);
    expect((await gateway.inject(`/api/workspaces/${w.id}`)).json()).toMatchObject({ toolset: "common@1", toolsets: everySite("common@1") });
    const at = await reached(w.id, "tables");
    expect(at.toolset).toBe("common@1");
    expect(verifyToolsetHeader(SECRET, w.id, "common@1", at.toolsetSig as string)).toBe(true);
    // Signed for this workspace: the same toolset of another workspace is another signature.
    const other = (await mint({ toolset: "common@1" })).json();
    expect(verifyToolsetHeader(SECRET, other.id, "common@1", at.toolsetSig as string)).toBe(false);
    // A client cannot name another: what reaches the site is the workspace's.
    expect((await reached(w.id, "tables", gateway, { [TOOLSET_HEADER]: "native@1" })).toolset).toBe("common@1");
  });

  it("makes a name alone the highest version every site publishes, and keeps the whole id", async () => {
    const w = (await mint({ toolset: "common" })).json();
    expect([w.toolset, w.toolsets.stays]).toEqual(["common@1", "common@1"]);
  });

  it("mints one site with a toolset and leaves the others to their own", async () => {
    const w = (await mint({ toolset: { stays: "common" } })).json();
    expect([w.toolset, w.toolsets]).toEqual(["stays=common@2", { ...everySite("native@1"), stays: "common@2" }]);
    expect([(await reached(w.id, "stays")).toolset, (await reached(w.id, "tables")).toolset]).toEqual(["common@2", null]);
  });

  it.each([
    ["a toolset a site does not publish", { toolset: "common@2" }, 422, "TOOLSET_UNAVAILABLE", /toolset common@2 is not published by market, air, tables, tickets, care/],
    ["a site that is not one of the scenario's", { toolset: { warehouse: "common@1" } }, 422, "TOOLSET_UNAVAILABLE", /warehouse: not a site of scenario "cuj-v2" that publishes toolsets/],
    ["what is not a toolset", { toolset: "Common Tools" }, 422, "BAD_TOOLSET", /is not a toolset/],
    ["a selection for a scenario none of whose sites publishes any", { scenario: "acme-v1", toolset: "native@1" }, 422, "TOOLSET_UNAVAILABLE", /scenario "acme-v1" has no site that publishes toolsets/],
  ])("refuses %s, saying what there is, and mints nothing", async (_what, body, status, code, why) => {
    const before = (await pool.query("SELECT count(*)::int AS n FROM core.workspaces")).rows[0].n;
    const res = await mint(body);
    expect([res.statusCode, res.json().error]).toEqual([status, code]);
    expect(res.json().message).toMatch(why);
    expect((await pool.query("SELECT count(*)::int AS n FROM core.workspaces")).rows[0].n).toBe(before);
  });

  it("refuses before a rate-limit unit is spent", async () => {
    const strict = await deployment(null, apps, new MemoryRateLimiter(1, 3600));
    for (let i = 0; i < 3; i++) expect((await strict.inject({ method: "POST", url: "/api/workspaces", remoteAddress: "10.7.7.7", payload: { scenario: "cuj-v2", toolset: "common@9" } })).statusCode).toBe(422);
    expect((await strict.inject({ method: "POST", url: "/api/workspaces", remoteAddress: "10.7.7.7", payload: { scenario: "cuj-v2", toolset: "common@1" } })).statusCode).toBe(201);
  });

  it("mints nothing on a guess: a site that cannot be asked fails a mint that names a toolset, and no other", async () => {
    const broken = await stubSite(500);
    stubs.push(broken.app);
    const targets = Object.fromEntries(apps.list().map((app) => [app.name, app.name === "care" ? broken.url : app.baseUrl]));
    const partly = await deployment(null, new AppRegistry(targets, [...CUJ2_SITES, "mail"], [...CUJ2_SITES], [], [...CUJ2_SITES], [...CUJ2_SITES]));
    const res = await mint({ toolset: "common@1" }, partly);
    expect([res.statusCode, res.json().error]).toEqual([502, "TOOLSETS_UNKNOWN"]);
    expect(res.json().message).toMatch(/^care answered 500 when asked for its toolsets/);
    // With none named there is nothing to ask for: the workspace is minted, and says what the sites it could ask serve.
    const plain = await mint({}, partly);
    const { care: _care, ...others } = everySite("native@1");
    expect([plain.statusCode, plain.json().toolsets]).toEqual([201, others]);
  });

  it("mints with the deployment's toolsets when a workspace names none, with its own when it does, and keeps what it was minted with", async () => {
    const withCommon = await deployment("common");
    const w = (await mint({}, withCommon)).json();
    expect([w.toolset, (await reached(w.id, "air", withCommon)).toolset]).toEqual(["common@1", "common@1"]);
    const own = (await mint({ toolset: "native@1" }, withCommon)).json();
    expect([own.toolset, (await reached(own.id, "air", withCommon)).toolset]).toEqual(["native@1", "native@1"]);
    // The same workspace under a deployment that has since been given another default, or none: it serves what it was minted with.
    expect([(await reached(w.id, "air", gateway)).toolset, (await gateway.inject(`/api/workspaces/${w.id}`)).json().toolset]).toEqual(["common@1", "common@1"]);
  });

  it("mints a shared workspace with the deployment's toolsets as they are when it is first used", async () => {
    const withCommon = await deployment("stays=common@2");
    const seed = 100_000 + Math.floor(Math.random() * 800_000);
    expect([(await reached(`shared-cuj-v2-${seed}`, "stays", withCommon)).toolset, (await reached(`shared-cuj-v2-${seed}`, "tables", withCommon)).toolset]).toEqual(["common@2", null]);
    // First used here, it keeps them under a deployment with none.
    expect((await reached(`shared-cuj-v2-${seed}`, "stays", gateway)).toolset).toBe("common@2");
  });

  it("says so, and serves nothing, when the deployment's toolsets cannot be served", async () => {
    const wrong = await deployment("common@7");
    const res = await mint({}, wrong);
    expect([res.statusCode, res.json().error]).toEqual([422, "TOOLSET_UNAVAILABLE"]);
    expect(res.json().message).toMatch(/^the deployment's toolset \(BENCHME_TOOLSET\) cannot be served: toolset common@7 is not published by/);
    const shared = await wrong.inject({ url: `/w/shared-cuj-v2-${200_000 + Math.floor(Math.random() * 700_000)}/stays/` });
    expect([shared.statusCode, shared.json().error]).toEqual([422, "TOOLSET_UNAVAILABLE"]);
  });

  it("never proxies a site's own answer to what it publishes", async () => {
    const w = (await mint()).json();
    for (const path of ["internal/toolsets", "INTERNAL/toolsets", "./internal/toolsets/", "x/../internal/toolsets"]) {
      expect([path, (await gateway.inject({ url: `/w/${w.id}/stays/${path}` })).statusCode]).toEqual([path, 404]);
    }
  });
});
