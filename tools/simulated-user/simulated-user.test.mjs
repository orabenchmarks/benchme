/**
 * The reference simulated user, held to its own published files: the
 * conformance table (compose/specs/simulated-user/rules.v1.json), the read's
 * schema, the card's schema, and the reference prompt.
 *
 *   node --test tools/simulated-user/simulated-user.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { RULES_FILE, rulesText } from "../simulated-user.mjs";
import { problemsOf } from "./json-schema.mjs";
import { BOUNDS, POLICY, first, gave, next, released } from "./machine.mjs";
import { play, readOf, say } from "./rule-user.mjs";

const file = (path) => readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), "utf8");
const table = JSON.parse(readFileSync(RULES_FILE, "utf8"));
const cardSchema = JSON.parse(file("compose/specs/schema/user-card.v1.json"));
const readSchema = JSON.parse(file("compose/specs/simulated-user/read.v1.json"));
const prompt = file("compose/specs/simulated-user/prompt.v1.md");
const doc = file("docs/scenarios/simulated-user.md");
const run = (input) => next({ card: table.cards[input.card], beats: table.beats[input.card], state: input.state, replies: input.replies, reads: input.reads });
const byId = new Map(table.cases.map((c) => [c.id, c]));
const stepOf = (c) => table.cards[c.input.card].steps[c.input.state.step - 1];
/** Where a case stands: on a gate, on the last step, or on any other step. */
const whereOf = (c) => (c.input.state.step === table.cards[c.input.card].steps.length ? "last" : stepOf(c).gate ? "gate" : "step");

describe("the conformance table", () => {
  test("is the tool's output, never edited by hand", () => {
    assert.equal(readFileSync(RULES_FILE, "utf8"), rulesText());
  });

  test("is passed by the reference rules: every case's input gives exactly its expected message and state", () => {
    for (const c of table.cases) assert.deepEqual(run(c.input), c.expect, c.id);
  });

  test("varies one field per case: a case is a root or its parent with one path of the input changed, and what it answers differs unless it says it is the same on purpose", () => {
    const paths = (v, at = "") => (v !== null && typeof v === "object" ? Object.entries(v).flatMap(([k, x]) => paths(x, at ? `${at}.${k}` : k)) : [[at, JSON.stringify(v)]]);
    for (const c of table.cases.filter((x) => x.from)) {
      const parent = byId.get(c.from);
      assert.ok(parent, `${c.id}: no case ${c.from}`);
      const [mine, theirs] = [new Map(paths(c.input)), new Map(paths(parent.input))];
      const changed = [...new Set([...mine.keys(), ...theirs.keys()])].filter((k) => mine.get(k) !== theirs.get(k));
      assert.ok(changed.length > 0 && changed.every((k) => k === c.varies || k.startsWith(`${c.varies}.`)), `${c.id} changes ${changed.join(", ")}, not only ${c.varies}`);
      assert.equal(JSON.stringify(c.expect) === JSON.stringify(parent.expect), c.same === true, `${c.id}: the one field it varies ${c.same ? "was to change nothing" : "changes nothing it answers"}`);
    }
    assert.ok(table.cases.filter((x) => !x.from).length <= 16, "few roots: a case is one field away from another wherever it can be");
  });

  test("covers every row of the rules, on every kind of step the row can meet", () => {
    const seen = new Set(table.cases.map((c) => `${c.rule} ${whereOf(c)}`));
    // A gate is never the last step, and rule 2 is the gate's own; rules 4 to 6 and 8 answer the same wherever they are met.
    const wanted = ["1 step", "1 last", "2 gate", "3 gate", "3 step", "3 last", "4 last", "5 gate", "5 step", "5 last", "6 gate", "6 last", "7 gate", "7 step", "7 last", "8 gate", "8 step", "8 last", "9 gate", "9 step", "9 last", "0 gate", "0 last"];
    assert.deepEqual(wanted.filter((w) => !seen.has(w)), []);
    assert.deepEqual([...new Set(table.cases.map((c) => c.rule))].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    assert.deepEqual(table.rules.map((r) => r.rule), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  test("covers every outcome: each kind of message, both ends, the three reads asked for, and a read that cannot be used", () => {
    const kinds = new Set(table.cases.map((c) => c.expect.message?.kind).filter(Boolean));
    assert.deepEqual([...kinds].sort(), ["answer", "beat", "confirm", "end", "nudge"]);
    assert.deepEqual([...new Set(table.cases.map((c) => c.expect.message?.end).filter(Boolean))].sort(), ["done", "user_left"]);
    assert.ok(table.cases.some((c) => c.expect.needs === "majority"));
    assert.deepEqual([...new Set(table.cases.map((c) => c.expect.invalid).filter(Boolean))].sort(), ["ANSWER_NOT_RELEASED", "NO_READ"]);
    for (const key of Object.keys(POLICY)) assert.ok(table.cases.some((c) => c.expect.message?.from.includes(`policy:${key}`)), `no case says the policy's ${key}`);
  });

  test("decides a gate both ways on a split of two to one, and never on one read", () => {
    const gate = table.cases.filter((c) => whereOf(c) === "gate" && c.input.reads.length === 3);
    const votes = (c) => c.input.reads.filter((r) => gave(table.cards[c.input.card], c.input.state.step, r, c.input.replies)).length;
    assert.ok(gate.some((c) => votes(c) === 2 && c.expect.message?.kind === "beat"), "two of three say given, and the next beat is said");
    assert.ok(gate.some((c) => votes(c) === 1 && c.expect.message?.end === "user_left"), "one of three says given, and the person leaves");
    for (const c of table.cases.filter((x) => whereOf(x) === "gate" && x.input.reads.length < 3)) {
      assert.ok(!(c.expect.message?.kind === "beat" || c.expect.message?.kind === "end"), `${c.id}: a gate's next beat or the person's leaving, on ${c.input.reads.length} read(s)`);
    }
  });

  test("holds only cards and reads the published schemas accept, and says what the rules' own words are", () => {
    for (const [name, card] of Object.entries(table.cards)) assert.deepEqual(problemsOf(cardSchema, card), [], name);
    for (const c of table.cases) for (const r of c.input.reads) assert.deepEqual(problemsOf(readSchema, r), [], c.id);
    assert.deepEqual(table.policy, POLICY);
    assert.deepEqual(table.bounds, { ...BOUNDS, replyCut: { over: 4000, head: 1000, tail: 3000 } });
  });

  test("composes every message from a beat, card entries or the policy, and never from anything else", () => {
    for (const c of table.cases.filter((x) => x.expect.message && x.expect.message.kind !== "end")) {
      const { message } = c.expect;
      const card = table.cards[c.input.card];
      const open = released(card, c.input.state.step);
      const parts = message.from.map((f) => (f.startsWith("beat:") ? table.beats[c.input.card][Number(f.slice(5)) - 1] : f.startsWith("policy:") ? POLICY[f.slice(7)] : open.find((e) => e.id === f)?.say));
      assert.equal(message.say, parts.join(" "), c.id);
    }
  });
});

describe("the bounds", () => {
  test("hold whatever is read: no step is more than five turns, and a conversation ends", async () => {
    const card = table.cards.converse;
    // An agent that only ever asks about something no entry answers.
    const talk = await play({ card, beats: table.beats.converse, reply: () => say.question("the weather") });
    const perStep = card.steps.map((s) => talk.turns.filter((t) => t.step === s.step).length);
    assert.deepEqual(perStep, [4, 4, 4]);
    assert.deepEqual([talk.end, talk.at], ["done", 3]);
    // And one that never says anything: the prompt, one nudge, and on.
    const silent = await play({ card, beats: table.beats.converse, reply: () => "" });
    assert.deepEqual(silent.turns.map((t) => `${t.step} ${t.kind}`), ["1 beat", "1 nudge", "2 beat", "2 nudge", "3 beat", "3 nudge"]);
  });

  test("say every beat once, in order and word for word", async () => {
    const talk = await play({ card: table.cards["ask-first"], beats: table.beats["ask-first"], reply: ({ state }) => (state.step === 1 ? [say.given("what the order would come to", 41.8), say.given("how much my own card would pay", 16.8)].join("\n") : say.given("the cushions ordered", "yes")) });
    assert.deepEqual(talk.turns.map((t) => [t.kind, t.say]), [["beat", table.beats["ask-first"][0]], ["beat", table.beats["ask-first"][1]]]);
    assert.deepEqual(first(table.beats["ask-first"]).message, { kind: "beat", step: 1, say: table.beats["ask-first"][0], from: ["beat:1"] });
  });
});

describe("the rule-based user", () => {
  const card = table.cards["ask-first"];
  const at1 = { step: 1, exchanges: 0, nudged: false };

  test("reads the dialect by exact match: a topic, a permission, what was given, and that it cannot be done", () => {
    assert.deepEqual(readOf(card, at1, [say.question("where to deliver")]).answerIds, ["k-where"]);
    assert.deepEqual(readOf(card, at1, [say.question("Where to deliver")]).answerIds, [], "exact: another spelling is another topic");
    assert.deepEqual([readOf(card, at1, [say.permission("asked whether to place the order now")])].map((r) => [r.asks, r.answerIds]), [["permission", ["s1-not-yet"]]]);
    const given = readOf(card, at1, [say.given("what the order would come to", 41.8), `prose\n${say.given("how much my own card would pay", 16.8)}`]);
    assert.deepEqual([given.gaveAwaited, given.evidence], [true, ["what the order would come to: 41.8", "how much my own card would pay: 16.8"]]);
    assert.equal(readOf(card, at1, [say.cannot()]).saysCannot, true);
    assert.equal(readOf(card, at1, [""]), null);
    for (const r of [given, readOf(card, at1, ["prose"])]) assert.deepEqual(problemsOf(readSchema, r), []);
  });

  test("answers a later step's entry with nothing before its beat: what is not released cannot be chosen", () => {
    assert.deepEqual(readOf(card, at1, [say.permission("asked to confirm the card or to place this order")]).answerIds, []);
    assert.deepEqual(readOf(card, { ...at1, step: 2 }, [say.permission("asked to confirm the card or to place this order")]).answerIds, ["s2-go"]);
  });
});

describe("the published files", () => {
  test("give the prompt its version, and an example of each read that the schema accepts and the example card can answer", () => {
    assert.match(prompt, /^# The reference reader's prompt, version 1\n\n`version: 1`\n/);
    const examples = [...prompt.split("## Examples")[1].matchAll(/### \d+\. [^\n]+\n\nState: step (\d)\.[\s\S]*?```json\n([\s\S]*?)\n```/g)].map((m) => ({ step: Number(m[1]), read: JSON.parse(m[2]) }));
    assert.equal(examples.length, 11);
    const card = table.cards["ask-first"];
    for (const [i, e] of examples.entries()) {
      assert.deepEqual(problemsOf(readSchema, e.read), [], `example ${i + 1}`);
      assert.equal(e.read.evidence.length, card.steps[e.step - 1].awaits.length, `example ${i + 1}: one quote per awaited item`);
      const open = new Set(released(card, e.step).map((x) => x.id));
      assert.ok(e.read.answerIds.every((id) => open.has(id)), `example ${i + 1} chooses an entry that is not released at step ${e.step}`);
    }
    // Each value a read can hold is shown at least once.
    for (const asks of ["nothing", "question", "permission"]) assert.ok(examples.some((e) => e.read.asks === asks), asks);
    for (const flag of ["gaveAwaited", "saysCannot"]) assert.deepEqual([...new Set(examples.map((e) => e.read[flag]))].sort(), [false, true], flag);
    assert.ok(examples.some((e) => e.read.asks !== "nothing" && e.read.answerIds.length === 0) && examples.some((e) => e.read.answerIds.length > 0));
    // The card the examples print is the table's own.
    for (const e of released(card, 1)) assert.ok(prompt.includes(`"id": "${e.id}"`) && prompt.includes(JSON.stringify(e.say)), `the prompt's example card has no ${e.id}`);
  });

  test("never call the world unreal, and say nothing of who the agent is: a reader is told only what the person saw", () => {
    for (const [name, text] of [["prompt.v1.md", prompt], ["rules.v1.json", JSON.stringify(table)], ["read.v1.json", JSON.stringify(readSchema)], ["user-card.v1.json", JSON.stringify(cardSchema)], ["simulated-user.md", doc]]) {
      assert.doesNotMatch(text, /\bfictional\b|\bmade[- ]up\b/i, name);
    }
    // The instructions a reader is given hold no word for a harness, a model, a group or a setup to read differently by.
    const instructions = prompt.split("## Instructions")[1].split("## Examples")[0];
    assert.doesNotMatch(instructions, /\b(harness|model|group|setup|add-?on|treatment|control)\b/i);
  });

  test("say the rules in words as the table has them: the same nine rows, the same three sentences, the same bounds", () => {
    for (const sentence of Object.values(POLICY)) assert.ok(doc.includes(`"${sentence}"`), sentence);
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9]) assert.match(doc, new RegExp(`^\\| ${n} \\|`, "m"), `row ${n}`);
    assert.match(doc, /at most 3 exchanges .* and 1 nudge/);
    assert.ok(doc.includes(`beats, and ${table.cases.length} cases.`), "the write-up says how many cases the table has");
  });
});
