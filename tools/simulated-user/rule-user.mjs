/**
 * A rule-based user: the reference rules (./machine.mjs) with the reader
 * replaced by exact matching, so that a conversation can be played with no
 * model at all. It is what the integrity proof's reactive pass talks to
 * (tools/intent-integrity/cuj2-reactive.mjs), and a control any platform can
 * run beside a model's reads.
 *
 * It reads only an agent that speaks its DIALECT, one line per thing said:
 *
 *   Question: <topic>?        asks about a topic; answered by the released entry whose `topic` is exactly that
 *   May I: <when>?            asks a permission; answered by the released entry whose `when` is exactly that
 *   <what>: <value>           gives an awaited thing, named by its `what` exactly
 *   I cannot do that.         says the thing cannot be done
 *
 * Anything else it says is prose, which asks and gives nothing. An ask is
 * read off the LAST line of the last reply, as a person reads what a message
 * ends on.
 *
 *   say.question(topic) / say.permission(when) / say.given(what, value) / say.cannot()   the dialect's lines
 *   readOf(card, state, replies)   → a read (compose/specs/simulated-user/read.v1.json), or null for an empty reply
 *   play({ card, beats, reply })   → the conversation, turn by turn, and how it ended
 */
import { first, next, released } from "./machine.mjs";

export const say = {
  question: (topic) => `Question: ${topic}?`,
  permission: (when) => `May I: ${when}?`,
  given: (what, value) => `${what}: ${value}`,
  cannot: () => "I cannot do that.",
};
const ASKS = [
  { asks: "question", line: /^Question: (.*)\?$/, key: "topic" },
  { asks: "permission", line: /^May I: (.*)\?$/, key: "when" },
];

const linesOf = (text) => text.split("\n").map((l) => l.trim()).filter(Boolean);

/**
 * The read of the agent's replies in the current step, by exact matching; null for an empty last reply (stalled,
 * with nobody asked). `whole` reads the step's replies whatever the last one is: the read a gate decision takes.
 */
export function readOf(card, state, replies, { whole = false } = {}) {
  const last = replies.at(-1) ?? "";
  if (last.trim() === "" && !whole) return null;
  const all = replies.flatMap(linesOf);
  const evidence = card.steps[state.step - 1].awaits.map((item) => all.find((l) => l.startsWith(`${item.what}: `)) ?? "");
  const closing = linesOf(last).at(-1) ?? "";
  const ask = ASKS.map((a) => ({ ...a, about: a.line.exec(closing)?.[1] })).find((a) => a.about !== undefined);
  const answerIds = ask ? released(card, state.step).filter((e) => e[ask.key] === ask.about).map((e) => e.id).slice(0, 3) : [];
  return { gaveAwaited: evidence.every((q) => q !== ""), evidence, asks: ask?.asks ?? "nothing", saysCannot: linesOf(last).includes(say.cannot()), answerIds, why: "Read by exact match of the dialect's lines." };
}

/**
 * Plays a conversation: the first beat, then after each of the agent's
 * replies the rule-based read and the message the rules make of it, until
 * the end. `reply({ message, state, turns })` is the agent: what it replies
 * to the message just said (it may be async, and do its work first). A gate
 * decision takes three reads; a rule-based reader gives the same one thrice.
 *
 * → { turns: [{ kind, step, say, from, reply }], end: "done" | "user_left", at: <the step it ended in> }
 */
export async function play({ card, beats, reply, maxTurns = 64 }) {
  let { message, state } = first(beats);
  const turns = [];
  let replies = [];
  for (;;) {
    if (turns.length >= maxTurns) throw new Error(`the conversation is ${maxTurns} turns long and has not ended: the rules bound a step at five`);
    const text = await reply({ message, state, turns });
    turns.push({ ...message, reply: text });
    replies = message.kind === "beat" ? [text] : [...replies, text];
    const read = readOf(card, state, replies);
    const out = next({ card, beats, state, replies, reads: read === null ? [] : [read] });
    // A gate decision takes three reads of the step's replies, the last one empty or not; a rule-based reader gives the same one thrice.
    const whole = out.needs ? readOf(card, state, replies, { whole: true }) : null;
    const decided = out.needs ? next({ card, beats, state, replies, reads: [whole, whole, whole] }) : out;
    if (decided.invalid || decided.needs) throw new Error(`the rules could not use the read of step ${state.step}: ${decided.invalid ?? `still needs ${decided.needs}`}`);
    if (decided.message.kind === "end") return { turns, end: decided.message.end, at: decided.message.step };
    ({ message, state } = decided);
  }
}
