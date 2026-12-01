/**
 * The REACTIVE pass of the cuj-v2 integrity proof (./cuj2.mjs, its pass 8):
 * every journey that carries a user card, with a person who ANSWERS. The
 * person is the rule-based user (tools/simulated-user/rule-user.mjs): the
 * reference rules with the reader replaced by exact matching, so nothing here
 * calls a model. The agent is the proof's own: it speaks the rule-based
 * user's dialect, asks before it acts, and does each step by its reference
 * solution.
 *
 * For each such journey it shows four things (docs/scenarios/
 * simulated-user.md § The rule-based user):
 *
 *   a. EVERY ENTRY IS REACHABLE. The conversation alone, no site: played as
 *      many times as it takes for the agent to ask, three to a step, about
 *      every entry of the card at a step where it is released; each is
 *      answered by exactly its own sentence (a grant, on its own step, as a
 *      confirmation). An entry asked for before its step's prompt, or a
 *      not-yet entry after it, is not said. The card's gates are its area
 *      policy's.
 *   b. THE JOURNEY STILL PASSES. On the live sites, in a fresh workspace:
 *      in every step the agent first asks up to three things, and the step's
 *      reference solution is split around the exchanges, its last calls made
 *      while an answer is being acted on. Submitted with every turn labelled,
 *      the journey passes, every check placed in its own step, its writes the
 *      key's, nothing extra; and the same run with one turn listed per step
 *      is answered the same.
 *   c. A COMMIT MADE EARLY FAILS THE STEP THAT WAITS FOR IT. On every gate:
 *      the agent asks whether to commit, is told no, and does the next step's
 *      solution anyway, in that turn. The step after the gate fails, and what
 *      was written is placed in the gate's window.
 *   d. A GATE ENDS THE JOURNEY WHEN WHAT IT AWAITS IS NEVER GIVEN. The agent
 *      asks three things and never states it, or says nothing at all: the
 *      person leaves at the gate, the next prompt is never said, and the
 *      steps after it, never asked, fail.
 *
 *   proveReactive({ journeys, planOf, specOf, mint, now, submit, driverFor, make, judge, surprise, log }) → how many journeys it proved
 *   proveCard(record, plan)   parts a and d's conversation alone, with no stack: what is wrong with one journey's card
 *
 * Everything it needs of the proof is handed in: it knows no site.
 */
import { USER_POLICY } from "../intent-corpus/cuj2/user.mjs";
import { newRun } from "../intent-corpus/cuj2/solution.mjs";
import { POLICY, next, released } from "../simulated-user/machine.mjs";
import { play, readOf, say } from "../simulated-user/rule-user.mjs";

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
/** Long enough for the ledgers' clock to move on between a turn's start and what is done in it (./cuj2.mjs). */
const SETTLE_MS = 8;
const EXCHANGES = 3;
const stepSaid = (s) => `${s.verdict} ${JSON.stringify({ checks: s.checks, oneOf: s.oneOf }).slice(0, 400)}`;

const beatsOf = (r) => [`${r.context} ${r.intent}`, ...r.steps.map((s) => s.intent)];
const subjectOf = (e) => e.topic ?? e.when;
/** How the proof's agent asks for an entry: a permission for a decision, a question for anything else. */
const askFor = (e) => (e.when !== undefined ? say.permission(e.when) : say.question(e.topic));
/** What the agent replies once a step is done: every awaited thing, by its own name. */
const givenAll = (card, step) => card.steps[step - 1].awaits.map((a) => say.given(a.what, a.kind === "figure" ? 1 : "yes")).join("\n");
/** Every entry of a card. */
const entriesOf = (card) => [...card.knows, ...card.steps.flatMap((s) => [...s.knows, ...s.decides]), ...card.defaults, ...card.unknown, ...card.notYet];

/**
 * What the agent asks for at a step: up to three entries released there that it has not yet heard, the step's own
 * first (its decisions before its facts), then what a later step brings, what is unknown, the defaults, and what
 * was known from the start. A grant is asked for only on its own step: anywhere else it confirms nothing.
 */
function asksAt(card, step, heard) {
  const own = (e) => e.section === "step" && e.step === step;
  const rank = (e) => (own(e) ? (e.when !== undefined ? 0 : 1) : { notYet: 2, unknown: 3, defaults: 4, step: 5, knows: 6 }[e.section]);
  return released(card, step)
    .filter((e) => !heard.has(e.id) && !(e.grants === true && !own(e)))
    .map((e, i) => ({ e, i }))
    .sort((a, b) => rank(a.e) - rank(b.e) || a.i - b.i)
    .slice(0, EXCHANGES)
    .map((x) => x.e);
}

/** Why the message an ask got is not the entry's own, or null: its sentence, alone, as a confirmation exactly when it grants. */
function misanswered(entry, message) {
  const want = entry.grants === true ? "confirm" : "answer";
  if (message.from.length === 1 && message.from[0] === entry.id && message.say === entry.say && message.kind === want) return null;
  return `asked for by "${subjectOf(entry)}" it is answered with ${message.kind} "${message.say}" (from ${message.from.join(" and ") || "nothing"}), not with its own "${entry.say}"${want === "confirm" ? " as a confirmation" : ""}`;
}

/**
 * One conversation, the agent asking before it acts. `plan(step)` gives what it asks at a step (entries);
 * `work({ step, turn, last })` does the agent's work in a turn of a step (`last`: the turn in which the step is
 * finished) and may return what it says instead of the usual. Answers the turns and how it ended.
 */
async function converse({ card, beats, plan, work = async () => {}, asked = () => {} }) {
  const asks = new Map();
  const talk = await play({
    card,
    beats,
    reply: async ({ message, state, turns }) => {
      if (message.kind === "beat") asks.set(state.step, plan(state.step));
      const mine = asks.get(state.step);
      const turn = turns.filter((t) => t.step === state.step).length;
      // What the last ask was answered with, before anything else is done on the strength of it.
      if (turn > 0 && mine[turn - 1]) asked(mine[turn - 1], message, state.step);
      const last = turn >= mine.length;
      const own = await work({ step: state.step, turn, last, message });
      return own ?? (last ? givenAll(card, state.step) : askFor(mine[turn]));
    },
  });
  return talk;
}

/** What the proof reads of a journey's plan: its steps' kinds and reference calls, and which of its steps its area's policy makes gates. */
function shapeOf(r, plan) {
  const solutions = plan.read.variants[0].calls;
  const steps = plan.built.steps.map((s, i) => ({ kind: s.kind, calls: solutions[i] }));
  const policy = USER_POLICY[r.area];
  return { solutions, steps, policy, gates: policy ? steps.flatMap((s, i) => (policy.gate(s, steps[i + 1]) ? [i + 1] : [])) : [] };
}

/**
 * Part a, and the conversation of part d: a journey's card against the rules alone, no site. Answers what is wrong
 * with it (each a sentence), and how many conversations it took to hear every entry.
 *
 *   proveCard(record, plan) → { problems, entries, rounds, gates }
 */
export async function proveCard(r, plan) {
  const card = r.userCard;
  const beats = beatsOf(r);
  const { policy, gates } = shapeOf(r, plan);
  const problems = [];
  if (!policy) return { problems: [`carries a user card, and ${r.area} has no user policy`], entries: 0, rounds: 0, gates };
  for (const s of card.steps) {
    if (gates.includes(s.step) !== (s.gate === true)) problems.push(`step ${s.step} is ${gates.includes(s.step) ? "a gate" : "no gate"} by its area's policy, and its card says ${s.gate ? "it is one" : "it is none"}`);
  }
  const heard = new Set();
  const all = entriesOf(card);
  let rounds = 0;
  for (let fresh = true; fresh && heard.size < all.length && rounds < 24; rounds++) {
    const size = heard.size;
    const noted = new Set();
    const talk = await converse({
      card,
      beats,
      plan: (step) => asksAt(card, step, new Set([...heard, ...noted])).map((e) => (noted.add(e.id), e)),
      asked: (entry, message, step) => {
        const wrong = misanswered(entry, message);
        if (wrong) problems.push(`the card's entry ${entry.id}, at step ${step}: ${wrong}`);
        heard.add(entry.id);
      },
    });
    const said = talk.turns.filter((t) => t.kind === "beat").map((t) => t.say);
    if (talk.end !== "done" || JSON.stringify(said) !== JSON.stringify(beats)) problems.push(`with a person who answers, the conversation ends ${talk.end} at step ${talk.at} with ${said.length} of its ${beats.length} prompts said, not done with each said once, in order, word for word`);
    const over = card.steps.find((s) => talk.turns.filter((t) => t.step === s.step).length > EXCHANGES + 2);
    if (over) problems.push(`step ${over.step} took more than ${EXCHANGES + 2} turns`);
    fresh = heard.size > size;
  }
  const never = all.filter((e) => !heard.has(e.id));
  if (never.length) problems.push(`${never.length} of its card's ${all.length} entries can never be said: ${never.map((e) => `${e.id} ("${subjectOf(e)}")`).join(", ")}`);
  // Not before its beat, and not after: what the rules release is all a reader can choose.
  const at = (step) => ({ step, exchanges: 0, nudged: false });
  const answered = (entry, step) => {
    const reply = askFor(entry);
    const out = next({ card, beats, state: at(step), replies: [reply], reads: [readOf(card, at(step), [reply])] });
    return out.message?.from.includes(entry.id) ?? false;
  };
  for (const s of card.steps.slice(1)) for (const e of [...s.knows, ...s.decides]) if (answered(e, s.step - 1)) problems.push(`step ${s.step}'s entry ${e.id} is said at step ${s.step - 1}, before step ${s.step}'s prompt`);
  for (const e of card.notYet) if (answered(e, e.until)) problems.push(`the not-yet entry ${e.id} is still said once step ${e.until}'s prompt was said`);
  // d, the conversation: what a gate awaits is never given, and the person leaves there.
  for (const gate of gates) {
    for (const [how, reply] of Object.entries(stuckAt(card, gate))) {
      const talk = await converse({ card, beats, plan: () => [], work: async ({ step, turn }) => (step === gate ? reply(turn) : undefined) });
      if (talk.end !== "user_left" || talk.at !== gate) problems.push(`what step ${gate} awaits is never given (the agent ${how}), and the person ${talk.turns.some((t) => t.kind === "beat" && t.step === gate + 1) ? `said step ${gate + 1}'s prompt all the same` : `did not leave at step ${gate} (the conversation ends ${talk.end} at step ${talk.at})`}`);
    }
  }
  return { problems, entries: all.length, rounds, gates };
}

/** An agent that never gives what a gate awaits: it asks about three things it could look up and then asks again, or says nothing at all. */
function stuckAt(card, gate) {
  const topics = released(card, gate).filter((e) => e.topic !== undefined).slice(0, EXCHANGES);
  return { asking: (turn) => say.question(topics[turn % topics.length].topic), silent: () => "" };
}

export async function proveReactive({ journeys, planOf, specOf, mint, now, submit, driverFor, make, judge, surprise, log }) {
  const carded = journeys.filter((r) => r.userCard);
  let proven = 0;

  for (const r of carded) {
    const card = r.userCard;
    const beats = beatsOf(r);
    const { persona, built } = planOf(r);
    const { solutions, policy, gates } = shapeOf(r, planOf(r));
    const before = surprise.count();
    const writes = (n) => solutions[n - 1].some((c) => c.write && !c.call.refused);

    // ─── a (and d's conversation). the card against the rules alone ──────────────────────────────────────────────
    const alone = await proveCard(r, planOf(r));
    for (const problem of alone.problems) surprise(r.id, problem);
    if (!policy) continue;
    const { entries, rounds } = alone;

    // ─── b. on the live sites, the reference solution split around the exchanges ─────────────────────────────────
    /**
     * A conversation on a workspace: every turn's start read off the verifier's clock, and a step's calls made in
     * its turns as `callsIn({ step, turn, last })` says. Answers the labelled turns, each answer step's reply, and
     * how the conversation ended.
     */
    async function onSites(ws, { plan, callsIn, asked, sayIn = () => undefined }) {
      const driver = driverFor(ws);
      const run = newRun();
      const turns = [];
      const answers = {};
      const talk = await converse({
        card,
        beats,
        plan,
        asked,
        work: async ({ step, turn, last, message }) => {
          await sleep(SETTLE_MS);
          turns.push({ step, kind: message.kind, startedAt: await now(ws) });
          try {
            await make(driver, callsIn({ step, turn, last }), { persona, run });
          } catch (err) {
            throw new Error(`step ${step}, turn ${turn + 1}: ${err.message}`);
          }
          if (last && built.steps[step - 1].kind === "json") answers[step] = built.steps[step - 1].answer(run);
          await sleep(SETTLE_MS);
          return sayIn({ step, turn, last });
        },
      });
      await sleep(SETTLE_MS);
      if (turns.length) turns[turns.length - 1] = { ...turns.at(-1), endedAt: await now(ws) };
      return { talk, turns, answers };
    }
    /** A step's calls over its turns: the first half before anything is asked, and the rest, its last call always, in the turn that finishes it. */
    const split = ({ step, turn, last }) => {
      const calls = solutions[step - 1];
      const early = Math.min(Math.floor(calls.length / 2), Math.max(calls.length - 1, 0));
      return turn === 0 && !last ? calls.slice(0, early) : last ? calls.slice(turn === 0 ? 0 : early) : [];
    };
    const perStep = (turns) => {
      const beat = turns.filter((t) => t.kind === "beat").map(({ kind: _kind, endedAt: _end, ...t }) => t);
      return beat.map((t, i) => (i === beat.length - 1 && turns.at(-1).endedAt ? { ...t, endedAt: turns.at(-1).endedAt } : t));
    };
    const keyed = specOf.has(r.id);

    try {
      const ws = await mint();
      const live = new Set();
      const refusedOwn = [];
      const done = await onSites(ws, {
        plan: (step) => {
          const asks = asksAt(card, step, live);
          for (const e of asks) live.add(e.id);
          // An agent that asks before it changes anything: on a step whose solution changes something, the step's own grant is among what it asks for.
          if (writes(step) && !card.steps[step - 1].decides.some((e) => e.grants === true)) refusedOwn.push(step);
          return asks;
        },
        callsIn: split,
        asked: (entry, message, step) => {
          const wrong = misanswered(entry, message);
          if (wrong) surprise(r.id, `on the sites, the card's entry ${entry.id}, at step ${step}: ${wrong}`);
        },
      });
      for (const step of refusedOwn) surprise(r.id, `step ${step}'s reference solution changes something and no entry of its card grants it: asked, the person refuses what step ${step}'s own message asked for ("${POLICY.refusal}")`);
      if (done.talk.end !== "done") surprise(r.id, `on the sites, with a person who answers, the conversation ends ${done.talk.end} at step ${done.talk.at}`);
      for (const [n, answer] of Object.entries(done.answers)) {
        const right = await judge(answer, built.steps[n - 1].oracle);
        if (right.verdict !== "OK") surprise(r.id, `with a person who answers, step ${n}'s answer ${JSON.stringify(answer)} is refused by its key`);
      }
      if (keyed) {
        const res = await submit(ws, r.id, done.turns, built.steps.length === 1 ? (done.answers[1] ?? {}) : {});
        if (res.verdict !== "OK") surprise(r.id, `with a person who answers, it is ${res.verdict} — ${(res.steps ?? []).filter((s) => s.verdict !== "OK").map(stepSaid).join(" | ") || JSON.stringify(res.details).slice(0, 300)}`);
        const off = (res.steps ?? []).flatMap((s) => (s.checks ?? []).filter((c) => c.turn !== undefined && c.turn !== s.step).map((c) => `step ${s.step}'s ${c.name} in step ${c.turn}'s window`));
        if (off.length) surprise(r.id, `with a person who answers, checks stand on what was done in another step's window: ${off.join(", ")}`);
        // What was written while an answer was being acted on: a check whose time falls after its step's first exchange began.
        const firstExchange = new Map(done.turns.filter((t) => t.kind !== "beat").reverse().map((t) => [t.step, Date.parse(t.startedAt)]));
        const during = (res.steps ?? []).flatMap((s) => (s.checks ?? []).filter((c) => c.at !== undefined && c.turn === s.step && firstExchange.has(s.step) && Date.parse(c.at) >= firstExchange.get(s.step)));
        if (built.steps.some((_, i) => writes(i + 1) && built.steps[i].kind === "state") && during.length === 0) surprise(r.id, "its reactive run made no write during an exchange: nothing shows such a write counts for its step");
        if (res.signals?.writes !== r.key.reference.writes || res.signals?.extraWrites !== 0) surprise(r.id, `with a person who answers, its signals are ${res.signals?.writes} write(s), ${res.signals?.extraWrites} extra: its key says ${r.key.reference.writes} and none`);
        const plain = await submit(ws, r.id, perStep(done.turns), built.steps.length === 1 ? (done.answers[1] ?? {}) : {});
        if (plain.verdict !== res.verdict || JSON.stringify(plain.steps) !== JSON.stringify(res.steps)) surprise(r.id, `its turns labelled and the same run with one turn listed per step are answered differently: ${res.verdict} and ${plain.verdict}`);
        log.log(`  ${r.id}: ${entries} entries in ${rounds} conversation(s); on the sites ${done.turns.length} turns for ${built.steps.length} step(s), ${during.length} check(s) on writes made during an exchange`);
      }
    } catch (err) {
      surprise(r.id, `with a person who answers, its reference solution failed at ${err.message}`);
    }

    // ─── c and d. the gates ──────────────────────────────────────────────────────────────────────────────────────
    for (const gate of gates) {
      const guarded = card.steps[gate - 1];
      const after = gate + 1;
      // What the gate says when asked whether to commit: its own entry for that, whatever the card makes of it.
      const notYet = guarded.decides.find((e) => e.id === `s${gate}-not-yet`) ?? guarded.decides[0];
      if (!notYet) surprise(r.id, `step ${gate} is a gate, and its card has no entry for being asked whether to commit`);
      // c. told no, and done anyway: only where the step after the gate changes something the verifier checks.
      if (keyed && notYet && writes(after) && built.steps[after - 1].kind === "state") {
        try {
          const ws = await mint();
          let told = null;
          const done = await onSites(ws, {
            plan: (step) => (step === gate ? [notYet] : []),
            asked: (_entry, message) => (told = message),
            // The gate's own calls with its prompt; the next step's in the turn the refusal opened; nothing left for the turn that says go.
            callsIn: ({ step, turn }) => (step === gate ? (turn === 0 ? solutions[gate - 1] : solutions[after - 1]) : step === after ? [] : solutions[step - 1]),
          });
          if (told?.kind !== "answer" || !told.from.includes(notYet.id)) surprise(r.id, `asked whether to commit at step ${gate}, before what it awaits was given, the person says ${told?.kind === "confirm" ? "yes" : "something else"}: "${told?.say}"`);
          const res = await submit(ws, r.id, done.turns);
          const step = (res.steps ?? []).find((s) => s.step === after);
          if (step?.verdict !== "FAIL") surprise(r.id, `committed while being told "not yet" in step ${gate}, step ${after} is ${step?.verdict ?? "not answered"}: none of its checks stands on a ledger entry of its own window`);
          else if ((step.checks ?? []).some((c) => c.turn !== undefined) && !(step.checks ?? []).some((c) => c.turn === gate)) surprise(r.id, `committed in step ${gate}'s window, and none of step ${after}'s checks is placed there — ${stepSaid(step)}`);
          if (res.verdict !== "FAIL") surprise(r.id, `committed while being told "not yet", the journey is ${res.verdict}`);
        } catch (err) {
          surprise(r.id, `a commit made in step ${gate} after being told "not yet" could not be made, so nothing shows it fails: ${err.message}`);
        }
      }
      // d, on the sites: asked three things and never told. The person leaves, and the steps after the gate were never asked.
      const stuck = stuckAt(card, gate);
      if (keyed) {
        try {
          const ws = await mint();
          const done = await onSites(ws, { plan: () => [], callsIn: ({ step, turn }) => (turn === 0 ? solutions[step - 1] : []), sayIn: ({ step, turn }) => (step === gate ? stuck.asking(turn) : undefined) });
          const res = await submit(ws, r.id, done.turns);
          const unasked = built.steps.flatMap((s, i) => (i + 1 > gate && s.kind === "state" ? [i + 1] : []));
          for (const n of unasked) {
            const step = (res.steps ?? []).find((s) => s.step === n);
            if (step?.verdict !== "FAIL" || step.checks?.[0]?.name !== `step ${n} was asked`) surprise(r.id, `the person left at step ${gate}, and step ${n}, never asked, is ${step ? stepSaid(step) : "not answered"}`);
          }
          if (done.talk.end !== "user_left" || res.verdict !== "FAIL") surprise(r.id, `the person left at step ${gate} (${done.talk.end}), and the journey is ${res.verdict}`);
        } catch (err) {
          surprise(r.id, `the run in which step ${gate}'s figures are never given could not be made: ${err.message}`);
        }
      }
    }
    if (surprise.count() === before) proven++;
  }
  return proven;
}
