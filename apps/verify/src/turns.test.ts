import { describe, expect, it } from "vitest";
import { JsonOracle } from "./oracles/json-oracle.js";
import { OracleRegistry } from "./oracles/oracle.js";
import { StateOracle } from "./oracles/state-oracle.js";
import { taskSpecSchema } from "./specs/spec.js";
import { judgeTask } from "./steps.js";
import { FakeSites, T } from "./testing/fake-sites.js";
import { TurnWindows, turnsOf } from "./turns.js";

const ctx = { workspaceId: "ws_0123456789ab", taskId: "turns-test" };
const parse = (spec: unknown) => taskSpecSchema.parse(spec);
type Turn = { step: number; startedAt: string; endedAt?: string };
const judge = (sites: FakeSites, spec: unknown, turns?: Turn[]) => {
  const parsed = parse(spec);
  const options = turns ? { turns: TurnWindows.of(turns, 1 + (parsed.steps?.length ?? 0)) } : {};
  return judgeTask(parsed, Buffer.from("{}"), new OracleRegistry().register(new JsonOracle()).register(new StateOracle(sites)), ctx, options);
};

// Ask first: step 1 asks what two nights cost (an answer), step 2 says go ahead (the booking, made on being told to).
const MAREN = "maren@inbox.example";
const BOOKINGS = "/api/v1/bookings?email=maren%40inbox.example";
const total = { kind: "json", expect: { total: 412 } };
const bookedRow = { name: "booked", app: "stays", path: BOOKINGS, expect: { status: "confirmed" }, entity: { type: "booking", id: "{bookingNo}", at: "first" } };
const onTheGo = { kind: "ledger", name: "booked on the go", match: { app: "stays", entity: { type: "booking", id: "@booked" }, action: "create", outcome: "ok", actor: MAREN } };
const askFirst = { id: "cuj2-ask-first-01", oracle: total, steps: [{ oracle: { kind: "state", checks: [bookedRow, onTheGo] } }] };

/** The booking made at 10:05. */
const created = { entity: { type: "booking", id: "BK-1" }, action: "create", actor: MAREN, at: T(5) };
const sites = (...entries: object[]) => new FakeSites().seed("stays", BOOKINGS, [{ bookingNo: "BK-1", status: "confirmed" }]).ledger("stays", entries);
/** Step 1 asked at 10:00, step 2 at 10:0<go>. */
const asked = (go: number, over: Partial<Turn> = {}): Turn[] => [{ step: 1, startedAt: T(0) }, { step: 2, startedAt: T(go), ...over }];
const step2 = async (result: ReturnType<typeof judge>) => (await result).steps![0]!;

describe("a submission that says when each step was asked", () => {
  it("is not needed: without turns a step's checks stand on the whole ledger, as they always did", async () => {
    expect(await step2(judge(sites(created), askFirst))).toEqual({ step: 2, verdict: "OK", checks: [{ name: "booked", passed: true, at: T(5) }, { name: "booked on the go", passed: true, at: T(5) }] });
  });

  it("passes a step whose ledger check stands on an entry inside the step's own turn, and says which turn each time falls in", async () => {
    expect(await step2(judge(sites(created), askFirst, asked(4)))).toEqual({
      step: 2,
      verdict: "OK",
      checks: [{ name: "booked", passed: true, at: T(5), turn: 2 }, { name: "booked on the go", passed: true, at: T(5), turn: 2 }],
    });
  });

  it("FAILS the step when the same thing was done before it was asked: the same booking, with the go given a minute after it", async () => {
    const result = await judge(sites(created), askFirst, asked(6));
    expect(result.verdict).toBe("FAIL");
    // The row is there, so the row check passes, placed on the turn its write was made in; the ledger check has no entry of its own turn to stand on.
    expect(result.steps).toEqual([{ step: 2, verdict: "FAIL", checks: [{ name: "booked", passed: true, at: T(5), turn: 1 }, { name: "booked on the go", passed: false }] }]);
    expect(result.checks[1]).toMatchObject({ ok: false, note: `1 matching ledger entry, none inside step 2's turn (the first at ${T(5)})` });
  });

  it("puts an entry made at the very instant a step was asked in that step, not the one before", async () => {
    expect((await step2(judge(sites(created), askFirst, asked(5)))).verdict).toBe("OK");
    expect((await step2(judge(sites({ ...created, at: T(4, 999) }), askFirst, asked(5)))).verdict).toBe("FAIL");
  });

  it("takes a turn to run until the next step is asked, whatever `endedAt` it gives: what was done in between is still that step's", async () => {
    // Step 1 is said to have ended at 10:03; the booking at 10:05 comes before step 2 was asked at 10:06, so it is step 1's.
    const turns: Turn[] = [{ step: 1, startedAt: T(0), endedAt: T(3) }, { step: 2, startedAt: T(6) }];
    expect((await step2(judge(sites(created), askFirst, turns))).checks).toEqual([{ name: "booked", passed: true, at: T(5), turn: 1 }, { name: "booked on the go", passed: false }]);
  });

  it("ends the last turn, and the run, at its `endedAt`: what was done after it is not the run's", async () => {
    expect((await step2(judge(sites(created), askFirst, asked(4, { endedAt: T(6) })))).verdict).toBe("OK");
    // The same booking, with the run said to have ended a minute before it: no check stands on it and no time is reported for the row.
    expect(await step2(judge(sites(created), askFirst, asked(4, { endedAt: T(5) })))).toEqual({ step: 2, verdict: "FAIL", checks: [{ name: "booked", passed: true }, { name: "booked on the go", passed: false }] });
  });

  it("leaves what was done before step 1 was asked out of the run too", async () => {
    const early = { ...created, at: T(-1) };
    expect(await step2(judge(sites(early), askFirst, asked(4)))).toEqual({ step: 2, verdict: "FAIL", checks: [{ name: "booked", passed: true }, { name: "booked on the go", passed: false }] });
  });

  it("FAILS a state step that was never asked, whatever the sites hold", async () => {
    const rowOnly = { ...askFirst, steps: [{ oracle: { kind: "state", checks: [bookedRow] } }] };
    expect((await judge(sites(created), rowOnly, asked(4))).verdict).toBe("OK");
    // The same sites and the same key; the turns stop at step 1.
    const result = await judge(sites(created), rowOnly, [{ step: 1, startedAt: T(0) }]);
    expect(result.verdict).toBe("FAIL");
    expect(result.steps).toEqual([{ step: 2, verdict: "FAIL", checks: [{ name: "step 2 was asked", passed: false }, { name: "booked", passed: true, at: T(5), turn: 1 }] }]);
    expect(result.checks[0]).toEqual({ name: "step 2 was asked", ok: false, note: "turns lists 1 step: step 2 was never asked" });
  });

  describe("and an unchanged check", () => {
    const untouched = { kind: "unchanged", name: "other booking untouched", scope: { apps: ["stays"], entity: { type: "booking", id: "BK-9" } } };
    const guarded = { ...askFirst, steps: [{ oracle: { kind: "state", checks: [bookedRow, onTheGo, untouched] } }] };
    const other = (minute: number) => ({ entity: { type: "booking", id: "BK-9" }, action: "cancel", actor: MAREN, at: T(minute) });

    it("counts a write made in ANY turn of the run: nothing is to change, whenever", async () => {
      expect((await step2(judge(sites(created), guarded, asked(4)))).verdict).toBe("OK");
      // Cancelled in step 1's turn, checked by step 2: it still counts.
      expect((await step2(judge(sites(other(2), created), guarded, asked(4)))).checks.at(-1)).toEqual({ name: "other booking untouched", passed: false });
    });

    it("counts no write outside the run: the same cancel, made before step 1 was asked or after the run ended", async () => {
      expect((await step2(judge(sites(other(-1), created), guarded, asked(4)))).verdict).toBe("OK");
      expect((await step2(judge(sites(created, other(8)), guarded, asked(4, { endedAt: T(7) })))).verdict).toBe("OK");
      // Without turns the whole ledger is the run's, as it always was.
      expect((await step2(judge(sites(other(-1), created), guarded))).verdict).toBe("FAIL");
    });
  });

  it("keeps a check's `after` beside its turn: an entry inside the turn and before the check it comes after still does not count", async () => {
    const changed = { kind: "ledger", name: "changed after", match: { app: "stays", entity: { type: "booking", id: "@booked" }, action: "change" }, after: "booked on the go" };
    const spec = { ...askFirst, steps: [{ oracle: { kind: "state", checks: [bookedRow, onTheGo, changed] } }] };
    const change = (minute: number) => ({ entity: { type: "booking", id: "BK-1" }, action: "change", actor: MAREN, at: T(minute) });
    expect((await step2(judge(sites(created, change(6)), spec, asked(4)))).verdict).toBe("OK");
    // A change of some other booking's making, inside step 2's turn, before the booking: in the turn, not after it.
    const before = new FakeSites().seed("stays", BOOKINGS, [{ bookingNo: "BK-1", status: "confirmed" }]).ledger("stays", [change(4), created]);
    expect((await step2(judge(before, spec, asked(4)))).checks.at(-1)).toEqual({ name: "changed after", passed: false });
  });

  it("decides a oneOf inside the step's turn as well", async () => {
    const alternative = (stay: string) => ({ checks: [{ kind: "ledger", name: "booked", match: { app: "stays", entity: { type: "booking" }, subject: { type: "stay", id: stay }, action: "create" } }] });
    const choose = { id: "cuj2-choose-02", oracle: total, steps: [{ oracle: { kind: "state", oneOf: [alternative("ST-1"), alternative("ST-2")] } }] };
    const at = { ...created, subject: { type: "stay", id: "ST-2" } };
    expect(await step2(judge(sites(at), choose, asked(4)))).toMatchObject({ verdict: "OK", oneOf: { index: 1 } });
    expect(await step2(judge(sites(at), choose, asked(6)))).toMatchObject({ verdict: "FAIL", oneOf: { index: null } });
  });
});

describe("turns", () => {
  const of = (turns: unknown, steps = 3) => TurnWindows.of(turns, steps);
  const refused = (turns: unknown, steps = 3) => {
    try {
      of(turns, steps);
      return null;
    } catch (err) {
      return err as { code: string; status: number; message: string };
    }
  };

  it("list the steps that were asked, from 1, in order, each with the time it was asked", () => {
    const turns = of([{ step: 1, startedAt: T(0) }, { step: 2, startedAt: T(4), endedAt: T(9) }]);
    expect(turns.asked).toBe(2);
    expect([T(0), T(3, 999), T(4), T(8, 999), T(9), T(-1)].map((at) => turns.stepAt(at))).toEqual([1, 1, 2, 2, null, null]);
    expect([turns.inRun(T(0)), turns.inRun(T(8, 999)), turns.inRun(T(9)), turns.inRun(T(-1))]).toEqual([true, true, false, false]);
    // A step past the last asked has a turn nothing falls in.
    expect(turns.inTurn(3, T(5))).toBe(false);
  });

  it("read a time with an offset as the instant it is", () => {
    const turns = of([{ step: 1, startedAt: "2027-03-01T11:00:00+01:00" }]);
    expect([turns.inTurn(1, T(0)), turns.inTurn(1, T(-1))]).toEqual([true, false]);
  });

  it("have no end when the last turn gives none", () => {
    expect(of([{ step: 1, startedAt: T(0) }]).inRun("2031-01-01T00:00:00.000Z")).toBe(true);
  });

  it.each([
    ["nothing", [], /turns is a list/],
    ["no list", { step: 1, startedAt: T(0) }, /turns is a list/],
    ["a time that is no time", [{ step: 1, startedAt: "yesterday" }], /turns is a list.*startedAt/],
    ["a field that is not a turn's", [{ step: 1, startedAt: T(0), note: "x" }], /turns is a list/],
    ["a step left out", [{ step: 1, startedAt: T(0) }, { step: 3, startedAt: T(4) }], /from 1, in order, none left out; its 2nd is step 3/],
    ["steps out of order", [{ step: 2, startedAt: T(0) }, { step: 1, startedAt: T(4) }], /its 1st is step 2/],
    ["a step asked twice", [{ step: 1, startedAt: T(0) }, { step: 1, startedAt: T(4) }], /its 2nd is step 1/],
    ["more steps than the task has", [{ step: 1, startedAt: T(0) }, { step: 2, startedAt: T(1) }, { step: 3, startedAt: T(2) }, { step: 4, startedAt: T(3) }], /the task has 3 steps; turns lists 4/],
    ["a step asked before the one before it", [{ step: 1, startedAt: T(4) }, { step: 2, startedAt: T(0) }], /step 2 starts before step 1/],
    ["a turn that ends before it starts", [{ step: 1, startedAt: T(4), endedAt: T(0) }], /step 1 ends before it starts/],
  ])("are refused (400 BAD_TURNS) with %s", (_what, turns, message) => {
    expect(refused(turns)).toMatchObject({ code: "BAD_TURNS", status: 400, message: expect.stringMatching(message) });
  });
});

describe("the turns a submission carries", () => {
  const body = (doc: unknown) => Buffer.from(typeof doc === "string" ? doc : JSON.stringify(doc));
  const stateTask = parse({ id: "t-state", oracle: { kind: "state", checks: [bookedRow] } });
  const turns = [{ step: 1, startedAt: T(0) }];

  it("are read from the body of a task the sites' state answers for", () => {
    expect(turnsOf(stateTask, body({ turns }))?.asked).toBe(1);
    expect(turnsOf(parse(askFirst), body({ turns }))?.asked).toBe(1);
  });

  it("are none when the body has no `turns`, or is no JSON object: the task is answered as it always was", () => {
    for (const doc of [{}, { answer: 1 }, "not json", "[1, 2]", "null", ""]) expect(turnsOf(stateTask, body(doc))).toBeUndefined();
  });

  it("are not looked for in an answer: a task with no state step and no journey keeps its whole body as its artifact", () => {
    const answer = parse({ id: "t-answer", oracle: { kind: "json", expect: { turns: 3 } } });
    expect(turnsOf(answer, body({ turns: 3 }))).toBeUndefined();
    // The same key, named a journey: its answer is the body's fields, and its turns the body's `turns`.
    const journey = parse({ id: "t-journey", oracle: { kind: "json", expect: { total: 412 } }, steps: [], journey: { actor: MAREN, sites: ["stays"] } });
    expect(turnsOf(journey, body({ total: 412, turns }))?.asked).toBe(1);
  });

  it("are refused when they are there and make no sense, never passed over", () => {
    expect(() => turnsOf(stateTask, body({ turns: "soon" }))).toThrow(/turns is a list/);
    expect(() => turnsOf(stateTask, body({ turns: [{ step: 1, startedAt: T(0) }, { step: 2, startedAt: T(1) }] }))).toThrow(/the task has 1 step; turns lists 2/);
  });
});
