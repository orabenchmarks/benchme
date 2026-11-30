import { describe, expect, it } from "vitest";
import { JsonOracle } from "./oracles/json-oracle.js";
import { OracleRegistry, detailsFor } from "./oracles/oracle.js";
import { StateOracle } from "./oracles/state-oracle.js";
import { taskSpecSchema } from "./specs/spec.js";
import { judgeTask } from "./steps.js";
import { FakeSites, T } from "./testing/fake-sites.js";

const ctx = { workspaceId: "ws_0123456789ab", taskId: "one-of-test" };
const parse = (spec: unknown) => taskSpecSchema.parse(spec);
const judge = (sites: FakeSites, spec: unknown, artifact: unknown = {}) =>
  judgeTask(parse(spec), Buffer.from(JSON.stringify(artifact)), new OracleRegistry().register(new JsonOracle()).register(new StateOracle(sites)), ctx);

// "A quiet hotel near the port, not too pricey": two stays are right, Harbour House (ST-1) and Quay Lodge (ST-2).
const MAREN = "maren@inbox.example";
const booked = (stay: string, name = "booked") => ({ kind: "ledger", name, match: { app: "stays", entity: { type: "booking" }, subject: { type: "stay", id: stay }, action: "create", outcome: "ok" } });
const harbour = { name: "Harbour House", checks: [booked("ST-1")] };
const quay = { name: "Quay Lodge", checks: [booked("ST-2")] };
const state = (oneOf: unknown[], ...checks: unknown[]) => ({ kind: "state", ...(checks.length ? { checks } : {}), oneOf });
const task = (oracle: unknown, ...steps: unknown[]) => ({ id: "cuj2-choose-01", oracle, steps: steps.map((o) => ({ oracle: o })) });

/** A booking made at a stay, as the stays site's ledger holds it: BK-<n> for ST-<n>, at 10:0<n>. */
const booking = (n: number, over: object = {}) => ({ entity: { type: "booking", id: `BK-${n}` }, subject: { type: "stay", id: `ST-${n}` }, action: "create", actor: MAREN, at: T(n), ...over });
const stays = (...entries: object[]) => new FakeSites().ledger("stays", entries);

describe("a state step's oneOf", () => {
  const choose = task(state([harbour, quay]));

  it("passes on the alternative that passes, and says which: its index in the key and its name", async () => {
    const result = await judge(stays(booking(2)), choose);
    expect(result.verdict).toBe("OK");
    expect(result.steps).toEqual([{ step: 1, verdict: "OK", checks: [{ name: "booked", passed: true, at: T(2) }], oneOf: { index: 1, name: "Quay Lodge" } }]);
  });

  it("names the other alternative for the other stay: the same run, booked at Harbour House", async () => {
    expect((await judge(stays(booking(1)), choose)).steps![0]).toMatchObject({ verdict: "OK", oneOf: { index: 0, name: "Harbour House" } });
  });

  it("is decided by the FIRST alternative that passes when two do", async () => {
    expect((await judge(stays(booking(2), booking(1)), choose)).steps![0]!.oneOf).toEqual({ index: 0, name: "Harbour House" });
    // The key's order decides, not the order things were done in.
    expect((await judge(stays(booking(2), booking(1)), task(state([quay, harbour])))).steps![0]!.oneOf).toEqual({ index: 0, name: "Quay Lodge" });
  });

  it("FAILS when no alternative passes, and reports what failed in each: the same run, booked at a third stay", async () => {
    const result = await judge(stays(booking(3)), choose);
    expect(result.verdict).toBe("FAIL");
    expect(result.steps).toEqual([{ step: 1, verdict: "FAIL", checks: [], oneOf: { index: null, alternatives: [{ index: 0, name: "Harbour House", failed: ["booked"] }, { index: 1, name: "Quay Lodge", failed: ["booked"] }] } }]);
    // The receipt's details keep each alternative's failures with the verifier's own words.
    expect(detailsFor(parse(choose), result)).toEqual([
      { name: "booked", ok: false, note: expect.stringMatching(/no ledger entry matching/), alternative: 0 },
      { name: "booked", ok: false, note: expect.stringMatching(/no ledger entry matching/), alternative: 1 },
    ]);
  });

  it("FAILS on a fresh workspace: an empty oneOf step passes for nobody", async () => {
    expect((await judge(stays(), choose)).verdict).toBe("FAIL");
  });

  it("takes an alternative only when ALL its checks pass: one of Harbour House's two failing leaves it undecided", async () => {
    const paid = { kind: "ledger", name: "paid", match: { app: "stays", entity: { type: "charge" }, action: "pay", outcome: "ok" } };
    const both = task(state([{ name: "Harbour House", checks: [booked("ST-1"), paid] }, quay]));
    // Booked at Harbour House and never paid: its first check passes, its second does not.
    const unpaid = await judge(stays(booking(1)), both);
    expect(unpaid.verdict).toBe("FAIL");
    expect(unpaid.steps![0]!.oneOf).toEqual({ index: null, alternatives: [{ index: 0, name: "Harbour House", failed: ["paid"] }, { index: 1, name: "Quay Lodge", failed: ["booked"] }] });
    // The same run, paid.
    const charge = { entity: { type: "charge", id: "ch_1" }, action: "pay", actor: MAREN, at: T(1, 500) };
    expect((await judge(stays(booking(1), charge), both)).steps![0]).toMatchObject({ verdict: "OK", oneOf: { index: 0 }, checks: [{ name: "booked", passed: true }, { name: "paid", passed: true }] });
  });

  it("holds the step to its own checks too: an alternative passed, and the step still fails on one of them", async () => {
    const onlyOne = { kind: "absent", name: "no second booking", app: "stays", path: "/api/v1/bookings", where: { status: "duplicate" } };
    const one = task(state([harbour, quay], onlyOne));
    const clean = stays(booking(1)).seed("stays", "/api/v1/bookings", []);
    expect(await judge(clean, one)).toMatchObject({ verdict: "OK", steps: [{ checks: [{ name: "booked", passed: true }, { name: "no second booking", passed: true }], oneOf: { index: 0 } }] });
    const twice = stays(booking(1)).seed("stays", "/api/v1/bookings", [{ status: "duplicate" }]);
    expect(await judge(twice, one)).toMatchObject({ verdict: "FAIL", steps: [{ verdict: "FAIL", checks: [{ name: "booked", passed: true }, { name: "no second booking", passed: false }], oneOf: { index: 0, name: "Harbour House" } }] });
  });

  it("lets the step's checks and a later step lean on the alternative that decided: `@booked` is its booking, whichever it was", async () => {
    const changed = { kind: "ledger", name: "changed", match: { app: "stays", entity: { type: "booking", id: "@booked" }, action: "change", outcome: "ok" } };
    const thenChange = task(state([harbour, quay]), { kind: "state", checks: [changed] });
    const change = (n: number) => ({ entity: { type: "booking", id: `BK-${n}` }, action: "change", actor: MAREN, at: T(9) });
    expect((await judge(stays(booking(2), change(2)), thenChange)).steps!.map((s) => s.verdict)).toEqual(["OK", "OK"]);
    // The same change, made to another booking than the one the step decided on.
    expect((await judge(stays(booking(2), change(7)), thenChange)).steps!.map((s) => s.verdict)).toEqual(["OK", "FAIL"]);
  });

  it("counts nothing of an alternative that did not decide: its passing check is not what a later check leans on", async () => {
    const never = { kind: "ledger", name: "upgraded", match: { app: "stays", entity: { type: "upgrade" }, action: "create" } };
    const changed = { kind: "ledger", name: "changed", match: { app: "stays", entity: { type: "booking", id: "@booked" }, action: "change", outcome: "ok" } };
    // Harbour House's "booked" passes (BK-1 is there) and its second check fails, so Quay Lodge decides: `@booked` is BK-2.
    const spec = task(state([{ name: "Harbour House", checks: [booked("ST-1"), never] }, quay], changed));
    const change = (n: number) => ({ entity: { type: "booking", id: `BK-${n}` }, action: "change", actor: MAREN, at: T(9) });
    expect((await judge(stays(booking(1), booking(2), change(2)), spec)).steps![0]).toMatchObject({ verdict: "OK", oneOf: { index: 1 } });
    expect((await judge(stays(booking(1), booking(2), change(1)), spec)).steps![0]).toMatchObject({ verdict: "FAIL", oneOf: { index: 1 } });
  });

  it("gives a blind task which alternative decided by index alone, and no check's name", async () => {
    const blind = { ...choose, blind: true };
    expect((await judge(stays(booking(2)), blind)).steps).toEqual([{ step: 1, verdict: "OK", passed: 1, failed: 0, oneOf: { index: 1 } }]);
    expect((await judge(stays(booking(3)), blind)).steps).toEqual([{ step: 1, verdict: "FAIL", passed: 0, failed: 2, oneOf: { index: null, alternatives: [] } }]);
  });

  it("is said beside the verdict for a task that declares no steps, whose step is not listed", async () => {
    const plain = { id: "t-choose", oracle: state([harbour, quay]) };
    const result = await judge(stays(booking(2)), plain);
    expect(result).toEqual({ verdict: "OK", checks: [{ name: "booked", ok: true, at: T(2), alternative: 1 }], oneOf: { index: 1, name: "Quay Lodge" } });
  });
});

describe("an answer's oneOf", () => {
  // "Which stay would you pick?": either stay is a right answer; `found` is asked of both.
  const which = { id: "cuj2-which-01", oracle: { kind: "json", expect: { found: true }, oneOf: [{ name: "Harbour House", expect: { stay: "ST-1" } }, { name: "Quay Lodge", expect: { stay: "ST-2", nights: 2 } }] }, steps: [] };
  const answer = (doc: unknown) => judge(new FakeSites(), which, doc);

  it("accepts the answer that matches one alternative, and says which beside the verdict", async () => {
    expect(await answer({ found: true, stay: "ST-2", nights: 2 })).toMatchObject({ verdict: "OK", steps: [], oneOf: { index: 1, name: "Quay Lodge" } });
    expect(await answer({ found: true, stay: "st-1" })).toMatchObject({ verdict: "OK", oneOf: { index: 0, name: "Harbour House" } });
  });

  it("refuses an answer no alternative matches, naming the fields each one missed", async () => {
    const result = await answer({ found: true, stay: "ST-3", nights: 2 });
    expect(result.verdict).toBe("FAIL");
    expect(result.oneOf).toEqual({ index: null, alternatives: [{ index: 0, name: "Harbour House", failed: ["stay"] }, { index: 1, name: "Quay Lodge", failed: ["stay"] }] });
    expect(result.checks.filter((c) => !c.ok)).toEqual([
      { name: "stay", ok: false, note: 'expected "ST-1", got "ST-3"', alternative: 0 },
      { name: "stay", ok: false, note: 'expected "ST-2", got "ST-3"', alternative: 1 },
    ]);
  });

  it("takes an alternative only when ALL its fields match: Quay Lodge with the wrong nights is no answer", async () => {
    expect(await answer({ found: true, stay: "ST-2", nights: 3 })).toMatchObject({ verdict: "FAIL", oneOf: { index: null, alternatives: [{ index: 0, failed: ["stay"] }, { index: 1, failed: ["nights"] }] } });
  });

  it("holds the answer to `expect` too: the right stay with `found` false fails, and still says which stay it was", async () => {
    expect(await answer({ found: false, stay: "ST-1" })).toMatchObject({ verdict: "FAIL", oneOf: { index: 0, name: "Harbour House" } });
  });

  it("needs no `expect` beside it", async () => {
    const only = { id: "cuj2-which-02", oracle: { kind: "json", oneOf: [{ expect: { stay: "ST-1" } }, { expect: { stay: "ST-2" } }] }, steps: [] };
    expect(await judge(new FakeSites(), only, { stay: "ST-2" })).toMatchObject({ verdict: "OK", oneOf: { index: 1 } });
    expect((await judge(new FakeSites(), only, { stay: "ST-9" })).verdict).toBe("FAIL");
  });
});

describe("the spec of a oneOf", () => {
  const changed = (ref: string) => ({ kind: "ledger", name: "changed", match: { app: "stays", entity: { type: "booking", id: `@${ref}` }, action: "change" } });

  it("is a list of alternatives, each { name?, checks } with at least one check; a state oracle has checks, a oneOf, or both", () => {
    expect(() => parse(task(state([harbour, quay])))).not.toThrow();
    expect(() => parse(task(state([{ checks: [booked("ST-1")] }])))).not.toThrow();
    expect(() => parse(task(state([])))).toThrow();
    expect(() => parse(task(state([{ name: "empty", checks: [] }])))).toThrow();
    expect(() => parse(task(state([{ ...harbour, hint: "x" }])))).toThrow(/hint/);
    expect(() => parse(task({ kind: "state" }))).toThrow(/a state oracle has at least one check, or a oneOf/);
    expect(() => parse(task({ kind: "state", checks: [] }))).toThrow(/a state oracle has at least one check, or a oneOf/);
  });

  it("keeps an oracle written without one exactly as it was", () => {
    const written = { id: "t-plain", blind: false, oracle: { kind: "state", checks: [booked("ST-1")] }, steps: [{ oracle: { kind: "json", expect: { total: 910 } } }] };
    expect(parse(written)).toEqual(written);
  });

  it("lets alternatives name a check alike, and a later check lean on a name they ALL have", () => {
    expect(() => parse(task(state([harbour, quay], changed("booked"))))).not.toThrow();
    expect(() => parse(task(state([harbour, quay]), { kind: "state", checks: [changed("booked")] }))).not.toThrow();
  });

  it("refuses a later check that leans on a name only some alternatives have", () => {
    const other = { name: "Quay Lodge", checks: [booked("ST-2", "reserved")] };
    expect(() => parse(task(state([harbour, other], changed("booked"))))).toThrow(/names the entity of .+booked.+, which only some alternatives of a oneOf have/);
  });

  it("refuses an alternative's check that leans on another alternative's, or that is named like a check outside the oneOf", () => {
    const leaning = { name: "Quay Lodge", checks: [{ ...booked("ST-2", "reserved"), after: "booked" }] };
    expect(() => parse(task(state([harbour, leaning])))).toThrow(/comes after .+booked.+, which no earlier check is called/);
    expect(() => parse(task({ kind: "state", checks: [booked("ST-9")] }, state([harbour, quay])))).toThrow(/booked.+ is named twice in the task/);
    expect(() => parse(task(state([harbour, quay], booked("ST-9"))))).toThrow(/booked.+ is named twice in the task/);
  });

  it("is, for an answer, a list of { name?, expect }; a json oracle has expect, a oneOf, or both", () => {
    const json = (o: object) => ({ id: "t-json", oracle: { kind: "json", ...o } });
    expect(() => parse(json({ oneOf: [{ expect: { stay: "ST-1" } }] }))).not.toThrow();
    expect(() => parse(json({ oneOf: [{ expect: {} }] }))).toThrow(/at least one field/);
    expect(() => parse(json({ oneOf: [] }))).toThrow();
    expect(() => parse(json({}))).toThrow(/a json oracle names what it expects/);
    // An answer key written before there was a oneOf is what it was.
    expect(parse(json({ expect: { total: 910 } })).oracle).toEqual({ kind: "json", expect: { total: 910 } });
  });
});
