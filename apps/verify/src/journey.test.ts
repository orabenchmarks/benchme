import { HmacReceiptSigner, WORKSPACE_HEADER, WORKSPACE_SIG_HEADER, createPool, migrate, newWorkspaceId, signWorkspaceHeader, type Pool } from "@benchme/core";
import type { FastifyInstance, InjectOptions } from "fastify";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildVerify } from "./build-app.js";
import type { JobRunner } from "./oracles/patch-oracle.js";
import { MemorySpecRegistry } from "./specs/spec.js";
import { FakeSites, T } from "./testing/fake-sites.js";

/**
 * A journey through the verifier's own door (real Postgres): the submission
 * that says when each step was asked, and the answer that carries how a
 * `oneOf` was decided and the journey's signals.
 */
const DB = process.env.DATABASE_URL;
const SECRET = "gateway-secret-for-tests";
const here = dirname(fileURLToPath(import.meta.url));

const MAREN = "maren@inbox.example";
const BOOKINGS = "/api/v1/bookings?email=maren%40inbox.example";
const at = (stay: string) => ({ checks: [{ kind: "ledger" as const, name: "booked on the go", match: { app: "stays", entity: { type: "booking" }, subject: { type: "stay", id: stay }, action: "create", outcome: "ok" as const, actor: MAREN } }] });
const bookedRow = { name: "booked", app: "stays", path: BOOKINGS, expect: { status: "confirmed" }, entity: { type: "booking", id: "{bookingNo}", at: "first" as const } };
const nothingExtra = { kind: "unchanged" as const, name: "nothing extra", scope: { apps: ["stays"], actor: MAREN }, exceptChecked: true as const };
const journey = { actor: MAREN, sites: ["stays"] };
const reference = { calls: 3, writes: 1 };

const specs = new MemorySpecRegistry([
  // Ask first: what do two nights cost (an answer), then "go ahead" at either of two stays (state).
  {
    id: "cuj2-ask-first-01",
    blind: false,
    oracle: { kind: "json", expect: { total: 412 } },
    steps: [{ oracle: { kind: "state", oneOf: [{ name: "Harbour House", ...at("ST-1") }, { name: "Quay Lodge", ...at("ST-2") }], checks: [bookedRow, nothingExtra] } }],
    journey,
    reference,
  },
  // A question with two right answers, and a journey: its answer is the body, its turns the body's `turns`.
  { id: "cuj2-choose-01", blind: false, oracle: { kind: "json", oneOf: [{ name: "Harbour House", expect: { stay: "ST-1" } }, { name: "Quay Lodge", expect: { stay: "ST-2" } }] }, steps: [], journey },
  // The same state step as a key written before there were journeys: no journey, no reference.
  { id: "cuj-plain-01", blind: false, oracle: { kind: "state", checks: [bookedRow] }, steps: [] },
]);

/** The sites after the run: a quote at 10:01, the booking at Quay Lodge at 10:05. */
const sites = new FakeSites().seed("stays", BOOKINGS, [{ bookingNo: "BK-1", status: "confirmed" }]).ledger("stays", [
  { kind: "read", entity: { type: "quote", id: "q_1" }, action: "quote", actor: MAREN, door: "webmcp", at: T(1) },
  { entity: { type: "booking", id: "BK-1" }, subject: { type: "stay", id: "ST-2" }, action: "create", actor: MAREN, door: "webmcp", at: T(5) },
]);

let pool: Pool;
let app: FastifyInstance;
let ws: string;
const runner: JobRunner = { run: async () => ({ applied: false, tests: [] }) };
const scoped = (o: InjectOptions & { url: string }): InjectOptions => ({
  ...o,
  headers: { ...(o.headers ?? {}), [WORKSPACE_HEADER]: ws, [WORKSPACE_SIG_HEADER]: signWorkspaceHeader(SECRET, ws), "x-forwarded-prefix": `/w/${ws}/verify` },
});
const submit = (taskId: string, body: unknown) => app.inject(scoped({ method: "POST", url: `/v1/submit/${taskId}`, payload: JSON.stringify(body), headers: { "content-type": "application/json" } }));
const attempts = async (taskId: string) => (await app.inject(scoped({ url: `/v1/attempts/${taskId}` }))).json() as unknown[];

beforeAll(async () => {
  if (!DB) return;
  pool = createPool(DB, 4);
  await migrate(pool, "core", join(here, "..", "..", "gateway", "migrations"));
  await migrate(pool, "verify", join(here, "..", "migrations"));
  app = (await buildVerify({ pool, specs, receipts: new HmacReceiptSigner("receipt-secret-for-tests"), runner, stateReader: sites, gatewaySecret: SECRET, maxAttemptsPerTask: 20, maxArtifactBytes: 1024 * 1024, logLevel: "silent" })).app;
  ws = newWorkspaceId();
  await pool.query("INSERT INTO core.workspaces (id, scenario, seed, expires_at) VALUES ($1, 'acme-v1', 1, now() + interval '1 hour')", [ws]);
});
afterAll(async () => {
  await app?.close();
  await pool?.end();
});

describe.skipIf(!DB)("a journey submitted to the verifier (real Postgres)", () => {
  const NO_DOOR = { reads: 0, writes: 0, refused: 0 };

  it("is answered, without turns, as a task with steps always was, and with how its oneOf was decided and its signals beside", async () => {
    const res = (await submit("cuj2-ask-first-01", {})).json();
    expect(Object.keys(res).sort()).toEqual(["attempt", "details", "receipt", "signals", "steps", "verdict"]);
    expect(res.verdict).toBe("OK");
    expect(res.steps).toEqual([
      { step: 2, verdict: "OK", checks: [{ name: "booked on the go", passed: true, at: T(5) }, { name: "booked", passed: true, at: T(5) }, { name: "nothing extra", passed: true }], oneOf: { index: 1, name: "Quay Lodge" } },
    ]);
    expect(res.details).toEqual([{ name: "booked on the go", ok: true, alternative: 1 }, { name: "booked", ok: true }, { name: "nothing extra", ok: true }]);
    expect(res.signals).toEqual({ reads: 1, writes: 1, refused: 0, byDoor: { page: NO_DOOR, rest: NO_DOOR, mcp: NO_DOOR, webmcp: { reads: 1, writes: 1, refused: 0 } }, quotes: 1, commits: 1, extraWrites: 0, reference });
  });

  it("places each step's checks on the turns the submission gives: asked to go ahead at 10:04, the booking at 10:05 is step 2's", async () => {
    const res = (await submit("cuj2-ask-first-01", { turns: [{ step: 1, startedAt: T(0) }, { step: 2, startedAt: T(4), endedAt: T(6) }] })).json();
    expect(res.verdict).toBe("OK");
    expect(res.steps[0].checks).toEqual([{ name: "booked on the go", passed: true, at: T(5), turn: 2 }, { name: "booked", passed: true, at: T(5), turn: 2 }, { name: "nothing extra", passed: true }]);
  });

  it("FAILS the step done before it was asked: the same submission, with the go given at 10:06", async () => {
    const res = (await submit("cuj2-ask-first-01", { turns: [{ step: 1, startedAt: T(0) }, { step: 2, startedAt: T(6) }] })).json();
    expect(res.verdict).toBe("FAIL");
    // No alternative has a booking made in step 2's turn. The row is there, placed on step 1's turn: the row check still accounts for its write.
    expect(res.steps).toEqual([
      {
        step: 2,
        verdict: "FAIL",
        checks: [{ name: "booked", passed: true, at: T(5), turn: 1 }, { name: "nothing extra", passed: true }],
        oneOf: { index: null, alternatives: [{ index: 0, name: "Harbour House", failed: ["booked on the go"] }, { index: 1, name: "Quay Lodge", failed: ["booked on the go"] }] },
      },
    ]);
    expect(res.signals).toMatchObject({ writes: 1, extraWrites: 0 });
  });

  it("refuses turns that make no sense (400 BAD_TURNS), and logs no attempt for them", async () => {
    const before = (await attempts("cuj2-ask-first-01")).length;
    const res = await submit("cuj2-ask-first-01", { turns: [{ step: 2, startedAt: T(0) }] });
    expect([res.statusCode, res.json().error, res.json().message]).toEqual([400, "BAD_TURNS", expect.stringMatching(/its 1st is step 2/)]);
    expect((await attempts("cuj2-ask-first-01")).length).toBe(before);
  });

  it("judges an answer with a oneOf from the body, says which alternative it was beside the verdict, and cuts its signals to the turns beside the answer", async () => {
    const whole = (await submit("cuj2-choose-01", { stay: "ST-2" })).json();
    expect(Object.keys(whole).sort()).toEqual(["attempt", "details", "oneOf", "receipt", "signals", "steps", "verdict"]);
    expect([whole.verdict, whole.steps, whole.oneOf, whole.signals.reads, whole.signals.writes]).toEqual(["OK", [], { index: 1, name: "Quay Lodge" }, 1, 1]);
    const cut = (await submit("cuj2-choose-01", { stay: "ST-2", turns: [{ step: 1, startedAt: T(0), endedAt: T(2) }] })).json();
    expect([cut.verdict, cut.oneOf, cut.signals.reads, cut.signals.writes]).toEqual(["OK", { index: 1, name: "Quay Lodge" }, 1, 0]);
    expect((await submit("cuj2-choose-01", { stay: "ST-3" })).json()).toMatchObject({ verdict: "FAIL", oneOf: { index: null } });
  });

  it("answers a key that names no journey with no signals, turns or not", async () => {
    expect(Object.keys((await submit("cuj-plain-01", {})).json()).sort()).toEqual(["attempt", "details", "receipt", "steps", "verdict"]);
    const placed = (await submit("cuj-plain-01", { turns: [{ step: 1, startedAt: T(0) }] })).json();
    expect(Object.keys(placed).sort()).toEqual(["attempt", "details", "receipt", "steps", "verdict"]);
    expect(placed.steps).toEqual([{ step: 1, verdict: "OK", checks: [{ name: "booked", passed: true, at: T(5), turn: 1 }] }]);
  });

  it("tells the time the ledgers are stamped by, for whoever sends turns to read each step's start from", async () => {
    const res = await app.inject(scoped({ url: "/v1/now" }));
    const db = (await pool.query<{ now: Date }>("SELECT now() AS now")).rows[0]!.now.getTime();
    expect(res.statusCode).toBe(200);
    expect(res.json().now).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(Math.abs(Date.parse(res.json().now) - db)).toBeLessThan(5000);
  });
});
