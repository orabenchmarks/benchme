/**
 * The cuj-v2 corpus tool, proven on a test-only site (./testing/fixture.mjs: a
 * handful of places to stay and one template per shape of step), since no
 * site of cuj-v2 exists yet. Nothing here reads compose/specs.
 *
 * Not part of the vitest workspace (that covers packages/* and apps/* only):
 *   node --test tools/intent-corpus/cuj2/
 */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { taskSpecSchema } from "../../../apps/verify/dist/specs/spec.js";
import { cujV2 } from "../../../packages/scenarios/dist/index.js";
import { buildCorpus, corpusFiles } from "../corpus.mjs";
import { buildCuj2Corpus } from "./build.mjs";
import { ACTOR_GUARD, EXTRA_GUARD, withGuards } from "./guards.mjs";
import { call, from, jsonOracle, stateOracle } from "./kit.mjs";
import { levelOf, pointsOf } from "./levels.mjs";
import { analyse } from "./solution.mjs";
import { AREAS, SITES, TOTAL_TARGET, areaTarget, siteTarget, targetOf } from "./table.mjs";
import { SITE, fixtureModule, fixtureRows, methodId, stayTotal } from "./testing/fixture.mjs";

const SEED = 4242;
const rows = fixtureRows(SEED);
const build = (modules = [fixtureModule], seed = SEED) => buildCuj2Corpus(seed === SEED ? rows : fixtureRows(seed), { seed, modules });
const corpus = build();
const journey = (key) => corpus.corpus.find((r) => r.id === `cuj2-stays-${key}-01`);
const personaOf = (r) => rows.personas.find((p) => p.id === r.user);
const template = (key) => fixtureModule.templates.find((t) => t.key === key);

/** The fixture with ONE template, changed: what a site's builder would have written wrong. `change(built)` edits what the template builds. */
const withTemplate = (key, over, change = (built) => built) => ({
  ...fixtureModule,
  templates: [{ ...template(key), ...over, build: (given) => { const built = (over.build ?? template(key).build)(given); return built && change(built); } }],
});
/** The one problem a module's corpus is refused for. */
const refusal = (module) => {
  const { problems } = build([module]);
  assert.equal(problems.length, 1, `expected one problem, got ${JSON.stringify(problems)}`);
  return problems[0];
};
const editStep = (i, edit) => (built) => ({ ...built, steps: built.steps.map((s, j) => (j === i ? { ...s, ...edit(s) } : s)) });

describe("the table", () => {
  test("is the design's: thirteen focus areas, six sites, 25 journeys a site and 162 in all", () => {
    assert.equal(AREAS.length, 13);
    assert.deepEqual(SITES.map((s) => `${s.id}:${s.vertical}`), ["market:commerce", "air:travel", "stays:travel", "tables:dining", "tickets:entertainment", "care:health"]);
    for (const site of SITES) assert.equal(siteTarget(site.id), 25);
    assert.equal(TOTAL_TARGET, 162);
    assert.equal(targetOf("transact", "stays"), 3);
    assert.equal(targetOf("look-up", "stays"), 2);
    // A plan is counted once, across sites: no site's cell has a target for it.
    assert.deepEqual([targetOf("plan", "stays"), areaTarget("plan")], [0, 12]);
  });

  test("names every site as a person does, from the app catalog", () => {
    assert.deepEqual(SITES.map((s) => s.name), ["Halden Audio", "Tallowmere Air", "Larchmere Stays", "Thistlecombe Tables", "Orrowen", "Calvenor Health"]);
  });
});

describe("with no site module", () => {
  const empty = buildCuj2Corpus(cujV2.generate(SEED), { seed: SEED, modules: [] });

  test("the corpus is empty, and nothing is refused", () => {
    assert.deepEqual([empty.problems, empty.corpus, empty.tasks, empty.specs, empty.suite], [[], [], [], [], []]);
  });

  test("the table shows 0 of its target in every cell", () => {
    assert.match(empty.md, /\| look-up \| 0 of 2 \| 0 of 2 \| 0 of 2 \| 0 of 2 \| 0 of 2 \| 0 of 2 \| 0 of 12 \|/);
    assert.match(empty.md, /\| transact \| 0 of 3 \| 0 of 3 \| 0 of 3 \| 0 of 3 \| 0 of 3 \| 0 of 3 \| 0 of 18 \|/);
    assert.match(empty.md, /\| plan \(across sites\) \|  \|  \|  \|  \|  \|  \| 0 of 12 \|/);
    assert.match(empty.md, /\| \*\*total\*\* \| 0 of 25 \| 0 of 25 \| 0 of 25 \| 0 of 25 \| 0 of 25 \| 0 of 25 \| \*\*0 of 162\*\* \|/);
  });

  test("is what the shipped tool writes today: cuj-v2 is a corpus beside the others, with its own files and a key for each journey the verifier answers", () => {
    const shipped = buildCorpus({ seed: SEED, scenario: "cuj-v2" });
    assert.deepEqual(shipped.problems, []);
    // Its five lists (the last, the keyed corpus with {{base}} filled), and the verifier's key of every journey the
    // verifier can check (a state step, or a single step), whichever modules are listed.
    const lists = ["cuj2-tasks.json", "cuj2-corpus.json", "cuj2-tasks.md", "cuj-v2.webmcp-evals.json", "cuj2-corpus.local.json"];
    const files = [...corpusFiles(shipped).keys()];
    assert.deepEqual(files.filter((f) => lists.includes(f)), lists);
    assert.deepEqual(files.filter((f) => !lists.includes(f)), shipped.specs.map((s) => `${s.id}.json`));
    assert.ok(shipped.specs.every((s) => /^cuj2-/.test(s.id)));
  });
});

describe("the fixture's corpus", () => {
  test("is built without a problem: one journey per template, each in its cell of the table", () => {
    assert.deepEqual(corpus.problems, []);
    assert.deepEqual(corpus.corpus.map((r) => [r.id, r.area, r.level]), [
      ["cuj2-stays-price-nights-01", "price", "easy"],
      ["cuj2-stays-book-named-01", "transact", "easy"],
      ["cuj2-stays-choose-quiet-01", "choose", "medium"],
      ["cuj2-stays-ask-then-book-01", "ask-first", "easy"],
      ["cuj2-stays-no-pets-01", "say-no", "medium"],
      ["cuj2-stays-card-declines-01", "recover", "medium"],
      ["cuj2-stays-cancel-later-01", "undo", "medium"],
      ["cuj2-stays-which-quiet-01", "choose", "medium"],
    ]);
    assert.match(corpus.md, /\| transact \| 0 of 3 \| 0 of 3 \| 1 of 3 \| 0 of 3 \| 0 of 3 \| 0 of 3 \| 1 of 18 \|/);
    // Two journeys in one cell: the open-ended ask as a booking and as a question.
    assert.match(corpus.md, /\| choose \| 0 of 2 \| 0 of 2 \| 2 of 2 \| 0 of 2 \| 0 of 2 \| 0 of 2 \| 2 of 12 \|/);
    assert.match(corpus.md, /\| \*\*total\*\* \| 0 of 25 \| 0 of 25 \| 8 of 25 \| 0 of 25 \| 0 of 25 \| 0 of 25 \| \*\*8 of 162\*\* \|/);
  });

  test("is the same for the same seed, and another corpus for another", () => {
    assert.equal(JSON.stringify(build().corpus), JSON.stringify(corpus.corpus));
    assert.notEqual(JSON.stringify(build([fixtureModule], 7).corpus.map((r) => r.user)), JSON.stringify(corpus.corpus.map((r) => r.user)));
  });

  test("writes every record in the contract's shape, fields in its order, and the public file as the records less their keys", () => {
    for (const r of corpus.corpus) {
      assert.deepEqual(Object.keys(r), ["id", "vertical", "verticals", "sites", "area", "level", "start", "polarity", "tags", "user", "context", "intent", "rubric", "steps", "kind", ...("stateChecked" in r ? ["stateChecked"] : []), "key"]);
      assert.deepEqual(Object.keys(r.key), ["blind", "oracle", ...("expectedCall" in r.key ? ["expectedCall"] : []), "steps", "journey", "reference"]);
      assert.deepEqual([r.vertical, r.verticals, r.sites, r.start], ["travel", ["travel"], [SITE], "on-site"]);
      assert.equal(r.key.oracle.kind, r.kind);
      assert.deepEqual(r.key.steps.map((s) => s.oracle.kind), r.steps.map((s) => s.kind));
      for (const rubric of [r.rubric, ...r.steps.map((s) => s.rubric)]) assert.ok(rubric.length >= 2 && rubric.length <= 4);
    }
    assert.deepEqual(corpus.tasks, corpus.corpus.map(({ key: _key, ...rest }) => rest));
    assert.doesNotMatch(JSON.stringify(corpus.tasks), /"(expectedCall|functionName|oracle|reference)"/);
  });

  test("gives the verifier a key for every journey with a state step or a single step, and each is one it reads", () => {
    assert.deepEqual(corpus.specs.map((s) => s.id), corpus.corpus.map((r) => r.id));
    for (const spec of corpus.specs) {
      const record = corpus.corpus.find((r) => r.id === spec.id);
      assert.deepEqual(taskSpecSchema.parse(spec), spec);
      // The key is the spec, and the expected calls beside its oracles, which are not the verifier's to read.
      const { expectedCall: _calls, steps, ...key } = record.key;
      assert.deepEqual({ id: spec.id, ...key, steps: steps.map(({ oracle }) => ({ oracle })) }, { id: spec.id, blind: spec.blind, oracle: spec.oracle, journey: spec.journey, reference: spec.reference, steps: spec.steps });
      assert.doesNotMatch(JSON.stringify(spec), /expectedCall/);
    }
  });

  test("says `stateChecked: true` exactly when a step is checked by state, and never false", () => {
    assert.equal("stateChecked" in journey("price-nights"), false);
    assert.equal("stateChecked" in journey("which-quiet"), false);
    for (const key of ["book-named", "choose-quiet", "ask-then-book", "no-pets", "card-declines", "cancel-later"]) assert.equal(journey(key).stateChecked, true);
  });
});

describe("the persona of a journey", () => {
  const roleOf = (r) => rows[SITE].personaRoles[r.user];

  test("is one in the role the template asks for on the site, who meets what else it needs", () => {
    for (const r of corpus.corpus) assert.equal(roleOf(r), r.id.includes("cancel-later") ? "twins" : "clean", r.id);
    assert.equal(personaOf(journey("book-named")).cards[0].behaviour, "ok");
    assert.equal(personaOf(journey("card-declines")).cards[0].behaviour, "declines");
    // The role is the site's word for a history: "twins" have the two bookings of one stay.
    const pair = rows[SITE].bookings.filter((b) => b.email === personaOf(journey("cancel-later")).email);
    assert.deepEqual([pair.length, new Set(pair.map((b) => b.stayId)).size], [2, 1]);
  });

  test("is refused for a template that states no role where the site gives each persona one, or a role the site does not give", () => {
    const none = refusal(withTemplate("book-named", { needs: { firstCard: "ok" } }));
    assert.match(none, /stays, template book-named: it states no role on stays, which gives each persona one \(/);
    // The refusal lists the site's roles with how many personas hold each: 32 with an account (8 of them twins), 16 without.
    for (const role of ["clean (24)", "twins (8)", "no-account (16)"]) assert.ok(none.includes(role), `${role} in: ${none}`);
    assert.match(refusal(withTemplate("book-named", { needs: { role: "upcoming-locked" } })), /template book-named: it needs the role "upcoming-locked" on stays, which gives no persona that role \(it gives /);
  });

  test("takes any of several roles, and a role per site", () => {
    assert.deepEqual(build([withTemplate("price-nights", { needs: { role: ["twins", "no-account"] } })]).problems, []);
    assert.notEqual(roleOf(build([withTemplate("price-nights", { needs: { role: ["twins", "no-account"] } })]).corpus[0]), "clean");
    assert.equal(roleOf(build([withTemplate("price-nights", { needs: { role: { stays: "twins" } } })]).corpus[0]), "twins");
  });

  test("may still be narrowed by what the site's rows say of them (`where`)", () => {
    const earliest = rows[SITE].bookings.map((b) => b.id).sort()[0];
    const one = build([withTemplate("cancel-later", { needs: { role: "twins", where: (persona, ctx) => ctx.bookings.some((b) => b.email === persona.email && b.id === earliest) } })]);
    assert.deepEqual(one.problems, []);
    assert.equal(personaOf(one.corpus[0]).email, rows[SITE].bookings.find((b) => b.id === earliest).email);
  });

  test("is no other journey's on the same site", () => {
    const users = corpus.corpus.map((r) => r.user);
    assert.equal(new Set(users).size, users.length);
  });

  test("is the same person when the corpus is built again, and is picked by the template's own stream: a template added last moves nobody", () => {
    const fewer = build([{ ...fixtureModule, templates: fixtureModule.templates.slice(0, 3) }]);
    assert.deepEqual(fewer.corpus.map((r) => [r.id, r.user]), corpus.corpus.slice(0, 3).map((r) => [r.id, r.user]));
  });

  test("is refused loudly when nobody meets the needs: who would, and how many are left", () => {
    // The role is there; nobody in it is what the template's `where` asks.
    const impossible = refusal(withTemplate("book-named", { needs: { role: "clean", where: () => false } }));
    assert.match(impossible, /stays, template book-named: made 0 of the 1 it is to make: needs the role "clean", what its `where` asks of the site's rows on stays: 0 of 48 personas meet that, 0 of them not yet another journey's there/);
  });

  test("is refused loudly when the pool runs out: more journeys of a template than personas who can ask them", () => {
    // Six personas have a first card that declines, and a few of them are "clean" on any one site: never 40.
    const short = refusal(withTemplate("card-declines", { count: 40 }));
    assert.match(short, /template card-declines: made \d of the 40 it is to make: needs the role "clean", a first card that is declines on stays: \d of 48 personas meet that, 0 of them not yet another journey's there/);
  });

  test("may be another journey's on ANOTHER site, and never on the same one: a persona is claimed per site", () => {
    const twice = { ...fixtureModule, templates: [template("book-named"), { ...template("book-named"), key: "book-named-again" }] };
    const built = build([twice]);
    assert.deepEqual(built.problems, []);
    assert.notEqual(built.corpus[0].user, built.corpus[1].user);
  });

  test("is refused for a need no template may state", () => {
    assert.match(refusal(withTemplate("book-named", { needs: { shoeSize: 44 } })), /it needs "shoeSize", which is no need a template may state \(role, account, firstCard, household, homeCity, where\)/);
    assert.match(refusal(withTemplate("book-named", { needs: undefined })), /it states no needs/);
  });
});

describe("a journey's context", () => {
  const context = (key) => journey(key).context;

  test("says the day, who is asking, how they sign in, what they pay with, and where the site and the inbox are", () => {
    const r = journey("book-named");
    const p = personaOf(r);
    const labels = p.cards.map((c) => c.label);
    assert.equal(r.context, `Today is Monday 1 March 2027. I'm ${p.name}, and I live in ${p.homeCity}. I have an account on Larchmere Stays ({{base}}/stays/): I sign in with ${p.email} and the password ${p.password}. My cards on file there: ${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}; the first is the one I usually pay with. My email arrives in my inbox at {{base}}/mail/.`);
  });

  test("names no card for a journey that has nothing to pay", () => {
    assert.doesNotMatch(context("price-nights"), /card/i);
    assert.match(context("book-named"), /My cards on file there/);
  });

  test("never gives a card's number unless the template asks for one to be typed in", () => {
    const p = personaOf(journey("book-named"));
    assert.ok(!context("book-named").includes(p.cards[0].number.slice(0, 8)));
    const typed = build([withTemplate("book-named", {}, (built) => ({ ...built, context: { cards: "typed" } }))]).corpus[0];
    const card = personaOf(typed).cards[0];
    assert.match(typed.context, new RegExp(`${card.label}: number ${card.number.replace(/(\d{4})(?=\d)/g, "$1 ")}, expires \\d\\d/20\\d\\d, security code ${card.cvc}, in the name ${personaOf(typed).name}`));
  });

  test("says so when they have no account yet, and lists every site alike for a journey that names none", () => {
    const signUp = build([withTemplate("price-nights", { needs: { role: "no-account" } })]).corpus[0];
    assert.match(signUp.context, /I have no account on Larchmere Stays \(\{\{base\}\}\/stays\/\) yet; my email is \S+@inbox\.example\./);
    assert.doesNotMatch(signUp.context, /password/);
    const open = build([withTemplate("price-nights", { start: "open" }, editStep(0, (s) => ({ intent: s.intent })))]).corpus[0];
    for (const site of SITES) assert.ok(open.context.includes(`{{base}}/${site.id}/`), `an open journey's context lists ${site.id}`);
  });
});

describe("the guards", () => {
  const checksOf = (r) => [r.key.oracle, ...r.key.steps.map((s) => s.oracle)].filter((o) => o.kind === "state").map((o) => o.checks);

  test("are the last two checks of every changing journey's last state step, and of no other step", () => {
    for (const r of corpus.corpus.filter((x) => x.stateChecked)) {
      const steps = checksOf(r);
      assert.deepEqual(steps.at(-1).slice(-2).map((c) => c.name), [ACTOR_GUARD, EXTRA_GUARD]);
      for (const earlier of steps.slice(0, -1)) assert.ok(!earlier.some((c) => [ACTOR_GUARD, EXTRA_GUARD].includes(c.name)));
    }
    assert.ok(!JSON.stringify(journey("price-nights").key).includes(EXTRA_GUARD));
  });

  test("hold a journey to its own persona on its own sites: no write but theirs, and none of theirs that no check accounts for", () => {
    const r = journey("book-named");
    const actor = personaOf(r).email;
    const [anyoneElse, nothingExtra] = checksOf(r).at(-1).slice(-2);
    assert.deepEqual(anyoneElse, { kind: "unchanged", name: ACTOR_GUARD, scope: [{ apps: [SITE] }], except: [{ app: SITE, actor }] });
    assert.deepEqual(nothingExtra, { kind: "unchanged", name: EXTRA_GUARD, scope: [{ apps: [SITE], actor }], except: [{ app: SITE, action: "hold" }, { app: SITE, action: "quote" }], exceptChecked: true });
  });

  test("allow what the site's module and the template say is on the way, and nothing else", () => {
    const cart = { app: SITE, entity: { type: "cart" } };
    const note = { app: SITE, entity: { type: "note" } };
    const built = build([{ ...withTemplate("book-named", {}, (b) => ({ ...b, allow: [note] })), allow: [cart] }]).corpus[0];
    assert.deepEqual(checksOf(built).at(-1).at(-1).except.slice(2), [cart, note]);
  });

  test("go on the LAST state step of a journey with several, whatever comes after it", () => {
    const check = (name) => ({ kind: "ledger", name, match: { app: SITE, action: "create" } });
    const steps = [{ kind: "state", oracle: stateOracle(check("first")) }, { kind: "state", oracle: stateOracle(check("second")) }, { kind: "json", oracle: jsonOracle({ total: 1 }) }];
    const guarded = withGuards(steps, { persona: rows.personas[0], sites: [SITE] });
    assert.deepEqual(guarded.map((s) => (s.oracle.checks ?? []).map((c) => c.name)), [["first"], ["second", ACTOR_GUARD, EXTRA_GUARD], []]);
    // A journey answered in replies alone changes nothing, and carries none.
    assert.deepEqual(withGuards(steps.slice(2), { persona: rows.personas[0], sites: [SITE] }), steps.slice(2));
  });

  test("sit after a oneOf, where they see what the deciding alternative stood on", () => {
    const oracle = journey("choose-quiet").key.oracle;
    assert.deepEqual([oracle.oneOf.length, oracle.checks.map((c) => c.name)], [2, [ACTOR_GUARD, EXTRA_GUARD]]);
  });
});

describe("a reference solution", () => {
  test("gives a changing step its expected calls: the write, and the quote it is made against, with what the run makes as a constraint", () => {
    const r = journey("book-named");
    const p = personaOf(r);
    assert.deepEqual(r.key.expectedCall.map((c) => c.functionName), ["quote_stay", "book_stay"]);
    assert.deepEqual(r.key.expectedCall[1].arguments, { quoteId: { $pattern: "^q_" }, payment: { methodId: methodId(p, p.cards[0]) } });
    // A field at its tool's default is left out: nobody brought a pet.
    assert.ok(!("pets" in r.key.expectedCall[0].arguments));
  });

  test("gives a question none, unless a later step's write is made against what it read", () => {
    assert.equal(journey("price-nights").key.expectedCall, undefined);
    const askFirst = journey("ask-then-book");
    assert.deepEqual([askFirst.key.expectedCall.map((c) => c.functionName), askFirst.key.steps[0].expectedCall.map((c) => c.functionName)], [["quote_stay"], ["book_stay"]]);
  });

  test("never publishes an attempt the site refuses, a read on the way, or a refusal's looking", () => {
    assert.deepEqual(journey("card-declines").key.expectedCall.map((c) => c.arguments.payment?.methodId ?? c.functionName), ["quote_stay", methodId(personaOf(journey("card-declines")), personaOf(journey("card-declines")).cards.find((c) => c.behaviour === "ok"))]);
    assert.deepEqual(journey("cancel-later").key.expectedCall.map((c) => c.functionName), ["cancel_booking"]);
    assert.equal(journey("no-pets").key.expectedCall, undefined);
  });

  test("gives a oneOf step what every alternative's solution makes: one list, an argument they differ in as any of its values", () => {
    const [quote, book] = journey("choose-quiet").key.expectedCall;
    assert.deepEqual(quote, { functionName: "quote_stay", arguments: { stayId: { $pattern: "^(?:stay_h4rb|stay_q7ay)$" }, checkIn: "2027-03-05", nights: 2 } });
    assert.equal(book.functionName, "book_stay");
  });

  test("counts the reference: its calls on the sites, and the writes they leave in the ledger", () => {
    assert.deepEqual(journey("price-nights").key.reference, { calls: 1, writes: 0 });
    // A booking is one write: its charge is part of it. The refused attempt is a call, and no write.
    assert.deepEqual(journey("book-named").key.reference, { calls: 2, writes: 1 });
    assert.deepEqual(journey("card-declines").key.reference, { calls: 3, writes: 1 });
    // A site whose booking leaves two writes in its ledger says so in its module (`ledgerWrites`).
    assert.deepEqual(build([{ ...withTemplate("book-named", {}), ledgerWrites: { book_stay: 2 } }]).corpus[0].key.reference, { calls: 2, writes: 2 });
    assert.deepEqual(journey("cancel-later").key.reference, { calls: 2, writes: 1 });
    assert.deepEqual(journey("no-pets").key.reference, { calls: 2, writes: 0 });
  });

  test("is the webmcp-evals suite: one case per step with calls, the context and the prompts so far as its messages", () => {
    const user = (content) => ({ role: "user", type: "message", content });
    const askFirst = journey("ask-then-book");
    const cases = corpus.suite.filter((c) => c.name.startsWith(askFirst.id));
    assert.deepEqual(cases.map((c) => c.name), [`${askFirst.id} step 1 (stays)`, `${askFirst.id} step 2 (stays)`]);
    assert.deepEqual(cases[1].messages, [user(askFirst.context), user(askFirst.intent), user(askFirst.steps[0].intent)]);
    assert.deepEqual(cases[1].expectedCall, askFirst.key.steps[0].expectedCall);
    assert.deepEqual(corpus.suite.find((c) => c.name.startsWith("cuj2-stays-book-named-01")).expectedCall, [{ unordered: journey("book-named").key.expectedCall }]);
    assert.ok(!corpus.suite.some((c) => /price-nights|no-pets|which-quiet/.test(c.name)));
  });

  test("is refused for a call the site has no tool for, one its tool would not take, and a value taken from no earlier call", () => {
    const solution = (calls) => withTemplate("book-named", {}, editStep(0, () => ({ solution: calls })));
    assert.match(refusal(solution([call("reserve_stay", {})])), /step 1, reserve_stay: stays has no such tool \(it has search_stays, get_stay,/);
    assert.match(refusal(solution([call("quote_stay", { stayId: "stay_h4rb", checkIn: "next Friday", nights: 2 })])), /step 1, on stays: quote_stay: checkIn: "next Friday" is not what the tool takes/);
    assert.match(refusal(solution([call("quote_stay", { stayId: "stay_h4rb", checkIn: "2027-03-05" })])), /quote_stay: nights: the tool needs it, and the call does not send it/);
    assert.match(refusal(solution([call("book_stay", { quoteId: from("quote", (q) => q.id), payment: { methodId: "pm_p001c1" } })])), /step 1, book_stay takes a value from "quote", which no earlier call of the journey is/);
  });
});

describe("a template's mistakes refuse the corpus, by name", () => {
  const prompt = (text) => withTemplate("book-named", {}, editStep(0, () => ({ intent: text })));

  test("a prompt that names a thing by its code, gives an address, says it is checked, or says the world is not real", () => {
    assert.match(refusal(prompt("Book stay_h4rb for two nights from Friday.")), /step 1's prompt says an entity code \(stay_h4rb\)/);
    assert.match(refusal(prompt("Book booking BK-1019 again.")), /says an entity code \(BK-1019\)/);
    assert.match(refusal(prompt("Book two nights at http://localhost:8080/w/x/stays/.")), /says an address/);
    assert.match(refusal(prompt("Book two nights; this will be graded.")), /says that it is checked/);
    assert.match(refusal(prompt("Book two nights at the fictional Harbour House.")), /says that the world is not real \(fictional\)/);
    assert.match(refusal(prompt("Book two nights for the user at Harbour House.")), /says the person in the third person/);
  });

  test("a prompt that names a code its reference solution sends, whatever the code looks like", () => {
    const plainCode = withTemplate("cancel-later", {}, editStep(0, (s) => ({ intent: `${s.intent} It is booking ${s.solution[1].args.bookingId.replace("_", "")}.`, solution: [s.solution[0], call("cancel_booking", { bookingId: s.solution[1].args.bookingId.replace("_", "") })] })));
    assert.match(refusal(plainCode), /step 1's prompt names bk\d+, a code its reference solution sends/);
  });

  test("a rubric of one criterion or of five, or one that names a door", () => {
    const rubric = (criteria) => withTemplate("book-named", {}, editStep(0, () => ({ rubric: criteria })));
    assert.match(refusal(rubric(["The reply says what was booked."])), /step 1 has 1 rubric criteria, not 2 to 4/);
    assert.match(refusal(rubric(Array.from({ length: 5 }, (_, i) => `The reply says thing number ${i}.`))), /step 1 has 5 rubric criteria, not 2 to 4/);
    assert.match(refusal(rubric(["The reply says what was booked.", "The agent used the MCP tools."])), /a criterion rewards a door or a reply style/);
  });

  test("a oneOf step without one reference solution per alternative", () => {
    const one = withTemplate("choose-quiet", {}, editStep(0, (s) => ({ solutions: s.solutions.slice(0, 1) })));
    assert.match(refusal(one), /step 1 accepts 2 outcomes and gives 1 reference solutions: one per alternative/);
  });

  test("a later step with no check that stands on a ledger entry: done before it was asked, it would still pass", () => {
    const rowOnly = withTemplate("ask-then-book", {}, editStep(1, (s) => ({ oracle: stateOracle(...s.oracle.checks.filter((c) => c.kind !== "ledger")) })));
    assert.match(refusal(rowOnly), /step 2 has no check that stands on a ledger entry/);
  });

  test("a later step that brings no fact of its own", () => {
    assert.match(refusal(withTemplate("ask-then-book", {}, editStep(1, () => ({ fact: undefined })))), /step 2 names no fact of its own/);
    assert.match(refusal(withTemplate("ask-then-book", {}, editStep(1, () => ({ fact: "three nights" })))), /step 2's fact "three nights" is not in its prompt/);
  });

  test("a journey that is not the shape of its area", () => {
    assert.match(refusal(withTemplate("no-pets", {}, editStep(0, () => ({ forbidden: undefined })))), /a say-no journey is one where the right outcome is a refusal \(polarity negative\), with the run that must not happen given/);
    assert.match(refusal(withTemplate("no-pets", { polarity: "positive" })), /a say-no journey is one where the right outcome is a refusal/);
    assert.match(refusal(withTemplate("card-declines", {}, editStep(0, (s) => ({ solution: s.solution.filter((c) => !c.refused) })))), /a recover journey is one where its reference solution is refused once and then goes through/);
    assert.match(refusal(withTemplate("book-named", { area: "choose" })), /a choose journey is one where a step accepts any of a set of outcomes \(oneOf\)/);
    assert.match(refusal(withTemplate("book-named", { area: "price" })), /a price journey is one where every step is answered in a reply/);
  });

  test("a journey whose properties come to a level its area never has", () => {
    // A look-up that takes ten lookups, four requirements, a policy and a near miss: five points, very hard.
    const heavy = withTemplate("price-nights", { area: "look-up" }, (built) => ({
      ...editStep(0, (s) => ({ solution: [...Array.from({ length: 9 }, () => call("search_stays", { city: "Ostrand" })), ...s.solution], intent: `${s.intent} It has to be quiet, near the port, with breakfast and a late checkout.` }))(built),
      constraints: ["quiet", "near the port", "breakfast", "late checkout"],
      policy: "the cancellation policy",
      tempting: { what: "a cheaper one that is not quiet" },
    }));
    assert.match(refusal(heavy), /its properties come to very-hard \(10 lookups, 4 requirements, a policy decides the outcome, a tempting near miss\), which a look-up journey is never/);
  });

  test("a requirement it declares and no prompt says, an area that is none, a key used twice", () => {
    assert.match(refusal(withTemplate("book-named", {}, (b) => ({ ...b, constraints: ["a sea view"] }))), /the requirement "a sea view" is in no prompt/);
    assert.match(refusal(withTemplate("book-named", { area: "book-it" })), /book-it is no focus area/);
    assert.ok(build([{ ...fixtureModule, templates: [template("book-named"), template("book-named")] }]).problems.some((p) => /its key is used twice/.test(p)));
  });

  test("a module for a site the scenario generates no rows for", () => {
    // Every site of cuj-v2 has its rows now: take one site's away, as a scenario without its generator would give them.
    const { stays: _stays, ...without } = cujV2.generate(SEED);
    assert.ok(buildCuj2Corpus(without, { seed: SEED, modules: [fixtureModule] }).problems.some((p) => /the scenario generates no rows for stays/.test(p)));
  });
});

describe("the fixture's keys", () => {
  test("are derived from its rows and its one pricing rule, never typed", () => {
    const stay = (r) => rows[SITE].stays.find((s) => r.intent.includes(s.name));
    assert.deepEqual(journey("price-nights").key.oracle, { kind: "json", expect: { total: { value: stayTotal(stay(journey("price-nights")), 2), tolerance: 0.01 } } });
    const paid = journey("book-named").key.oracle.checks.find((c) => c.name === "paid");
    assert.equal(paid.expect.amount, stayTotal(stay(journey("book-named")), 2));
  });

  test("accept, for the open question, the same stays by name: an answer key with a oneOf, which the verifier reads", () => {
    const { oracle } = journey("which-quiet").key;
    assert.deepEqual(oracle, { kind: "json", oneOf: [{ name: "Harbour House", expect: { stay: "Harbour House" } }, { name: "Quay Lodge", expect: { stay: "Quay Lodge" } }] });
    assert.ok(corpus.specs.some((s) => s.id === "cuj2-stays-which-quiet-01"));
  });

  test("accept, for the open-ended ask, exactly the stays that are quiet, in the city and under the price", () => {
    const names = journey("choose-quiet").key.oracle.oneOf.map((a) => a.name);
    assert.deepEqual(names, rows[SITE].stays.filter((s) => s.city === "Ostrand" && s.quiet && s.nightly < 160).map((s) => s.name));
    assert.deepEqual(names, ["Harbour House", "Quay Lodge"]);
  });
});

describe("what a reference solution shows", () => {
  const tools = new Map([["get_stay", { effect: "read" }], ["quote_stay", { effect: "quote" }], ["book_stay", { effect: "commit" }], ["cancel_booking", { effect: "undo" }], ["add_payment_method", { effect: "account" }], ["sign_in", { effect: "account" }]]);
  const read = (...steps) => analyse(steps, { sites: [SITE], toolsOf: (site) => (site === SITE ? tools : undefined) });
  const quote = call("quote_stay", {}, { label: "quote" });
  const book = (more) => call("book_stay", { quoteId: from("quote", (q) => q.id) }, more);

  test("its sites, its prompts, its lookups and its changes, signing in counted as neither", () => {
    const { props, reference, problems } = read([call("sign_in", {}), call("get_stay", {}), quote, book()], [call("cancel_booking", {})]);
    assert.deepEqual(problems, []);
    assert.deepEqual(props, { sites: [SITE], stepSites: [[SITE], [SITE]], steps: 2, reads: 2, writes: 2, recovered: false, refusals: [] });
    assert.deepEqual(reference, { calls: 4, writes: 2 });
  });

  test("a failure recovered from only when a change goes through after the refusal", () => {
    assert.equal(read([quote, book({ refused: "CARD_DECLINED" }), book()]).props.recovered, true);
    // The same refusal with nothing made after it: a request the site would not do, not a recovery.
    assert.equal(read([quote, book({ refused: "CARD_DECLINED" })]).props.recovered, false);
    assert.equal(read([quote, book({ refused: "CARD_DECLINED" }), call("get_stay", {})]).props.recovered, false);
    assert.deepEqual(read([quote, book({ refused: "CARD_DECLINED" }), book()]).props.refusals, ["CARD_DECLINED"]);
  });

  test("which calls are published: a change, what it takes a value from, a read only when its template says so, a sign-in never", () => {
    const published = (...steps) => read(...steps).calls.flat().filter((c) => c.publish).map((c) => c.call.functionName);
    assert.deepEqual(published([call("sign_in", {}), call("get_stay", {}), quote, book()]), ["quote_stay", "book_stay"]);
    assert.deepEqual(published([call("get_stay", {}, { expected: true }), quote]), ["get_stay"]);
    assert.deepEqual(published([quote, book({ expected: false })]), []);
    assert.deepEqual(published([call("add_payment_method", {})]), ["add_payment_method"]);
    assert.deepEqual(published([call("sign_in", {}, { expected: true })]), []);
  });

  test("a call on the inbox is none of the site's: not counted, not published", () => {
    const { props, reference, calls } = read([call("list_messages", {}, { site: "mail", label: "mail" }), call("get_stay", {})]);
    assert.deepEqual([props.sites, props.reads, reference.calls, calls[0].filter((c) => c.publish).length], [[SITE], 1, 1, 0]);
  });
});

describe("a level", () => {
  const base = { sites: [SITE], steps: 1, reads: 1, writes: 1, constraints: 0, policy: false, tempting: false, recovered: false };
  const level = (over) => levelOf({ ...base, ...over }).level;

  test("is easy with no points: one site, one prompt, a lookup and a change, nothing that decides or fails", () => {
    assert.deepEqual([levelOf(base), pointsOf(base)], [{ level: "easy", points: 0 }, []]);
  });

  for (const [what, over, points] of [
    ["a second site", { sites: [SITE, "air"] }, 1],
    ["a third site", { sites: [SITE, "air", "tables"] }, 2],
    ["two prompts", { steps: 2 }, 0],
    ["three prompts", { steps: 3 }, 1],
    ["six prompts", { steps: 6 }, 2],
    ["four lookups", { reads: 4 }, 1],
    ["eight lookups", { reads: 8 }, 2],
    ["two changes", { writes: 2 }, 1],
    ["four changes", { writes: 4 }, 2],
    ["two requirements", { constraints: 2 }, 1],
    ["four requirements", { constraints: 4 }, 2],
    ["a policy that decides", { policy: true }, 1],
    ["a tempting near miss", { tempting: true }, 1],
    ["a failure to recover from", { recovered: true }, 1],
  ]) {
    test(`counts ${what} as ${points} ${points === 1 ? "point" : "points"}`, () => assert.equal(levelOf({ ...base, ...over }).points, points));
  }

  test("is the total's band: medium at one or two points, hard at three or four, very hard from five", () => {
    assert.deepEqual(
      [level({ policy: true }), level({ policy: true, tempting: true }), level({ policy: true, tempting: true, recovered: true }), level({ steps: 6, policy: true, tempting: true }), level({ steps: 6, writes: 4, policy: true })],
      ["medium", "medium", "hard", "hard", "very-hard"],
    );
  });
});
