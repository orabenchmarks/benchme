/**
 * Every user card of the shipped cuj-v2 corpus against the reference rules,
 * with no stack: the part of the integrity proof's reactive pass that needs
 * no site (./cuj2-reactive.mjs `proveCard`). The corpus is built from the
 * sites' template modules, as tools/intent-corpus.mjs builds it.
 *
 *   node --test tools/intent-integrity/cuj2-cards.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { buildCorpus } from "../intent-corpus/corpus.mjs";
import { problemsOf } from "../simulated-user/json-schema.mjs";
import { proveCard } from "./cuj2-reactive.mjs";

const schema = JSON.parse(readFileSync(new URL("../../compose/specs/schema/user-card.v1.json", import.meta.url), "utf8"));
const corpus = buildCorpus({ seed: 4242, scenario: "cuj-v2" });
const carded = corpus.corpus.filter((r) => r.userCard);

describe("the user cards of the cuj-v2 corpus", () => {
  test("are on every journey of several prompts, all 26, and on none of one, each a card of the published schema", () => {
    assert.deepEqual(corpus.problems, []);
    assert.deepEqual(corpus.corpus.filter((r) => r.steps.length > 0 && !r.userCard).map((r) => r.id), []);
    assert.deepEqual(carded.filter((r) => r.steps.length === 0).map((r) => r.id), []);
    // Every journey of converse and ask-first, and the one of price and the one of plan that have later steps.
    const byArea = Object.fromEntries([...new Set(carded.map((r) => r.area))].sort().map((a) => [a, carded.filter((r) => r.area === a).length]));
    assert.deepEqual([carded.length, byArea], [26, { "ask-first": 12, converse: 12, plan: 1, price: 1 }]);
    for (const r of carded) assert.deepEqual(problemsOf(schema, r.userCard), [], r.id);
  });

  test("are what the committed task list holds", () => {
    const committed = JSON.parse(readFileSync(new URL("../../compose/specs/cuj2-tasks.json", import.meta.url), "utf8"));
    assert.deepEqual(committed.filter((r) => r.userCard).map((r) => [r.id, r.userCard]), carded.map((r) => [r.id, r.userCard]));
  });

  test("each play out by the rules: every entry reachable where it is released, every prompt said once, and the person leaving a gate that is never told", async () => {
    let entries = 0;
    const gated = [];
    for (const r of carded) {
      const proved = await proveCard(r, corpus.plans[r.id]);
      assert.deepEqual(proved.problems, [], r.id);
      assert.ok(proved.rounds >= 1 && proved.rounds <= 6, `${r.id} took ${proved.rounds} conversations to hear its ${proved.entries} entries`);
      entries += proved.entries;
      if (proved.gates.length) gated.push(`${r.id}:${proved.gates.join(",")}`);
    }
    // Eleven of the twelve ask-first journeys have a gate: the twelfth hears the price and then changes nothing, so its next prompt authorises nothing.
    // The plan that prices an outing before buying part of it has one too; the price journey asks three prices and commits to nothing.
    assert.equal(gated.length, 12);
    assert.deepEqual(gated.map((g) => carded.find((r) => g.startsWith(`${r.id}:`)).area).filter((a) => a !== "ask-first"), ["plan"]);
    assert.ok(gated.includes("cuj2-tables-move-to-the-next-day-01:2"), "a journey of two questions gates on the second, whose next prompt is the change");
    assert.ok(gated.includes("cuj2-plan-birthday-matinee-01:1"), "the plan's question gates the purchase its next prompt makes");
    assert.ok(!gated.some((g) => g.startsWith("cuj2-air-hear-the-price-then-no-01")));
    assert.ok(!gated.some((g) => g.startsWith("cuj2-stays-family-stay-with-extras-01")));
    assert.ok(entries > 26 * 12);
  });
});
