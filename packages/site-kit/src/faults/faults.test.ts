import { createPool, migrate, newWorkspaceId, transactions, type Pool } from "@benchme/core";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FAULT_MIGRATIONS, MemoryFaults, PgFaults, faultsSql, type Faults } from "./faults.js";

const DB = process.env.DATABASE_URL;
const SCHEMA = "sitekit_faults_test";

let pool: Pool;
beforeAll(async () => {
  if (!DB) return;
  pool = createPool(DB, 6);
  await migrate(pool, "core", join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "apps", "gateway", "migrations"));
  await pool.query(`CREATE SCHEMA IF NOT EXISTS ${SCHEMA}`);
  await pool.query(faultsSql(SCHEMA));
});
afterAll(async () => {
  await pool?.end();
});

async function workspace(kind: string): Promise<string> {
  const ws = newWorkspaceId();
  if (kind === "postgres") await pool.query("INSERT INTO core.workspaces (id, scenario, seed, expires_at) VALUES ($1, 'test', 1, now() + interval '1 hour')", [ws]);
  return ws;
}

const IMPLS: [string, () => Faults][] = [
  ["memory", () => new MemoryFaults()],
  ["postgres", () => new PgFaults(pool, SCHEMA)],
];

describe.each(IMPLS)("faults (%s)", (kind, make) => {
  const skip = kind === "postgres" && !DB;

  it.skipIf(skip)("is taken the first time it is asked for and never again", async () => {
    const faults = make();
    const ws = await workspace(kind);
    expect(await faults.taken(ws, "room-12:sold-out")).toBe(false);
    expect(await faults.take(ws, "room-12:sold-out")).toBe(true);
    expect(await faults.take(ws, "room-12:sold-out")).toBe(false);
    expect(await faults.take(ws, "room-12:sold-out")).toBe(false);
    expect(await faults.taken(ws, "room-12:sold-out")).toBe(true);
  });

  // The same ask each time; one thing differs: the key, or the workspace.
  it.skipIf(skip)("is one fault per key and per workspace: another key, and another workspace, have their own", async () => {
    const faults = make();
    const [ws, other] = [await workspace(kind), await workspace(kind)];
    expect(await faults.take(ws, "a")).toBe(true);
    expect(await faults.take(ws, "b")).toBe(true);
    expect(await faults.take(other, "a")).toBe(true);
    expect([await faults.take(ws, "a"), await faults.take(ws, "b"), await faults.take(other, "a")]).toEqual([false, false, false]);
    expect(await faults.taken(other, "b")).toBe(false);
  });

  it.skipIf(skip)("happens once however many ask at once", async () => {
    const faults = make();
    const ws = await workspace(kind);
    const asked = await Promise.all(Array.from({ length: 6 }, () => faults.take(ws, "fails-once")));
    expect(asked.filter(Boolean)).toHaveLength(1);
  });

  it.skipIf(skip)("is ready again after a reset, in that workspace alone", async () => {
    const faults = make();
    const [ws, other] = [await workspace(kind), await workspace(kind)];
    for (const w of [ws, other]) await faults.take(w, "a");
    await faults.reset(ws);
    expect([await faults.taken(ws, "a"), await faults.taken(other, "a")]).toEqual([false, true]);
    expect([await faults.take(ws, "a"), await faults.take(other, "a")]).toEqual([true, false]);
  });
});

describe.skipIf(!DB)("faults and a site's transaction (real Postgres)", () => {
  // A fault refuses the write that asked for it, and a refused write is rolled back. The fault must not be.
  it("stays taken when the write that took it is rolled back, built on the site's own pool", async () => {
    const db = transactions(pool);
    const faults = new PgFaults(pool, SCHEMA);
    const ws = await workspace("postgres");
    const commit = () =>
      db.run(async () => {
        if (await faults.take(ws, "fails-once")) throw new Error("the booking system did not answer");
        return "booked";
      });
    await expect(commit()).rejects.toThrow(/did not answer/);
    expect(await faults.taken(ws, "fails-once")).toBe(true);
    expect(await commit()).toBe("booked");
  });

  // Why the pool matters, shown: on the write's own connection the take is undone with the write, and the fault never ends.
  it("would happen again on every retry if it were built on the transactions' pool instead", async () => {
    const db = transactions(pool);
    const wrong = new PgFaults(db.pool, SCHEMA);
    const ws = await workspace("postgres");
    const commit = () =>
      db.run(async () => {
        if (await wrong.take(ws, "fails-once")) throw new Error("the booking system did not answer");
        return "booked";
      });
    for (let i = 0; i < 3; i++) await expect(commit()).rejects.toThrow(/did not answer/);
    expect(await wrong.taken(ws, "fails-once")).toBe(false);
  });

  it("goes with its workspace, and its table is the kit's one migration", async () => {
    const faults = new PgFaults(pool, SCHEMA);
    const ws = await workspace("postgres");
    await faults.take(ws, "a");
    await pool.query("DELETE FROM core.workspaces WHERE id = $1", [ws]);
    expect(await faults.taken(ws, "a")).toBe(false);
    expect(FAULT_MIGRATIONS.map((m) => m.suffix)).toEqual(["faults"]);
    expect(() => new PgFaults(pool, "not a schema")).toThrow(/invalid schema name/);
  });
});
