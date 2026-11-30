import { createPool, migrate, newWorkspaceId, transactions, type Pool } from "@benchme/core";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DomainError } from "../domain-error.js";
import { MemoryQuotesRepo, PgQuotesRepo, QUOTE_ERRORS, QUOTE_MIGRATIONS, QUOTE_TTL_SECONDS, Quotes, quotesSql, type QuotesRepo } from "./quotes.js";

const DB = process.env.DATABASE_URL;
const SCHEMA = "sitekit_quotes_test";
const MAREN = "maren.okafor@inbox.example";
const BRAM = "bram.voss@inbox.example";
const T0 = new Date("2027-03-01T09:00:00Z");
const PAYLOAD = { stayId: "S-12", nights: 2, lines: [{ label: "2 nights", amount: 240 }, { label: "City tax", amount: 9.5 }] };

const codeOf = async (run: Promise<unknown>): Promise<string> => {
  try {
    await run;
    return "not refused";
  } catch (err) {
    if (!(err instanceof DomainError)) throw err;
    return `${err.code} ${err.status}`;
  }
};

let pool: Pool;
beforeAll(async () => {
  if (!DB) return;
  pool = createPool(DB, 4);
  await migrate(pool, "core", join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "apps", "gateway", "migrations"));
  await pool.query(`CREATE SCHEMA IF NOT EXISTS ${SCHEMA}`);
  await pool.query(quotesSql(SCHEMA));
});
afterAll(async () => {
  await pool?.end();
});

async function workspace(kind: string): Promise<string> {
  const ws = newWorkspaceId();
  if (kind === "postgres") await pool.query("INSERT INTO core.workspaces (id, scenario, seed, expires_at) VALUES ($1, 'test', 1, now() + interval '1 hour')", [ws]);
  return ws;
}

const REPOS: [string, () => QuotesRepo][] = [
  ["memory", () => new MemoryQuotesRepo()],
  ["postgres", () => new PgQuotesRepo(pool, SCHEMA)],
];

describe.each(REPOS)("quotes (%s)", (kind, make) => {
  const skip = kind === "postgres" && !DB;
  /** Quotes on a clock the test moves. */
  const site = () => {
    const clock = { now: T0 };
    return { clock, quotes: new Quotes({ repo: make(), now: () => clock.now }) };
  };
  const later = (seconds: number) => new Date(T0.getTime() + seconds * 1000);

  it.skipIf(skip)("keeps what was priced and hands it back once, to the commit that names it", async () => {
    const { quotes } = site();
    const ws = await workspace(kind);
    const made = await quotes.create({ ws, email: MAREN, kind: "stay", payload: PAYLOAD, total: 249.5 });
    expect(made).toEqual({ id: expect.stringMatching(/^q_[0-9a-f]{16}$/), expiresAt: later(QUOTE_TTL_SECONDS).toISOString() });
    expect(await quotes.consume(ws, MAREN, made.id, "stay")).toEqual({ id: made.id, kind: "stay", email: MAREN, payload: PAYLOAD, total: 249.5, expiresAt: made.expiresAt });
    expect(await codeOf(quotes.consume(ws, MAREN, made.id, "stay"))).toBe("QUOTE_USED 409");
  });

  it.skipIf(skip)("lasts fifteen minutes of the clock it is given, to the second, unless told another length", async () => {
    const { quotes, clock } = site();
    const ws = await workspace(kind);
    expect(QUOTE_TTL_SECONDS).toBe(900);
    const [a, b, short] = [await quotes.create({ ws, email: MAREN, kind: "stay", payload: 1, total: 10 }), await quotes.create({ ws, email: MAREN, kind: "stay", payload: 2, total: 10 }), await quotes.create({ ws, email: MAREN, kind: "stay", payload: 3, total: 10, ttlSeconds: 60 })];
    clock.now = later(60);
    expect(await codeOf(quotes.consume(ws, MAREN, short.id, "stay"))).toBe("QUOTE_EXPIRED 409");
    clock.now = later(899);
    expect((await quotes.consume(ws, MAREN, a.id, "stay")).payload).toBe(1);
    clock.now = later(900);
    expect(await codeOf(quotes.consume(ws, MAREN, b.id, "stay"))).toBe("QUOTE_EXPIRED 409");
    // An expired quote stays expired, and is not used up by the try.
    expect(await codeOf(quotes.consume(ws, MAREN, b.id, "stay"))).toBe("QUOTE_EXPIRED 409");
  });

  // One good quote; each case changes one thing about who asks for it.
  it.skipIf(skip).each([
    ["another account", { email: BRAM }],
    ["another kind of thing", { kind: "trip" }],
    ["another id", { id: "q_0000000000000000" }],
    ["another workspace", { otherWorkspace: true }],
  ] as const)("is no quote at all to %s", async (_what, wrong) => {
    const { quotes } = site();
    const ws = await workspace(kind);
    const made = await quotes.create({ ws, email: MAREN, kind: "stay", payload: PAYLOAD, total: 10 });
    const ask = { ws: "otherWorkspace" in wrong ? await workspace(kind) : ws, email: "email" in wrong ? wrong.email : MAREN, id: "id" in wrong ? wrong.id : made.id, kind: "kind" in wrong ? wrong.kind : "stay" };
    expect(await codeOf(quotes.consume(ask.ws, ask.email, ask.id, ask.kind))).toBe("QUOTE_NOT_FOUND 404");
    expect(await codeOf(quotes.peek(ask.ws, ask.email, ask.id, ask.kind))).toBe("QUOTE_NOT_FOUND 404");
    // The wrong ask used nothing up: its owner still has it.
    expect((await quotes.consume(ws, ` ${MAREN.toUpperCase()} `, made.id, "stay")).total).toBe(10);
  });

  it.skipIf(skip)("can be looked at without being used, and says the same refusals when it cannot be used", async () => {
    const { quotes, clock } = site();
    const ws = await workspace(kind);
    const made = await quotes.create({ ws, email: MAREN, kind: "order", payload: PAYLOAD, total: 0 });
    expect(await quotes.peek(ws, MAREN, made.id, "order")).toEqual({ id: made.id, kind: "order", email: MAREN, payload: PAYLOAD, total: 0, expiresAt: made.expiresAt });
    expect(await quotes.peek(ws, MAREN, made.id, "order")).toMatchObject({ id: made.id });
    await quotes.consume(ws, MAREN, made.id, "order");
    expect(await codeOf(quotes.peek(ws, MAREN, made.id, "order"))).toBe("QUOTE_USED 409");
    // Used is used, whatever the clock says afterwards.
    clock.now = later(3600);
    expect(await codeOf(quotes.consume(ws, MAREN, made.id, "order"))).toBe("QUOTE_USED 409");
    const stale = await quotes.create({ ws, email: MAREN, kind: "order", payload: PAYLOAD, total: 5, ttlSeconds: 1 });
    clock.now = later(3602);
    expect(await codeOf(quotes.peek(ws, MAREN, stale.id, "order"))).toBe("QUOTE_EXPIRED 409");
  });

  it.skipIf(skip)("goes to one of two commits made at once with it", async () => {
    const { quotes } = site();
    const ws = await workspace(kind);
    const made = await quotes.create({ ws, email: MAREN, kind: "stay", payload: PAYLOAD, total: 10 });
    const results = await Promise.all(Array.from({ length: 4 }, () => codeOf(quotes.consume(ws, MAREN, made.id, "stay"))));
    expect(results.sort()).toEqual(["QUOTE_USED 409", "QUOTE_USED 409", "QUOTE_USED 409", "not refused"]);
  });

  it("names every code it refuses with", () => {
    expect(QUOTE_ERRORS).toEqual(["QUOTE_NOT_FOUND", "QUOTE_EXPIRED", "QUOTE_USED"]);
  });
});

describe.skipIf(!DB)("quotes in a site's transaction (real Postgres)", () => {
  it("is used up only if the write that consumed it is kept", async () => {
    const db = transactions(pool);
    const quotes = new Quotes({ repo: new PgQuotesRepo(db.pool, SCHEMA) });
    const ws = await workspace("postgres");
    const made = await quotes.create({ ws, email: MAREN, kind: "stay", payload: PAYLOAD, total: 10 });
    await expect(
      db.run(async () => {
        await quotes.consume(ws, MAREN, made.id, "stay");
        throw new DomainError("CARD_DECLINED", "that card was declined", 402);
      }),
    ).rejects.toThrow(/declined/);
    expect((await db.run(() => quotes.consume(ws, MAREN, made.id, "stay"))).payload).toEqual(PAYLOAD);
    expect(await codeOf(quotes.consume(ws, MAREN, made.id, "stay"))).toBe("QUOTE_USED 409");
  });

  it("uses the wall clock when it is given none, goes with its workspace, and its table is the kit's one migration", async () => {
    const quotes = new Quotes({ repo: new PgQuotesRepo(pool, SCHEMA) });
    const ws = await workspace("postgres");
    const before = Date.now();
    const made = await quotes.create({ ws, email: MAREN, kind: "stay", payload: null, total: 10 });
    expect(Date.parse(made.expiresAt)).toBeGreaterThanOrEqual(before + QUOTE_TTL_SECONDS * 1000);
    expect(Date.parse(made.expiresAt)).toBeLessThanOrEqual(Date.now() + QUOTE_TTL_SECONDS * 1000);
    expect((await quotes.peek(ws, MAREN, made.id, "stay")).payload).toBeNull();
    await pool.query("DELETE FROM core.workspaces WHERE id = $1", [ws]);
    expect(await codeOf(quotes.consume(ws, MAREN, made.id, "stay"))).toBe("QUOTE_NOT_FOUND 404");
    expect(QUOTE_MIGRATIONS.map((m) => m.suffix)).toEqual(["quotes"]);
  });
});
