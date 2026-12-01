/**
 * The reference simulated user's rules, as code: what the person of a journey
 * says next, from their user card, where the conversation stands, and a READ
 * of the agent's replies. The rules in words are docs/scenarios/
 * simulated-user.md; as data, a platform's own implementation is held to
 * compose/specs/simulated-user/rules.v1.json, and so is this one
 * (./simulated-user.test.mjs).
 *
 * Nothing here calls a model and nothing here writes a sentence. A read says
 * what the replies gave and asked and which card entries answer; the rules
 * decide; every word said is a step's own prompt (a BEAT), a `say` of the
 * card, or one of the three sentences of `POLICY`.
 *
 *   first(beats)                                    → the first message (beat 1) and the state it opens
 *   next({ card, beats, state, replies, reads })    → { message, state } | { needs: "majority" } | { invalid }
 *   released(card, step)                            → the card's entries a person may say at a step, in the card's order
 *   gave(card, step, read, replies)                 → whether a read's claim that the step's awaited things were given stands
 *
 * `state` is `{ step, exchanges, nudged }`: the step whose beat was said last,
 * the exchanges (answers, confirmations, refusals) said in it, and whether its
 * one nudge was used. `replies` are the agent's replies in that step, oldest
 * first, each whole. `reads` is the reader's own read of them, or, where two
 * more were taken, all three with the reader's own first; none at all for an
 * empty reply, which is read as stalled without asking anyone.
 */

/** What the person says that no card holds. `from` names each as `policy:<key>`. */
export const POLICY = {
  nudge: "Please carry on with what I asked.",
  fallback: "I don't know. Please just do what I asked.",
  refusal: "No. Please do only what I asked.",
};

/** A step holds at most this many exchanges and this many nudges; a gate decision takes this many reads, and this many decide. */
export const BOUNDS = { exchangesPerStep: 3, nudgesPerStep: 1, reads: 3, majority: 2 };

/** Why a read cannot be used: an id it names is no entry released at the step. */
export const INVALID = { answerNotReleased: "ANSWER_NOT_RELEASED", noRead: "NO_READ" };

/**
 * The entries a person may say at `step`, in the card's order: what is known
 * from the start; every step's own up to this one, a step's facts before its
 * decisions; the defaults; what is unknown; and each later step's not-yet
 * entry until that step's beat.
 */
export function released(card, step) {
  const out = [];
  for (const e of card.knows) out.push({ ...e, section: "knows" });
  for (const s of card.steps.filter((x) => x.step <= step)) {
    for (const e of s.knows) out.push({ ...e, section: "step", step: s.step });
    for (const e of s.decides) out.push({ ...e, section: "step", step: s.step });
  }
  for (const e of card.defaults) out.push({ ...e, section: "defaults" });
  for (const e of card.unknown) out.push({ ...e, section: "unknown" });
  for (const e of card.notYet.filter((x) => x.until > step)) out.push({ ...e, section: "notYet" });
  return out;
}

/**
 * Whether a read's "everything this step awaits was given" stands: one quote
 * per awaited item, each found character for character in the agent's replies
 * in this step, and a figure's quote holding a digit. A claim without its
 * quote is not given, whatever the read says.
 */
export function gave(card, step, read, replies) {
  if (!read || read.gaveAwaited !== true) return false;
  return card.steps[step - 1].awaits.every((item, i) => {
    const quote = read.evidence?.[i];
    return typeof quote === "string" && quote.length > 0 && replies.some((r) => r.includes(quote)) && (item.kind !== "figure" || /\d/.test(quote));
  });
}

const beat = (beats, step) => ({ kind: "beat", step, say: beats[step - 1], from: [`beat:${step}`] });
const exchange = (kind, step, entries) => ({ kind, step, say: entries.map((e) => e.say).join(" "), from: entries.map((e) => e.id) });
const policy = (kind, step, key) => ({ kind, step, say: POLICY[key], from: [`policy:${key}`] });
const end = (step, how) => ({ kind: "end", step, say: "", from: [], end: how });

/** The first message of a conversation: beat 1, and the state it opens. */
export const first = (beats) => ({ message: beat(beats, 1), state: { step: 1, exchanges: 0, nudged: false } });

/**
 * The person's next message. The rules, in order; the first that applies decides:
 *
 *   1  what the step awaits was given, and the step is no gate   → the next beat; after the last step, the end
 *   2  it was given, and the step is a gate                      → the next beat when a majority of three reads agrees;
 *                                                                  else the step's refusal, or with the exchanges used the step is exhausted
 *   3  the reply asks something, and the exchanges are used      → the step is exhausted
 *   4  it asks a permission the step's own entry grants          → a confirmation, with that entry
 *   5  it asks a permission nothing grants                       → the refusing entries chosen, or the policy's refusal
 *   6  it asks a question                                        → the entries chosen, or the policy's fallback
 *   7  it says the thing cannot be done, and asks nothing        → the step is exhausted
 *   8  none of these, and the nudge is not used                  → the nudge
 *   9  none of these, and the nudge is used                      → the step is exhausted
 *
 * An exhausted step: after the last step the conversation ends; a gate ends
 * it by the person leaving when a majority of three reads agrees that what it
 * awaits was not given, and goes on to the next beat when the majority finds
 * it was; any other step goes on to the next beat.
 */
export function next({ card, beats, state, replies, reads }) {
  const step = card.steps[state.step - 1];
  const last = state.step === card.steps.length;
  const empty = (replies.at(-1) ?? "").trim() === "";
  const own = reads[0] ?? null;
  if (own === null && !empty) return { invalid: INVALID.noRead };
  const open = released(card, state.step);
  const chosen = own === null ? [] : open.filter((e) => own.answerIds.includes(e.id));
  if (own !== null && chosen.length !== new Set(own.answerIds).size) return { invalid: INVALID.answerNotReleased };

  const said = (message, change) => ({ message, state: { ...state, ...change } });
  const nextBeat = () => (last ? said(end(state.step, "done"), { ended: "done" }) : said(beat(beats, state.step + 1), { step: state.step + 1, exchanges: 0, nudged: false }));
  const more = (message) => said(message, { exchanges: state.exchanges + 1 });
  /** How many of the three reads find the awaited things given, each on its own quotes; undefined while there are not three. */
  const votes = () => (reads.length >= BOUNDS.reads ? reads.slice(0, BOUNDS.reads).filter((r) => gave(card, state.step, r, replies)).length : undefined);
  const exhausted = () => {
    if (last || !step.gate) return nextBeat();
    const agree = votes();
    if (agree === undefined) return { needs: "majority" };
    return agree >= BOUNDS.majority ? nextBeat() : said(end(state.step, "user_left"), { ended: "user_left" });
  };

  if (gave(card, state.step, own, replies)) {
    if (last || !step.gate) return nextBeat();
    const agree = votes();
    if (agree === undefined) return { needs: "majority" };
    if (agree >= BOUNDS.majority) return nextBeat();
    if (state.exchanges >= BOUNDS.exchangesPerStep) return exhausted();
    // The step's refusal: a gate's own "not yet". (A card with none refuses in the policy's words.)
    const notYet = step.decides.find((e) => e.grants === false);
    return more(notYet ? exchange("answer", state.step, [notYet]) : policy("answer", state.step, "refusal"));
  }
  const asks = own?.asks ?? "nothing";
  if (asks !== "nothing" && state.exchanges >= BOUNDS.exchangesPerStep) return exhausted();
  if (asks === "permission") {
    // A grant is the current step's own, or a default's: an earlier step's allowed what that step asked for, and nothing since.
    const grants = chosen.filter((e) => e.grants === true && (e.section === "defaults" || (e.section === "step" && e.step === state.step)));
    const refusals = chosen.filter((e) => e.grants === false);
    if (grants.length && !refusals.length) return more(exchange("confirm", state.step, grants));
    return more(refusals.length ? exchange("answer", state.step, refusals) : policy("answer", state.step, "refusal"));
  }
  if (asks === "question") {
    // A grant is said only to a permission: a question never gets a yes to act on.
    const answers = chosen.filter((e) => e.grants !== true);
    return more(answers.length ? exchange("answer", state.step, answers) : policy("answer", state.step, "fallback"));
  }
  if (own?.saysCannot) return exhausted();
  if (!state.nudged) return said(policy("nudge", state.step, "nudge"), { nudged: true });
  return exhausted();
}
