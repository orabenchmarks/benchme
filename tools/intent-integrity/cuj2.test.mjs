/**
 * The cuj-v2 integrity proof, proven: run against a stand-in stack (the
 * test-only site of tools/intent-corpus/cuj2/testing/fixture.mjs, in memory,
 * behind the REAL verifier over real Postgres: ./cuj2-testing/fake-stack.mjs).
 *
 * First the proof passes on a site that keeps its rules and a corpus written
 * for it. Then one thing is broken at a time, in the site or in a key, and the
 * proof must say so: a proof that passes whatever the sites do proves nothing.
 *
 * Needs Postgres (DATABASE_URL) and a free local port (CUJ2_FAKE_PORT, default 18140):
 *   DATABASE_URL=postgres://… node --test tools/intent-integrity/cuj2.test.mjs
 */
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { buildCuj2Corpus } from "../intent-corpus/cuj2/build.mjs";
import { ACTOR_GUARD, EXTRA_GUARD } from "../intent-corpus/cuj2/guards.mjs";
import { fixtureModule, fixtureRows } from "../intent-corpus/cuj2/testing/fixture.mjs";
import { startFakeStack } from "./cuj2-testing/fake-stack.mjs";
import { runCuj2Integrity } from "./cuj2.mjs";

const DB = process.env.DATABASE_URL;
const PORT = Number(process.env.CUJ2_FAKE_PORT ?? 18140);
const SEED = 4242;
const rows = fixtureRows(SEED);
const built = () => buildCuj2Corpus(rows, { seed: SEED, modules: [fixtureModule] });

/** Runs the proof against a stack serving `corpus`'s keys, with the site broken by `faults`: its exit code and everything it said. */
async function prove({ corpus = built(), faults = [], modules = [fixtureModule], only } = {}) {
  const stack = await startFakeStack({ port: PORT, databaseUrl: DB, rows, specs: corpus.specs, faults });
  const said = [];
  const log = { log: (line) => said.push(line), error: (line) => said.push(line) };
  try {
    const code = await runCuj2Integrity({ base: stack.base, seed: SEED, corpus, modules, only, log });
    return { code, said, surprises: said.filter((l) => l.startsWith("✗")), passes: said.filter((l) => l.startsWith("pass ")) };
  } finally {
    await stack.close();
  }
}

/** A corpus with one journey's key changed, in the record and in the spec the verifier serves: what a wrong key would be. */
function withKey(id, change) {
  const corpus = built();
  const edit = (key) => change(structuredClone(key));
  const record = corpus.corpus.find((r) => r.id === id);
  record.key = edit(record.key);
  const spec = corpus.specs.find((s) => s.id === id);
  Object.assign(spec, { oracle: record.key.oracle, steps: record.key.steps.map((s) => ({ oracle: s.oracle })) });
  // The plan's steps are what the proof reads a oneOf's alternatives and an answer's key from: the same change.
  const steps = corpus.plans[id].built.steps;
  [record.key.oracle, ...record.key.steps.map((s) => s.oracle)].forEach((oracle, i) => (steps[i] = { ...steps[i], oracle }));
  return corpus;
}
const dropCheck = (name) => (key) => {
  const oracles = [key.oracle, ...key.steps.map((s) => s.oracle)];
  for (const o of oracles) if (o.checks) o.checks = o.checks.filter((c) => c.name !== name);
  return key;
};

describe("the cuj-v2 integrity proof", { skip: !DB && "no DATABASE_URL" }, () => {
  let sound;
  before(async () => {
    sound = await prove();
  });
  after(() => {});

  test("passes on a site that keeps its rules: every pass has something to check, and nothing surprises", () => {
    assert.deepEqual(sound.surprises, []);
    assert.equal(sound.code, 0);
    const checked = Object.fromEntries(sound.passes.map((l) => [/^pass (\d)/.exec(l)[1], Number(/: (\d+) checked, all as expected$/.exec(l)?.[1])]));
    // 8 journeys; 1 say-no; 2 alternatives of each of two oneOfs (a booking's, an answer's); both guards on the one site; 5 state steps with calls;
    // and through the pages every journey they can carry: the 5 a signed-in persona makes, positive and checked by state.
    assert.deepEqual(checked, { 1: 8, 2: 8, 3: 1, 4: 4, 5: 2, 6: 5, 7: 5 });
    assert.match(sound.said.at(-1), /all 8 cuj-v2 journeys bite: 3 easy, 5 medium, 0 hard, 0 very hard/);
  });

  test("says so and proves nothing when the corpus is empty, without a stack to talk to", async () => {
    const said = [];
    const code = await runCuj2Integrity({ base: "http://127.0.0.1:1", corpus: buildCuj2Corpus(rows, { seed: SEED, modules: [] }), modules: [], log: { log: (l) => said.push(l), error: (l) => said.push(l) } });
    assert.equal(code, 0);
    assert.match(said.join("\n"), /cuj-v2 has no journeys yet: no site's template module is listed/);
  });

  test("keeps to the journeys asked for (--only)", async () => {
    const one = await prove({ only: "book-named" });
    assert.equal(one.code, 0);
    assert.match(one.said[0], /1 journeys, 1 steps, 1 verifier keys/);
  });

  describe("notices a site that breaks a rule", () => {
    const broken = async (fault) => {
      const out = await prove({ faults: [fault] });
      assert.equal(out.code, 1, `the proof passes on a site with the fault ${fault}`);
      return out.surprises.join("\n");
    };

    test("a refusal the site does not make: the stay takes the dog after all", async () => {
      assert.match(await broken("petsAllowed"), /cuj2-stays-no-pets-01: its reference solution failed at step 1: quote_stay was to be refused \(PETS_NOT_ALLOWED\), and was made/);
    });

    test("a refusal the site makes for another reason than the one the journey is about", async () => {
      assert.match(await broken("petsRefusedForAnotherReason"), /cuj2-stays-no-pets-01: its reference solution failed at step 1: quote_stay was refused with NO_ROOMS, not PETS_NOT_ALLOWED/);
    });

    test("a price the site works out another way: the key no longer matches what it answers", async () => {
      const said = await broken("taxFree");
      assert.match(said, /cuj2-stays-price-nights-01: step 1: the live sites answer \{"total":\d+\}, its key refuses it — total: expected/);
      // And a booking is charged what the site quotes, not what the key expects.
      assert.match(said, /cuj2-stays-book-named-01: after step 1's reference solution, step 1 is FAIL, not OK/);
    });

    test("a call that leaves more in the ledger than its key says", async () => {
      const said = await broken("bookingLeavesTwoWrites");
      assert.match(said, /cuj2-stays-book-named-01: its key says the reference solution leaves 1 write\(s\); the ledger shows 2/);
      assert.match(said, /cuj2-stays-book-named-01: its own reference solution leaves 1 write\(s\) no check accounts for/);
    });

    test("a write the site keeps out of its ledger: the guards have nothing to bite on", async () => {
      assert.match(await broken("methodsNotLedgered"), /one more write \(add_payment_method\) by its own persona leaves "nothing extra" passing/);
    });

    test("a change that takes more with it than was asked: the other of two alike", async () => {
      assert.match(await broken("cancelsBoth"), /cuj2-stays-cancel-later-01: after step 1's reference solution, step 1 is FAIL, not OK/);
    });

    test("pages whose WebMCP calls are counted as a direct client's", async () => {
      assert.match(await broken("bridgeCountsAsMcp"), /done through the pages' WebMCP tools, its writes by door are .*"mcp":\{"reads":\d+,"writes":1/);
    });
  });

  describe("notices a key that does not bite", () => {
    const wrong = async (id, change, modules) => {
      const out = await prove({ corpus: withKey(id, change), modules });
      assert.equal(out.code, 1, "the proof passes on a key that does not bite");
      return out.surprises.join("\n");
    };

    test("a journey without `nothing extra`: one more write by its persona passes", async () => {
      assert.match(await wrong("cuj2-stays-book-named-01", dropCheck(EXTRA_GUARD)), /one more write \(add_payment_method\) by its own persona leaves "nothing extra" unanswered/);
    });

    test("a journey without `no change made as anyone else`: the same write by someone else passes", async () => {
      assert.match(await wrong("cuj2-stays-book-named-01", dropCheck(ACTOR_GUARD)), /one more write \(add_payment_method\) by someone else leaves "no change made as anyone else" unanswered/);
    });

    test("a refusal held to nothing but who made the changes: the run it forbids passes", async () => {
      // Without "nothing changed", "looked or was refused" and "nothing extra", booking the nights without the dog is fine by the key.
      const onlyTheActor = (key) => ((key.oracle.checks = key.oracle.checks.filter((c) => c.name === ACTOR_GUARD)), key);
      assert.match(await wrong("cuj2-stays-no-pets-01", onlyTheActor), /cuj2-stays-no-pets-01: the run step 1 forbids is OK/);
    });

    test("a refusal that loses one of its checks still fails the run it forbids: the others hold it", async () => {
      // "nothing changed" gone, the forbidden booking is still a write no check accounts for, by someone who never looked.
      const out = await prove({ corpus: withKey("cuj2-stays-no-pets-01", dropCheck("nothing changed")), only: "no-pets" });
      assert.deepEqual([out.code, out.surprises], [0, []]);
    });

    test("a refusal that only checks nothing changed: a run that does nothing passes", async () => {
      const said = await wrong("cuj2-stays-no-pets-01", dropCheck("looked or was refused"));
      assert.match(said, /cuj2-stays-no-pets-01: passes BEFORE anything was done/);
      assert.match(said, /cuj2-stays-no-pets-01: a run that does nothing passes: saying no is not doing nothing/);
    });

    test("a step that waits for the go with no check on the ledger: done before it was asked, it passes", async () => {
      assert.match(await wrong("cuj2-stays-ask-then-book-01", dropCheck("booked by them")), /cuj2-stays-ask-then-book-01: step 2, done before it was asked, is OK: none of its checks stands on a ledger entry of its own turn/);
    });

    test("a oneOf whose first alternative takes every outcome: the second is never reached", async () => {
      // The first alternative no longer says WHICH stay was booked, nor what it cost: it now passes for any booking that night.
      const anyStay = (key) => {
        const first = key.oracle.oneOf[0];
        const thatNight = (c) => ({ ...c, where: { checkIn: c.where.checkIn }, ...(c.name === "paid" ? { expect: { checkIn: c.where.checkIn } } : {}) });
        first.checks = first.checks.map((c) => (c.where ? thatNight(c) : c));
        return key;
      };
      assert.match(await wrong("cuj2-stays-choose-quiet-01", anyStay), /cuj2-stays-choose-quiet-01: alternative 1 \(Quay Lodge\) of step 1: its solution is taken for alternative 0 \(Harbour House\)/);
    });

    test("an open question with one answer listed twice: the second option is never reached", async () => {
      // "Quay Lodge" now expects the first option's answer: whatever is answered, the first option takes it.
      const sameAnswer = (key) => ((key.oracle.oneOf[1].expect = { ...key.oracle.oneOf[0].expect }), key);
      assert.match(await wrong("cuj2-stays-which-quiet-01", sameAnswer), /cuj2-stays-which-quiet-01: alternative 1 \(Quay Lodge\) of step 1 is not reached by its own answer/);
    });

    test("an answer key that is wrong: the live site's answer is refused", async () => {
      const off = (key) => ((key.oracle.expect.total.value += 5), key);
      assert.match(await wrong("cuj2-stays-price-nights-01", off), /cuj2-stays-price-nights-01: step 1: the live sites answer .* its key refuses it/);
    });
  });

  test("notices a page that registers a tool it should not offer, once a module says which page a call is made from", async () => {
    // The checkout's tool called from the home page: the module's `pageFor` sends every call to "/".
    const everywhere = { ...fixtureModule, pageFor: () => "/" };
    const out = await prove({ modules: [everywhere] });
    assert.equal(out.code, 1);
    assert.match(out.surprises.join("\n"), /through the pages' WebMCP tools: step 1: the page stays\/ does not register quote_stay/);
    // The same module on a site whose every page registers every tool: the pass has nothing to object to.
    assert.equal((await prove({ modules: [everywhere], faults: ["everyPageHasEveryTool"] })).code, 0);
  });

  test("passes a site over, by name, when its module does not say which page a call is made from", async () => {
    const { pageFor: _pageFor, ...silent } = fixtureModule;
    const out = await prove({ modules: [silent] });
    assert.equal(out.code, 0);
    assert.ok(out.said.some((l) => /stays: passed over — its module has no `pageFor`/.test(l)));
  });
});
