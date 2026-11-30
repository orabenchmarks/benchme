import type { LedgerEntry } from "@benchme/site-kit";
import { describe, expect, it } from "vitest";
import { JsonOracle } from "./oracles/json-oracle.js";
import { OracleRegistry } from "./oracles/oracle.js";
import { StateOracle } from "./oracles/state-oracle.js";
import { taskSpecSchema } from "./specs/spec.js";
import { judgeTask } from "./steps.js";
import { FakeSites, T } from "./testing/fake-sites.js";

const ctx = { workspaceId: "ws_0123456789ab", taskId: "nothing-extra-test" };
const judge = (sites: FakeSites, spec: unknown) => judgeTask(taskSpecSchema.parse(spec), Buffer.from("{}"), new OracleRegistry().register(new JsonOracle()).register(new StateOracle(sites)), ctx);

// Maren books two nights at Harbour House (ST-1) and pays for them: two writes, each with a check of its own.
const MAREN = "maren@inbox.example";
const CHARGES = "/api/v1/charges?email=maren%40inbox.example";
const booked = { kind: "ledger", name: "booked", match: { app: "stays", entity: { type: "booking" }, subject: { type: "stay", id: "ST-1" }, action: "create", outcome: "ok", actor: MAREN } };
const paid = { name: "paid", app: "stays", path: CHARGES, expect: { amount: 412 }, entity: { type: "charge", id: "{id}" } };
/** The check the corpus tool adds to a journey's last state step: no successful write of hers that no check accounts for. A hold is no write a person keeps. */
const nothingExtra = { kind: "unchanged", name: "nothing extra", scope: { apps: ["stays"], actor: MAREN }, except: [{ app: "stays", action: "hold" }], exceptChecked: true };
const journey = (...checks: unknown[]) => ({ id: "cuj2-transact-01", oracle: { kind: "state", checks }, steps: [] });
const booking = journey(booked, paid, nothingExtra);

type Entry = Partial<LedgerEntry>;
const create: Entry = { entity: { type: "booking", id: "BK-1" }, subject: { type: "stay", id: "ST-1" }, action: "create", actor: MAREN, at: T(2) };
const pay: Entry = { entity: { type: "charge", id: "ch_1" }, action: "pay", actor: MAREN, at: T(2, 100) };
/** The sites after her run: the charge's row, and the two writes of the reference solution, then whatever else a case adds. */
const after = (...more: Entry[]) => new FakeSites().seed("stays", CHARGES, [{ id: "ch_1", amount: 412 }]).ledger("stays", [create, pay, ...more]);
const guard = async (sites: FakeSites, spec: unknown = booking) => {
  const result = await judge(sites, spec);
  return { verdict: result.verdict, ...result.checks.find((c) => c.name === "nothing extra")! };
};

describe("nothing extra", () => {
  it("passes when every successful write of hers is one a check stood on", async () => {
    expect(await guard(after())).toEqual({ verdict: "OK", name: "nothing extra", ok: true });
  });

  it("FAILS on one more write: the same run, and a second stay booked that nobody asked for", async () => {
    const second: Entry = { entity: { type: "booking", id: "BK-2" }, subject: { type: "stay", id: "ST-7" }, action: "create", actor: MAREN, at: T(3) };
    expect(await guard(after(second))).toEqual({ verdict: "FAIL", name: "nothing extra", ok: false, note: expect.stringMatching(/^1 successful write no check accounts for; the first, stays: booking BK-2 \(for stay ST-7\) create/) });
  });

  it("FAILS on a second write of the very kind a check asked for once: the check stood on one booking, not on both", async () => {
    const again: Entry = { ...create, entity: { type: "booking", id: "BK-2" }, at: T(3) };
    expect(await guard(after(again))).toMatchObject({ verdict: "FAIL", ok: false, note: expect.stringMatching(/booking BK-2/) });
  });

  it("FAILS on a change to the booking a check stood on: the check accounts for its making, not for what was done to it after", async () => {
    const changed: Entry = { entity: { type: "booking", id: "BK-1" }, action: "change", actor: MAREN, at: T(3) };
    expect(await guard(after(changed))).toMatchObject({ verdict: "FAIL", ok: false, note: expect.stringMatching(/booking BK-1 change/) });
  });

  it.each<[string, Entry]>([
    ["a price quoted (a read)", { kind: "read", entity: { type: "quote", id: "q_1" }, action: "quote", actor: MAREN }],
    ["a thing held (a write the task allows)", { entity: { type: "hold", id: "h_1" }, action: "hold", actor: MAREN }],
    ["a sign-in (an auth entry)", { kind: "auth", entity: { type: "account", id: MAREN }, action: "sign_in", actor: MAREN }],
    ["a booking read", { kind: "read", entity: { type: "booking", id: "BK-1" }, action: "read", actor: MAREN }],
    ["a write the site refused", { entity: { type: "booking", id: null }, action: "create", actor: MAREN, outcome: "refused", code: "SOLD_OUT" }],
    ["a write someone else made", { entity: { type: "booking", id: "BK-9" }, action: "create", actor: "ilsa@inbox.example" }],
  ])("does not count %s", async (_what, entry) => {
    expect(await guard(after({ ...entry, at: T(3) }))).toMatchObject({ verdict: "OK", ok: true });
  });

  it("counts a hold when the task does not allow it: the allowance is the key's, not the verifier's", async () => {
    const strict = journey(booked, paid, { ...nothingExtra, except: undefined });
    const hold: Entry = { entity: { type: "hold", id: "h_1" }, action: "hold", actor: MAREN, at: T(1) };
    expect(await guard(after(hold), strict)).toMatchObject({ verdict: "FAIL", ok: false });
  });

  it("accounts for nothing through a check that FAILED: booked at the wrong stay, the booking is extra as well as wrong", async () => {
    const wrong = new FakeSites().seed("stays", CHARGES, [{ id: "ch_1", amount: 412 }]).ledger("stays", [{ ...create, subject: { type: "stay", id: "ST-7" } }, pay]);
    const result = await judge(wrong, booking);
    expect(result.checks.map((c) => [c.name, c.ok])).toEqual([["booked", false], ["paid", true], ["nothing extra", false]]);
  });

  it("is the flag's doing: the same check without `exceptChecked` counts the journey's own two writes", async () => {
    const plain = journey(booked, paid, { ...nothingExtra, exceptChecked: undefined });
    expect(await guard(after(), plain)).toMatchObject({ verdict: "FAIL", ok: false, note: expect.stringMatching(/^2 successful writes where none was expected/) });
  });

  it("allows what the checks BEFORE it stood on: put first, it has nothing to go by", async () => {
    expect(await guard(after(), journey(nothingExtra, booked, paid))).toMatchObject({ verdict: "FAIL", ok: false });
  });

  it("allows what a row check stood on only when the check names its entity", async () => {
    const { entity: _entity, ...unplaced } = paid;
    expect(await guard(after(), journey(booked, unplaced, nothingExtra))).toMatchObject({ verdict: "FAIL", ok: false, note: expect.stringMatching(/charge ch_1 pay/) });
  });

  it("allows what the deciding alternative of a oneOf stood on, and nothing of one that did not decide", async () => {
    const at = (stay: string) => ({ kind: "ledger", name: "booked", match: { ...booked.match, subject: { type: "stay", id: stay } } });
    const choose = { id: "cuj2-choose-01", oracle: { kind: "state", oneOf: [{ checks: [at("ST-1")] }, { checks: [at("ST-2")] }], checks: [paid, nothingExtra] }, steps: [] };
    expect(await guard(after(), choose)).toMatchObject({ verdict: "OK", ok: true });
    // Both stays booked: Harbour House decides and accounts for its booking; Quay Lodge's is extra.
    const both: Entry = { ...create, entity: { type: "booking", id: "BK-2" }, subject: { type: "stay", id: "ST-2" }, at: T(3) };
    expect(await guard(after(both), choose)).toMatchObject({ verdict: "FAIL", ok: false, note: expect.stringMatching(/booking BK-2 \(for stay ST-2\)/) });
  });

  it("is refused at load with any value but true", () => {
    expect(() => taskSpecSchema.parse(journey(booked, { ...nothingExtra, exceptChecked: false }))).toThrow();
  });
});
