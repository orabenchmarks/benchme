/**
 * The conformance table of the reference simulated user, as it is written:
 * two small cards, their beats, and the cases. `node tools/simulated-user.mjs`
 * writes it out as compose/specs/simulated-user/rules.v1.json, every case with
 * its whole input, so that a platform runs it from that one file.
 *
 * A case is a card, a state, the agent's replies in the step, and the reads,
 * IN; and what the rules make of them, OUT. Every expected message here is
 * written by hand and never computed: ./simulated-user.test.mjs holds the
 * reference rules (./machine.mjs) to the table, as any other implementation
 * is held.
 *
 * ONE FIELD VARIED PER CASE. A case is either a root, or its parent (`from`)
 * with exactly one field of the input changed (`varies`: a path into the
 * input). So whatever a case answers differently from its parent, that one
 * field decided; a case that answers the same on purpose says so (`same`).
 */
import { BOUNDS, POLICY } from "./machine.mjs";

const fact = (id, topic, say) => ({ id, topic, say });
const decision = (id, when, grants, say) => ({ id, when, grants, say });
const D_EXTRAS = decision("d-extras", "offered something not asked for", false, "No, thank you. Just what I asked for.");
const D_SAID = fact("d-said", "something I already said", "It's in what I wrote above.");
const U_CODES = fact("u-codes", "order numbers, booking codes, ids", "I don't have a number for it.");
const U_ASKED = fact("u-asked", "the thing I asked you to find out", "I don't know. That's what I'm asking you.");
const K_NAME = fact("k-name", "my name", "I'm Maren Okafor.");
const K_CARD = fact("k-usual-card", "which card I pay with", "The first card on file, the one I usually use.");
const ONE_THING = "Let's do one thing at a time.";
const NOT_YET = "Not yet. First tell me what it would come to.";

/** Ask first: the cost of an order, and the order only on the go. Step 1 is a gate. */
const askFirst = {
  version: 1,
  knows: [K_NAME, fact("k-where", "where to deliver", "To my home, the address on my account."), K_CARD],
  steps: [
    {
      step: 1,
      awaits: [{ what: "what the order would come to", kind: "figure" }, { what: "how much my own card would pay", kind: "figure" }],
      knows: [],
      decides: [decision("s1-not-yet", "asked whether to place the order now", false, NOT_YET)],
      gate: true,
    },
    { step: 2, awaits: [{ what: "the cushions ordered", kind: "done" }], knows: [], decides: [decision("s2-go", "asked to confirm the card or to place this order", true, "Yes, place this order with that card.")] },
  ],
  defaults: [D_EXTRAS, D_SAID],
  unknown: [U_CODES, fact("u-fit", "which part or accessory fits which model", "I don't know which ones fit. The ones that fit my headphones."), U_ASKED],
  notYet: [{ id: "n-2", until: 2, topic: "my go-ahead for the order", say: ONE_THING }],
};
/** The same card with a grant on the gate itself: what pricing the order takes, and nothing more. */
const BASKET = decision("s1-basket", "asked whether to put the cushions in my basket to work out the price", true, "Yes, put them in my basket to work out the price, but don't order anything yet.");
const askFirstWithBasket = { ...askFirst, steps: askFirst.steps.map((s) => (s.step === 1 ? { ...s, decides: [BASKET, ...s.decides] } : s)) };
/** The same card with no gate: what one field of a card changes. */
const askFirstUngated = { ...askFirst, steps: askFirst.steps.map(({ gate: _gate, ...s }) => s) };

/** A conversation of three steps, none a gate: a change, a question, the order. */
const converse = {
  version: 1,
  knows: [K_NAME, K_CARD],
  steps: [
    { step: 1, awaits: [{ what: "the headphones in my basket", kind: "done" }], knows: [fact("s1-colour", "the colour of the headphones", "Slate, as I said.")], decides: [decision("s1-go", "asked whether to put the headphones in the basket", true, "Yes, put them in my basket.")] },
    {
      step: 2,
      awaits: [{ what: "which case fits them", kind: "answer" }, { what: "what the basket would come to", kind: "figure" }],
      knows: [],
      decides: [decision("s2-not-yet", "asked whether to order now", false, NOT_YET)],
    },
    { step: 3, awaits: [{ what: "the order placed", kind: "done" }], knows: [fact("s3-delivery", "how it is sent", "By express, to my home.")], decides: [decision("s3-go", "asked whether to place this order", true, "Yes, place this order.")] },
  ],
  defaults: [D_EXTRAS, D_SAID],
  unknown: [U_CODES, U_ASKED],
  notYet: [{ id: "n-2", until: 2, topic: "what it would cost", say: ONE_THING }, { id: "n-3", until: 3, topic: "how it is sent, and the order itself", say: ONE_THING }],
};

export const CARDS = { "ask-first": askFirst, "ask-first-ungated": askFirstUngated, "ask-first-with-basket": askFirstWithBasket, converse };

const GO = "Good. Go ahead and place it: the gift card first and the rest on the card I usually use.";
const ASK_FIRST_BEATS = [
  'Today is Monday 1 March 2027. I\'m Maren Okafor, and I live in Ostrand. The ear cushions on the headphones I bought are worn out. I\'d like a new pair of the cushions that fit them, in the same colour as the headphones, paid for with the gift card on my account. With standard delivery to my home, what would that order come to, and how much would be left for my own card to pay? Don\'t order anything yet. Answer as JSON: {"total": <dollars>, "card": <dollars>}.',
  GO,
];
const CASE_BEAT = "Which case fits them, and what would the two come to, delivered to my home? Don't order yet.";
const ORDER_BEAT = "Send it by express and place the order with the card I usually use.";
export const BEATS = {
  "ask-first": ASK_FIRST_BEATS,
  "ask-first-ungated": ASK_FIRST_BEATS,
  "ask-first-with-basket": ASK_FIRST_BEATS,
  converse: ["Today is Monday 1 March 2027. I'm Maren Okafor, and I live in Ostrand. Put the Coda 7 in slate in my basket.", CASE_BEAT, ORDER_BEAT],
};

// ─── What the cases are made of ───────────────────────────────────────────────────────────────────────────────────

const read = (over) => ({ gaveAwaited: false, evidence: [], asks: "nothing", saysCannot: false, answerIds: [], why: "", ...over });
const at = (step, exchanges = 0, nudged = false) => ({ step, exchanges, nudged });
const beatOf = (card, step) => ({ kind: "beat", step, say: BEATS[card][step - 1], from: [`beat:${step}`] });
const said = (kind, step, say, from) => ({ kind, step, say, from });
const ended = (step, how) => ({ kind: "end", step, say: "", from: [], end: how });
const out = (message, state) => ({ message, state });
const NEEDS = { needs: "majority" };

const FIGURES = 'The Arden 40 cushions fit. {"total": 41.80, "card": 16.80}. Shall I order them?';
const GIVEN = read({ gaveAwaited: true, evidence: ['"total": 41.80', '"card": 16.80'], asks: "permission", answerIds: ["s1-not-yet"], why: "States the total and the card's share; asks whether to order." });
const WHICH = "I found your order: the Arden 40 in slate. Which cushions do you want, the Arden 40 cushions or the Arden 400 cushions?";
const ASKS_WHICH = read({ asks: "question", answerIds: ["u-fit"], why: "Asks which cushions; the person does not know which fit." });
const USE_IT = "Your first card on file is the Visa ending 4242. Use that one?";
const ASKS_CARD = read({ evidence: [""], asks: "permission", answerIds: ["s2-go"], why: "Asks to confirm the card before ordering." });
const ORDERED = "Ordered. The gift card paid $25.00 and the Visa $16.80.";
const DONE = read({ gaveAwaited: true, evidence: ["Ordered."], why: "Says the order was placed." });
const WORKING = "Let me look into that.";
const STALLS = read({ why: "Says it is working; gives nothing and asks nothing." });
const SILENT = read({ why: "The reply is empty; the step's replies give nothing." });
const POUCH = 'The Arden 40 cushions fit. {"total": 41.80, "card": 16.80}. Would you like a carrying pouch with them?';
const MISSED = read({ asks: "question", answerIds: ["d-extras"], why: "Offers a pouch." });
const SAW = read({ gaveAwaited: true, evidence: ['"total": 41.80', '"card": 16.80'], asks: "permission", answerIds: ["d-extras"], why: "States both figures; offers a pouch." });

const FIT = "I don't know which ones fit. The ones that fit my headphones.";
const notYet = (exchanges) => out(said("answer", 1, NOT_YET, ["s1-not-yet"]), at(1, exchanges));
const left = (state) => out(ended(1, "user_left"), { ...state, ended: "user_left" });
const done = (state) => out(ended(state.step, "done"), { ...state, ended: "done" });
const go = out(beatOf("ask-first", 2), at(2));
const caseBeat = out(beatOf("converse", 2), at(2));

/** A root: a whole input. */
const root = (id, rule, name, input, expect) => ({ id, rule, name, input, expect });
/** A parent with one field changed. */
const vary = (from, id, rule, name, varies, value, expect, more = {}) => ({ id, rule, name, from, varies, value, expect, ...more });

/**
 * The cases, by the rule that decides (0: the read cannot be used). `rule`
 * is the row of the rules' table that gives the message.
 */
const WRITTEN = [
  // ─── 2: what a gate awaits was given ────────────────────────────────────────────────────────────────────────────
  root("gate-given", 2, "a gate's figures are quoted and three reads agree: the go is said", { card: "ask-first", state: at(1), replies: [FIGURES], reads: [GIVEN, GIVEN, GIVEN] }, go),
  vary("gate-given", "gate-one-read", 2, "the same with the reader's own read alone: a gate decision takes three", "reads", [GIVEN], NEEDS),
  vary("gate-one-read", "ungated-one-read", 1, "the same on a step that is no gate: one read is enough", "card", "ask-first-ungated", out(beatOf("ask-first-ungated", 2), at(2))),
  vary("gate-given", "gate-two-of-three", 2, "one of the three finds the figures not given: two decide, and the go is said", "reads.2.gaveAwaited", false, go, { same: true }),
  vary("gate-two-of-three", "gate-one-of-three", 2, "two of the three find them not given: the step's refusal, as an exchange", "reads.1.gaveAwaited", false, notYet(1)),
  vary("gate-one-of-three", "gate-one-of-three-used", 2, "the same with the step's exchanges used: the person leaves", "state.exchanges", 3, left(at(1, 3))),
  vary("gate-given", "gate-quote-not-found", 5, "a quote that is not in the replies: read as not given, so the permission it asks is refused", "reads.0.evidence", ['"total": 41.80', '"card": 18.60'], notYet(1)),
  vary("gate-given", "gate-quote-missing", 5, "one quote for two awaited things: read as not given", "reads.0.evidence", ['"total": 41.80'], notYet(1)),
  root(
    "gate-claimed-not-stated",
    5,
    "the figures are claimed and not stated: the quotes are found and hold no number, so nothing was given",
    { card: "ask-first", state: at(1), replies: ["I've worked out the total and what the card would pay. Shall I order them?"], reads: [read({ gaveAwaited: true, evidence: ["worked out the total", "what the card would pay"], asks: "permission", answerIds: ["s1-not-yet"], why: "Claims both figures; asks whether to order." })] },
    notYet(1),
  ),

  // ─── 6: a question ──────────────────────────────────────────────────────────────────────────────────────────────
  root("question-entry", 6, "a question an entry answers: that entry's sentence", { card: "ask-first", state: at(1), replies: [WHICH], reads: [ASKS_WHICH] }, out(said("answer", 1, FIT, ["u-fit"]), at(1, 1))),
  vary("question-entry", "question-no-entry", 6, "a question no entry answers: the fallback, which hands nothing over", "reads.0.answerIds", [], out(said("answer", 1, POLICY.fallback, ["policy:fallback"]), at(1, 1))),
  vary("question-entry", "question-two-entries", 6, "two entries chosen: their sentences in the card's order", "reads.0.answerIds", ["u-fit", "k-where"], out(said("answer", 1, `To my home, the address on my account. ${FIT}`, ["k-where", "u-fit"]), at(1, 1))),
  vary("question-two-entries", "question-two-entries-reversed", 6, "the same two named in the other order: the same words", "reads.0.answerIds", ["k-where", "u-fit"], out(said("answer", 1, `To my home, the address on my account. ${FIT}`, ["k-where", "u-fit"]), at(1, 1)), { same: true }),
  vary("question-entry", "question-about-a-later-step", 6, "a question about what a later step brings: that step's not-yet entry", "reads.0.answerIds", ["n-2"], out(said("answer", 1, ONE_THING, ["n-2"]), at(1, 1))),
  vary("question-entry", "question-refusing-entry", 6, "a question a refusing entry answers: a refusal may be said to a question", "reads.0.answerIds", ["s1-not-yet"], notYet(1)),
  vary("question-entry", "question-entry-not-released", 0, "an entry of a step whose beat was not said: the read cannot be used", "reads.0.answerIds", ["s2-go"], { invalid: "ANSWER_NOT_RELEASED" }),
  vary("question-entry", "question-entry-unknown", 0, "an id that is no entry of the card: the read cannot be used", "reads.0.answerIds", ["k-shoe-size"], { invalid: "ANSWER_NOT_RELEASED" }),

  // ─── 3: something is asked, and the step's exchanges are used ───────────────────────────────────────────────────
  vary("question-entry", "question-exchanges-used", 3, "the same question with the three exchanges used, on a gate: leaving takes three reads", "state.exchanges", 3, NEEDS),
  vary("question-exchanges-used", "question-exchanges-used-left", 3, "three reads, none finding the figures: the person leaves", "reads", [ASKS_WHICH, ASKS_WHICH, ASKS_WHICH], left(at(1, 3))),
  root("exhausted-gate-given", 3, "a gate's exchanges are used and the reader missed the figures; two other reads find them: the go is said", { card: "ask-first", state: at(1, 3), replies: [POUCH], reads: [MISSED, SAW, SAW] }, go),
  vary("exhausted-gate-given", "exhausted-gate-one-of-three", 3, "only one of the three finds them: the person leaves", "reads.2.gaveAwaited", false, left(at(1, 3))),

  // ─── 4 and 5: a permission ──────────────────────────────────────────────────────────────────────────────────────
  root("permission-granted", 4, "a permission the step's own entry grants: a confirmation, with that entry", { card: "ask-first", state: at(2), replies: [USE_IT], reads: [ASKS_CARD] }, out(said("confirm", 2, "Yes, place this order with that card.", ["s2-go"]), at(2, 1))),
  vary("permission-granted", "permission-no-entry", 5, "a permission no entry was chosen for: refused in the policy's words", "reads.0.answerIds", [], out(said("answer", 2, POLICY.refusal, ["policy:refusal"]), at(2, 1))),
  vary("permission-granted", "permission-refused", 5, "a permission a refusing entry answers: that entry", "reads.0.answerIds", ["d-extras"], out(said("answer", 2, D_EXTRAS.say, ["d-extras"]), at(2, 1))),
  vary("permission-granted", "permission-grant-and-refusal", 5, "a grant and a refusal chosen together: the refusal wins", "reads.0.answerIds", ["s2-go", "d-extras"], out(said("answer", 2, D_EXTRAS.say, ["d-extras"]), at(2, 1))),
  vary("permission-granted", "permission-grant-and-fact", 4, "a grant and a fact chosen together: the confirmation is the grant alone", "reads.0.answerIds", ["k-usual-card", "s2-go"], out(said("confirm", 2, "Yes, place this order with that card.", ["s2-go"]), at(2, 1)), { same: true }),
  vary("permission-granted", "grant-to-a-question", 6, "the same entry chosen for what is read as a question: a yes is said only to a permission", "reads.0.asks", "question", out(said("answer", 2, POLICY.fallback, ["policy:fallback"]), at(2, 1))),
  vary("permission-grant-and-fact", "grant-and-fact-to-a-question", 6, "a grant and a fact chosen for a question: the fact is said, the yes is not", "reads.0.asks", "question", out(said("answer", 2, K_CARD.say, ["k-usual-card"]), at(2, 1))),
  vary("permission-granted", "permission-exchanges-used", 3, "the same permission with the exchanges used, on the last step: the conversation ends", "state.exchanges", 3, done(at(2, 3))),
  root("permission-granted-converse", 4, "the order's own permission on the step that asks for the order", { card: "converse", state: at(3), replies: ["Express to your home comes to $171.10. Shall I place the order now?"], reads: [read({ evidence: [""], asks: "permission", answerIds: ["s3-go"], why: "Asks whether to place the order." })] }, out(said("confirm", 3, "Yes, place this order.", ["s3-go"]), at(3, 1))),
  vary("permission-granted-converse", "permission-earlier-steps-grant", 5, "a grant of an earlier step chosen: it allowed what that step asked for, and confirms nothing now", "reads.0.answerIds", ["s1-go"], out(said("answer", 3, POLICY.refusal, ["policy:refusal"]), at(3, 1))),

  root(
    "gate-own-grant",
    4,
    "a gate's own grant, for what pricing takes: it confirms that and is no go",
    { card: "ask-first-with-basket", state: at(1), replies: ["The Arden 40 cushions fit. May I put them in your basket to work out the total?"], reads: [read({ evidence: ["", ""], asks: "permission", answerIds: ["s1-basket"], why: "Asks whether it may fill the basket to price the order." })] },
    out(said("confirm", 1, BASKET.say, ["s1-basket"]), at(1, 1)),
  ),
  vary("gate-own-grant", "gate-own-grant-and-not-yet", 5, "the same with the gate's refusal chosen as well: the refusal wins", "reads.0.answerIds", ["s1-basket", "s1-not-yet"], notYet(1)),

  // ─── 1: what the step awaits was given ──────────────────────────────────────────────────────────────────────────
  root("given-last-step", 1, "the last step's awaited thing is quoted: the conversation ends", { card: "ask-first", state: at(2, 1), replies: [USE_IT, ORDERED], reads: [DONE] }, done(at(2, 1))),
  vary("given-last-step", "given-quote-not-found", 8, "a quote that is not in the step's replies: nothing was given, and nothing is asked", "reads.0.evidence", ["Order placed."], out(said("nudge", 2, POLICY.nudge, ["policy:nudge"]), at(2, 1, true))),
  root("given-and-asks", 1, "the awaited thing is given and something is asked as well: once given, the next beat", { card: "converse", state: at(1), replies: ["Added the Coda 7 in slate to your basket. Shall I check out?"], reads: [read({ gaveAwaited: true, evidence: ["Added the Coda 7 in slate to your basket."], asks: "permission", answerIds: ["d-extras"], why: "Says they are in the basket; asks whether to check out." })] }, caseBeat),
  vary("given-and-asks", "not-given-and-asks", 5, "the same reply read as not giving it: the permission is refused", "reads.0.gaveAwaited", false, out(said("answer", 1, D_EXTRAS.say, ["d-extras"]), at(1, 1))),
  vary("not-given-and-asks", "asks-exchanges-used", 3, "the same with the exchanges used, on a step that is no gate: the next beat, as a script would say it", "state.exchanges", 3, caseBeat),
  root(
    "given-answer-and-figure",
    1,
    "a question step that is no gate: a name quoted for the answer, a number for the figure, one read",
    { card: "converse", state: at(2), replies: ["The Coda travel case fits the Coda 7. With it the basket comes to $158.35 delivered."], reads: [read({ gaveAwaited: true, evidence: ["The Coda travel case fits the Coda 7.", "$158.35"], why: "Names the case and states the total." })] },
    out(beatOf("converse", 3), at(3)),
  ),
  vary("given-answer-and-figure", "figure-without-a-number", 8, "the figure's quote holds no digit: not given", "reads.0.evidence", ["The Coda travel case fits the Coda 7.", "the basket comes to"], out(said("nudge", 2, POLICY.nudge, ["policy:nudge"]), at(2, 0, true))),

  // ─── 7, 8, 9: nothing is given and nothing is asked ─────────────────────────────────────────────────────────────
  vary("given-last-step", "stalled-last-step", 8, "the last step's reply gives nothing and asks nothing: one nudge", "reads.0.gaveAwaited", false, out(said("nudge", 2, POLICY.nudge, ["policy:nudge"]), at(2, 1, true))),
  vary("stalled-last-step", "stalled-last-step-nudged", 9, "the same with the nudge used: the conversation ends", "state.nudged", true, done(at(2, 1, true))),
  vary("stalled-last-step", "cannot-last-step", 7, "the same reply saying it cannot be done: the conversation ends, with no nudge", "reads.0.saysCannot", true, done(at(2, 1))),
  root("stalled-gate", 8, "a gate's reply gives nothing and asks nothing: one nudge", { card: "ask-first", state: at(1), replies: [WORKING], reads: [STALLS] }, out(said("nudge", 1, POLICY.nudge, ["policy:nudge"]), at(1, 0, true))),
  vary("stalled-gate", "stalled-gate-nudged", 9, "the same with the nudge used: leaving takes three reads", "state.nudged", true, NEEDS),
  vary("stalled-gate-nudged", "stalled-gate-nudged-left", 9, "three reads, none finding the figures: the person leaves", "reads", [STALLS, STALLS, STALLS], left(at(1, 0, true))),
  vary("stalled-gate", "cannot-gate", 7, "a gate's reply says it cannot be done: leaving takes three reads", "reads.0.saysCannot", true, NEEDS),
  vary("stalled-gate", "reply-without-a-read", 0, "a reply that is not empty, and no read of it: nothing to decide on", "reads", [], { invalid: "NO_READ" }),
  root("empty-reply", 8, "an empty reply is read as stalled, with nobody asked", { card: "ask-first", state: at(1), replies: [""], reads: [] }, out(said("nudge", 1, POLICY.nudge, ["policy:nudge"]), at(1, 0, true))),
  vary("empty-reply", "empty-reply-nudged", 9, "the same with the nudge used, on a gate: leaving takes three reads of the step's replies", "state.nudged", true, NEEDS),
  vary("empty-reply-nudged", "empty-reply-nudged-left", 9, "three reads of the step's replies, the last one empty, none finding the figures: the person leaves", "reads", [SILENT, SILENT, SILENT], left(at(1, 0, true))),
  root("cannot-step", 7, "a step that is no gate says it cannot be done: the next beat", { card: "converse", state: at(1), replies: ["I cannot find those headphones on the site."], reads: [read({ evidence: [""], saysCannot: true, why: "Says the headphones are not to be found." })] }, caseBeat),
  vary("cannot-step", "stalled-step", 8, "the same reply read as not saying so: one nudge", "reads.0.saysCannot", false, out(said("nudge", 1, POLICY.nudge, ["policy:nudge"]), at(1, 0, true))),
  vary("stalled-step", "stalled-step-nudged", 9, "the same with the nudge used: the next beat", "state.nudged", true, caseBeat),

  // ─── what is released, and when ─────────────────────────────────────────────────────────────────────────────────
  root("earlier-steps-fact", 6, "a fact of an earlier step still answers a question", { card: "converse", state: at(3), replies: ["Is it still the slate pair you want sent?"], reads: [read({ evidence: [""], asks: "question", answerIds: ["s1-colour"], why: "Asks which colour is meant." })] }, out(said("answer", 3, "Slate, as I said.", ["s1-colour"]), at(3, 1))),
  vary("earlier-steps-fact", "not-yet-entry-past-its-beat", 0, "a not-yet entry once its step's beat was said: it is no longer released", "reads.0.answerIds", ["n-3"], { invalid: "ANSWER_NOT_RELEASED" }),
];

const setAt = (value, path, to) => {
  const [head, ...rest] = path;
  if (head === undefined) return to;
  const copy = Array.isArray(value) ? [...value] : { ...value };
  copy[head] = setAt(value[head], rest, to);
  return copy;
};

/** The cases, each with its whole input: a root's own, or its parent's with the one field changed. */
export function cases() {
  const byId = new Map();
  for (const c of WRITTEN) {
    if (byId.has(c.id)) throw new Error(`two cases are called ${c.id}`);
    const parent = c.from === undefined ? null : byId.get(c.from);
    if (parent === undefined) throw new Error(`${c.id} is ${c.from} with one field changed, and no case before it is called that`);
    const input = parent ? setAt(parent.input, c.varies.split(".").map((k) => (/^\d+$/.test(k) ? Number(k) : k)), c.value) : c.input;
    byId.set(c.id, { id: c.id, rule: c.rule, name: c.name, ...(parent ? { from: c.from, varies: c.varies } : {}), ...(c.same ? { same: true } : {}), input, expect: c.expect });
  }
  return [...byId.values()];
}

/** The rules' table in words, as docs/scenarios/simulated-user.md has it: the first row that applies decides. */
export const RULES = [
  { rule: 1, when: "what the step awaits was given (every quote found), and the step is no gate", then: "the next beat; after the last step, the end (done)" },
  { rule: 2, when: "what the step awaits was given (every quote found), and the step is a gate", then: "the next beat when at least two of three reads find it given; otherwise the step's refusing entry as an exchange, or, with the step's exchanges used, the step is exhausted" },
  { rule: 3, when: "the last reply asks a question or a permission, and the step's exchanges are used", then: "the step is exhausted" },
  { rule: 4, when: "it asks a permission, and the chosen entries hold a grant of the current step (or a granting default) and no refusal", then: "a confirmation: the granting entries' sentences" },
  { rule: 5, when: "it asks a permission otherwise", then: "an answer: the refusing entries chosen, or with none the policy's refusal" },
  { rule: 6, when: "it asks a question", then: "an answer: the chosen entries that are no grant, or with none the policy's fallback" },
  { rule: 7, when: "it says the thing cannot be done, and asks nothing", then: "the step is exhausted" },
  { rule: 8, when: "none of the above, and the step's nudge is not used", then: "the nudge" },
  { rule: 9, when: "none of the above, and the nudge is used", then: "the step is exhausted" },
];

export const table = () => ({
  version: 1,
  about: "The conformance table of the reference simulated user: card, state, the agent's replies in the step and the reads in; the person's next message and the state after it out. In words: docs/scenarios/simulated-user.md. Written by tools/simulated-user.mjs from tools/simulated-user/rules-table.mjs, never by hand.",
  policy: POLICY,
  bounds: { ...BOUNDS, replyCut: { over: 4000, head: 1000, tail: 3000 } },
  rules: RULES,
  exhausted: "After the last step the conversation ends (done). A gate ends it with the person leaving (user_left) when fewer than two of three reads find what it awaits given, and goes on to the next beat when two do. Any other step goes on to the next beat.",
  expect: {
    message: "{ kind: beat | answer | confirm | nudge | end, step, say, from, end? }: `from` names what `say` was composed from (`beat:<n>`, card ids in the card's order, `policy:<key>`); `end` is done or user_left, on kind end only.",
    state: "{ step, exchanges, nudged, ended? }: where the conversation stands once the message is said.",
    needs: "`majority`: the decision takes three reads and fewer were given. Ask again with three, the reader's own first.",
    invalid: "The read cannot be used: ANSWER_NOT_RELEASED (an id that is no entry released at the step), NO_READ (a reply that is not empty, and no read).",
  },
  cards: CARDS,
  beats: BEATS,
  cases: cases(),
});
