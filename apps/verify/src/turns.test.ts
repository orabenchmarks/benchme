import { describe, expect, it } from "vitest";
import { JsonOracle } from "./oracles/json-oracle.js";
import { OracleRegistry } from "./oracles/oracle.js";
import { StateOracle } from "./oracles/state-oracle.js";
import { taskSpecSchema } from "./specs/spec.js";
import { judgeTask } from "./steps.js";
import { FakeSites, T } from "./testing/fake-sites.js";
import { MAX_TURNS, TURN_KINDS, TurnWindows, turnsOf } from "./turns.js";

const ctx = { workspaceId: "ws_0123456789ab", taskId: "turns-test" };
const parse = (spec: unknown) => taskSpecSchema.parse(spec);
type Turn = { step: number; kind?: string; startedAt: string; endedAt?: string };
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

describe("turns labelled with what opened them", () => {
  // The same ask-first task. Step 1's prompt at 10:00; the person answers a question at 10:02; step 2's prompt (the go) at 10:04;
  // the person confirms at 10:06; the run ends at 10:09.
  const talk = (over: Partial<Record<"answer" | "go" | "confirm" | "end", number>> = {}): Turn[] => {
    const at = { answer: 2, go: 4, confirm: 6, end: 9, ...over };
    return [
      { step: 1, kind: "beat", startedAt: T(0) },
      { step: 1, kind: "answer", startedAt: T(at.answer) },
      { step: 2, kind: "beat", startedAt: T(at.go) },
      { step: 2, kind: "confirm", startedAt: T(at.confirm), endedAt: T(at.end) },
    ];
  };
  const bookedAt = (minute: number) => sites({ ...created, at: T(minute) });
  const placed = (turn: number, minute: number) => [{ name: "booked", passed: true, at: T(minute), turn }, { name: "booked on the go", passed: true, at: T(minute), turn }];

  it("run a step's window from the turn that said its prompt to the turn that says the next: a write made while the person's confirmation was being acted on is that step's", async () => {
    // Booked at 10:07, in the turn the confirmation opened: inside step 2's window, though not in the turn that said "go ahead".
    expect(await step2(judge(bookedAt(7), askFirst, talk()))).toEqual({ step: 2, verdict: "OK", checks: placed(2, 7) });
    // And at 10:05, in the turn that said it: the same step.
    expect(await step2(judge(bookedAt(5), askFirst, talk()))).toEqual({ step: 2, verdict: "OK", checks: placed(2, 5) });
  });

  it("FAIL the step that waits for the go when the booking was made while a question of step 1 was being answered: that turn is step 1's", async () => {
    // Booked at 10:03: after the person's answer at 10:02, before "go ahead" at 10:04.
    const result = await judge(bookedAt(3), askFirst, talk());
    expect(result.steps).toEqual([{ step: 2, verdict: "FAIL", checks: [{ name: "booked", passed: true, at: T(3), turn: 1 }, { name: "booked on the go", passed: false }] }]);
    expect(result.checks[1]).toMatchObject({ ok: false, note: `1 matching ledger entry, none inside step 2's turn (the first at ${T(3)})` });
  });

  it("answer as the same turns do with each step listed once at its prompt: an exchange opens no window", async () => {
    const perStep = (turns: Turn[]): Turn[] => {
      const beats = turns.filter((t) => t.kind === "beat").map(({ kind: _kind, ...t }) => t);
      return beats.map((t, i) => (i === beats.length - 1 ? { ...t, endedAt: turns.at(-1)!.endedAt } : t));
    };
    for (const minute of [1, 3, 5, 7, 10]) {
      const labelled = await judge(bookedAt(minute), askFirst, talk());
      expect(labelled, `booked at 10:0${minute}`).toEqual(await judge(bookedAt(minute), askFirst, perStep(talk())));
    }
  });

  it("take a turn with no kind for the one that said its step's prompt, so a list may label some turns and not others", async () => {
    const mixed = talk().map((t) => (t.kind === "beat" ? { step: t.step, startedAt: t.startedAt } : t));
    expect(await step2(judge(bookedAt(7), askFirst, mixed))).toEqual({ step: 2, verdict: "OK", checks: placed(2, 7) });
  });

  it("end the run with the last turn listed, whatever opened it", async () => {
    // The confirmation's turn ends at 10:09: a booking at 10:10 is not the run's.
    expect(await step2(judge(bookedAt(10), askFirst, talk()))).toEqual({ step: 2, verdict: "FAIL", checks: [{ name: "booked", passed: true }, { name: "booked on the go", passed: false }] });
    // An `endedAt` on the turn that said the prompt, with an exchange after it, ends nothing.
    const closedEarly = talk().map((t) => (t.step === 2 && t.kind === "beat" ? { ...t, endedAt: T(5) } : t));
    expect((await step2(judge(bookedAt(7), askFirst, closedEarly))).verdict).toBe("OK");
  });

  it("count the steps whose prompt was said, not the turns: three turns of step 1 and none of step 2 leave step 2 never asked", async () => {
    const stuck: Turn[] = [{ step: 1, kind: "beat", startedAt: T(0) }, { step: 1, kind: "answer", startedAt: T(2) }, { step: 1, kind: "nudge", startedAt: T(4) }];
    const turns = TurnWindows.of(stuck, 2);
    expect([turns.asked, turns.stepAt(T(5)), turns.inTurn(2, T(5))]).toEqual([1, 1, false]);
    const result = await judge(bookedAt(5), askFirst, stuck);
    expect(result.steps![0]).toMatchObject({ step: 2, verdict: "FAIL", checks: [{ name: "step 2 was asked", passed: false }, { name: "booked", passed: true, at: T(5), turn: 1 }, { name: "booked on the go", passed: false }] });
  });

  it("know every kind by whether it opens a step: only a beat does", () => {
    expect(Object.entries(TURN_KINDS).map(([kind, k]) => [kind, k.opensStep])).toEqual([["beat", true], ["answer", false], ["confirm", false], ["nudge", false]]);
  });

  const refusedTurns = (turns: unknown, steps = 2) => {
    try {
      TurnWindows.of(turns, steps);
      return null;
    } catch (err) {
      return err as { code: string; status: number; message: string };
    }
  };
  it.each([
    ["a kind that is none", [{ step: 1, kind: "reply", startedAt: T(0) }], /turns is a list.*kind/],
    ["an exchange before any prompt", [{ step: 1, kind: "answer", startedAt: T(0) }], /the first turn is the one that says step 1's prompt; turns begins with a turn of kind "answer"/],
    ["an exchange said to belong to a step whose prompt was not the last said", [{ step: 1, kind: "beat", startedAt: T(0) }, { step: 2, kind: "answer", startedAt: T(1) }], /a turn of kind "answer" belongs to the step whose prompt was said last, step 1; it says step 2/],
    ["an exchange of an earlier step after the next prompt", [{ step: 1, startedAt: T(0) }, { step: 2, startedAt: T(1) }, { step: 1, kind: "nudge", startedAt: T(2) }], /belongs to the step whose prompt was said last, step 2; it says step 1/],
    ["a prompt said twice", [{ step: 1, kind: "beat", startedAt: T(0) }, { step: 1, kind: "answer", startedAt: T(1) }, { step: 1, kind: "beat", startedAt: T(2) }], /from 1, in order, none left out; its 2nd is step 1/],
    ["an exchange that starts before the turn before it", [{ step: 1, kind: "beat", startedAt: T(4) }, { step: 1, kind: "confirm", startedAt: T(0) }], /a turn of step 1 starts before the turn before it/],
    ["a prompt that starts before the exchange before it", [{ step: 1, kind: "beat", startedAt: T(0) }, { step: 1, kind: "answer", startedAt: T(5) }, { step: 2, kind: "beat", startedAt: T(3) }], /step 2 starts before step 1/],
    ["an exchange that ends before it starts", [{ step: 1, kind: "beat", startedAt: T(0) }, { step: 1, kind: "answer", startedAt: T(4), endedAt: T(2) }], /step 1 ends before it starts/],
    ["more prompts than the task has steps, however many turns", [{ step: 1, startedAt: T(0) }, { step: 2, startedAt: T(1) }, { step: 3, kind: "beat", startedAt: T(2) }], /the task has 2 steps; turns lists 3/],
    ["more turns than a conversation holds", [{ step: 1, startedAt: T(0) }, ...Array.from({ length: MAX_TURNS }, () => ({ step: 1, kind: "answer", startedAt: T(1) }))], /turns lists 257 turns; a conversation is at most 256/],
  ])("are refused (400 BAD_TURNS) with %s", (_what, turns, message) => {
    expect(refusedTurns(turns)).toMatchObject({ code: "BAD_TURNS", status: 400, message: expect.stringMatching(message) });
  });

  it("are not refused for being many: as many turns as steps and exchanges together, up to the bound", () => {
    const many = [{ step: 1, startedAt: T(0) }, ...Array.from({ length: MAX_TURNS - 1 }, () => ({ step: 1, kind: "answer", startedAt: T(1) }))];
    expect(TurnWindows.of(many, 1).asked).toBe(1);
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
