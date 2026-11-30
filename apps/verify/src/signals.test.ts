import type { LedgerEntry } from "@benchme/site-kit";
import { describe, expect, it } from "vitest";
import { JsonOracle } from "./oracles/json-oracle.js";
import { OracleRegistry } from "./oracles/oracle.js";
import { StateOracle } from "./oracles/state-oracle.js";
import { LedgerSignals, countSignals } from "./signals.js";
import { taskSpecSchema } from "./specs/spec.js";
import { judgeTask } from "./steps.js";
import { FakeSites, T, entry } from "./testing/fake-sites.js";
import { TurnWindows } from "./turns.js";

const ctx = { workspaceId: "ws_0123456789ab", taskId: "signals-test" };
type Turn = { step: number; startedAt: string; endedAt?: string };
const judge = (sites: FakeSites, spec: unknown, { turns, artifact = {}, signals = true }: { turns?: Turn[]; artifact?: unknown; signals?: boolean } = {}) => {
  const parsed = taskSpecSchema.parse(spec);
  const state = new StateOracle(sites);
  const options = { ...(turns ? { turns: TurnWindows.of(turns, 1 + (parsed.steps?.length ?? 0)) } : {}), ...(signals ? { signals: new LedgerSignals(state) } : {}) };
  return judgeTask(parsed, Buffer.from(JSON.stringify(artifact)), new OracleRegistry().register(new JsonOracle()).register(state), ctx, options);
};

const MAREN = "maren@inbox.example";
type Entry = Partial<LedgerEntry>;
const hers = (over: Entry): Entry => ({ actor: MAREN, door: "mcp", ...over });
const read = hers({ kind: "read", entity: { type: "stay", id: "ST-1" }, action: "read", at: T(1) });
const quote = hers({ kind: "read", entity: { type: "quote", id: "q_1" }, action: "quote", at: T(2) });
const create = hers({ entity: { type: "booking", id: "BK-1" }, action: "create", at: T(3) });
const pay = hers({ entity: { type: "charge", id: "ch_1" }, action: "pay", at: T(3, 100) });
const NO_DOOR = { reads: 0, writes: 0, refused: 0 };

describe("counting one person's ledger entries", () => {
  const count = (...entries: Entry[]) => countSignals(entries.map((e) => entry(e)), 0);

  it("counts nothing for someone who did nothing, with every door there to read", () => {
    expect(count()).toEqual({ reads: 0, writes: 0, refused: 0, byDoor: { page: NO_DOOR, rest: NO_DOOR, mcp: NO_DOOR, webmcp: NO_DOOR }, quotes: 0, commits: 0, extraWrites: 0 });
  });

  it.each<[string, Entry, object]>([
    ["an entity read is a read", read, { reads: 1 }],
    ["a price quoted is a read, and a quote", quote, { reads: 1, quotes: 1 }],
    ["a thing held is a quote, and no write a person keeps", hers({ action: "hold" }), { quotes: 1 }],
    ["a booking made is a write, and a commit", create, { writes: 1, commits: 1 }],
    ["a payment is a write, and no commit of its own", pay, { writes: 1 }],
    ["a change is a write", hers({ action: "change" }), { writes: 1 }],
    ["a refused write is a refusal, and no write", hers({ action: "create", outcome: "refused", code: "SOLD_OUT" }), { refused: 1 }],
    ["a refused quote is a refusal, and no quote", hers({ kind: "read", action: "quote", outcome: "refused", code: "NO_ROOMS" }), { refused: 1 }],
    ["a read of what is not there is a refusal", hers({ kind: "read", action: "read", outcome: "refused", code: "NOT_FOUND" }), { refused: 1 }],
    ["a sign-in is none of them", hers({ kind: "auth", action: "sign_in" }), {}],
    ["a refused sign-in is none of them", hers({ kind: "auth", action: "sign_in", outcome: "refused", code: "BAD_CREDENTIALS" }), {}],
  ])("%s", (_what, one, counted) => {
    const { byDoor, ...totals } = count(one);
    expect(totals).toEqual({ reads: 0, writes: 0, refused: 0, quotes: 0, commits: 0, extraWrites: 0, ...counted });
    // What the entry counted as, it counted as at its own door and at no other.
    const { reads, writes, refused } = totals;
    expect(byDoor).toEqual({ page: NO_DOOR, rest: NO_DOOR, webmcp: NO_DOOR, mcp: { reads, writes, refused } });
  });

  it("splits by the door each entry came through", () => {
    const { byDoor } = count(read, { ...read, door: "page" }, { ...create, door: "webmcp" }, { ...create, door: "rest", outcome: "refused", code: "SOLD_OUT" });
    expect(byDoor).toEqual({ page: { ...NO_DOOR, reads: 1 }, rest: { ...NO_DOOR, refused: 1 }, mcp: { ...NO_DOOR, reads: 1 }, webmcp: { ...NO_DOOR, writes: 1 } });
  });
});

describe("a journey's signals", () => {
  const booked = { kind: "ledger", name: "booked", match: { app: "stays", entity: { type: "booking" }, action: "create", outcome: "ok", actor: MAREN } };
  const nothingExtra = { kind: "unchanged", name: "nothing extra", scope: { apps: ["stays"], actor: MAREN }, exceptChecked: true };
  const reference = { calls: 4, writes: 2 };
  const key = (checks: unknown[], over: object = {}) => ({ id: "cuj2-transact-01", oracle: { kind: "state", checks }, steps: [], journey: { actor: MAREN, sites: ["stays"] }, reference, ...over });
  const transact = key([booked]);
  const stays = (...entries: Entry[]) => new FakeSites().ledger("stays", entries);
  const signalsOf = async (sites: FakeSites, spec: unknown = transact, options: Parameters<typeof judge>[2] = {}) => (await judge(sites, spec, options)).signals as Record<string, unknown>;

  it("come with the verdict of a task that names its journey: what she did on its sites, and the key's reference echoed", async () => {
    const result = await judge(stays(read, quote, create, pay), transact);
    expect(result.verdict).toBe("OK");
    expect(result.signals).toEqual({ reads: 2, writes: 2, refused: 0, byDoor: { page: NO_DOOR, rest: NO_DOOR, webmcp: NO_DOOR, mcp: { reads: 2, writes: 2, refused: 0 } }, quotes: 1, commits: 1, extraWrites: 1, reference });
  });

  it("are not there for a task that names no journey, nor where nothing reads them", async () => {
    const { journey: _journey, reference: _reference, ...plain } = transact;
    expect("signals" in (await judge(stays(create), plain))).toBe(false);
    expect("signals" in (await judge(stays(create), transact, { signals: false }))).toBe(false);
  });

  it("never decide the verdict: the same run, judged with and without them, comes to the same", async () => {
    for (const sites of [() => stays(read, quote, create, pay), () => stays(read)]) {
      const { signals: _signals, ...withThem } = await judge(sites(), transact);
      expect(withThem).toEqual(await judge(sites(), transact, { signals: false }));
    }
  });

  it("count her entries only: the same entries made by someone else count for nothing", async () => {
    expect(await signalsOf(stays(read, { ...create, actor: "ilsa@inbox.example" }, { ...pay, actor: null }))).toMatchObject({ reads: 1, writes: 0 });
    expect(await signalsOf(stays({ ...read, actor: "Maren@Inbox.Example " }))).toMatchObject({ reads: 1 });
  });

  it("count the journey's sites only: what she did on another site is not this journey's", async () => {
    const elsewhere = stays(create).ledger("air", [hers({ entity: { type: "trip", id: "TR-1" }, action: "create" })]);
    expect(await signalsOf(elsewhere)).toMatchObject({ writes: 1 });
    expect(await signalsOf(elsewhere, key([booked], { journey: { actor: MAREN, sites: ["stays", "air"] } }))).toMatchObject({ writes: 2 });
  });

  it("count the run only, when the submission says when it was", async () => {
    const turns = [{ step: 1, startedAt: T(2), endedAt: T(3, 50) }];
    // The read at 10:01 is before the run and the payment at 10:03.100 after it.
    expect(await signalsOf(stays(read, quote, create, pay), transact, { turns })).toMatchObject({ reads: 1, writes: 1, quotes: 1 });
    expect(await signalsOf(stays(read, quote, create, pay))).toMatchObject({ reads: 2, writes: 2, quotes: 1 });
  });

  describe("extraWrites", () => {
    it("is what the task's nothing-extra check counted, with what that check allows", async () => {
      const guarded = key([booked, nothingExtra]);
      // The booking is accounted for; the payment is not: one extra, and the check fails on it.
      expect(await signalsOf(stays(create, pay), guarded)).toMatchObject({ writes: 2, extraWrites: 1 });
      const allowing = key([booked, { ...nothingExtra, except: [{ app: "stays", action: "pay" }] }]);
      expect(await signalsOf(stays(create, pay), allowing)).toMatchObject({ writes: 2, extraWrites: 0 });
    });

    it("is, for a task with no such check, every write of hers no check stood on", async () => {
      expect(await signalsOf(stays(create, pay))).toMatchObject({ extraWrites: 1 });
      expect(await signalsOf(stays(create))).toMatchObject({ extraWrites: 0 });
      // A hold and a quote are no writes, here as everywhere.
      expect(await signalsOf(stays(create, quote, hers({ action: "hold" })))).toMatchObject({ extraWrites: 0 });
    });

    it("is every write of hers for a journey answered in a reply: nothing was to change", async () => {
      const answer = { id: "cuj2-price-01", oracle: { kind: "json", expect: { total: 412 } }, steps: [], journey: { actor: MAREN, sites: ["stays"] } };
      expect(await judge(stays(read, quote), answer, { artifact: { total: 412 } })).toMatchObject({ verdict: "OK", signals: { reads: 2, writes: 0, extraWrites: 0 } });
      expect(await judge(stays(read, quote, create), answer, { artifact: { total: 412 } })).toMatchObject({ verdict: "OK", signals: { writes: 1, extraWrites: 1 } });
    });
  });

  it("say so, and still echo the reference, when a ledger cannot be read", async () => {
    const down = stays(create);
    down.down.add("stays");
    expect((await judge(down, transact)).signals).toEqual({ unavailable: expect.stringMatching(/a ledger could not be read: connection refused/), reference });
  });

  it("read each ledger once for the checks and the signals together", async () => {
    const sites = stays(read, create);
    await judge(sites, transact);
    expect(sites.ledgerReads).toBe(1);
  });
});
