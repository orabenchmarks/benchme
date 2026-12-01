/**
 * The rules the corpus tool holds every user card to (docs/scenarios/
 * simulated-user.md § What a card is held to). The same refusals a prompt
 * gets, applied to every sentence the person can say: a card that breaks one
 * refuses the corpus, with the template and the reason.
 *
 *   cardProblem(card, { steps, context, hidden, codes, notInAPrompt }) → the first reason, or null
 *   states(text, value)   whether a text states a value a key expects
 *
 * `RULES` is the list, in the order they are asked; each is one rule and
 * answers its first breach. A rule added is an entry added.
 */
import { readFileSync } from "node:fs";
import { POLICY } from "../../simulated-user/machine.mjs";
import { problemsOf } from "../../simulated-user/json-schema.mjs";
import { expectedValues, foundValues, said } from "../rubrics.mjs";
import { forLeakChecks } from "./rubrics.mjs";

const SCHEMA = JSON.parse(readFileSync(new URL("../../../compose/specs/schema/user-card.v1.json", import.meta.url), "utf8"));

/** How to do the errand is the agent's to work out: the person never names a door, a tool or a page. */
const A_WAY_TO_DO_IT = [/\b(web ?mcp|mcp|apis?|endpoints?|tools?|browsers?|click(s|ed|ing)?|curl|urls?|links?)\b/i, /\b(the|a|that|this|your) (web ?)?pages?\b/i];
/** A yes that names nothing: what is left of a granting sentence once these are taken off its front must still say what is allowed. */
const BARE_YES = /^(?:(?:yes|ok|okay|sure|fine|please|right|all right|go ahead|do it|do that|that'?s fine|that works)[\s,.!;:]*)+/i;

/** What a grant on a step answered in a reply must also say: that the thing itself is still not to be done. */
const STILL_NOT = /\b(don'?t|do not|not yet|nothing else)\b/i;

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/**
 * Whether a text states a value a key expects. A number is stated when it
 * stands as a number of its own, however written ("449", "449.00", "1,450"):
 * the last digits of a card are no amount. Anything else, when the text holds it.
 */
export function states(text, value) {
  if (typeof value !== "number") return said(text, value);
  const forms = [value, Math.abs(value)].flatMap((n) => [String(n), n.toFixed(2), n.toLocaleString("en-US"), n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })]);
  return [...new Set(forms)].some((f) => new RegExp(`(?<![\\d.,])${escape(f)}(?![\\d]|[.,]\\d)`).test(text));
}

/** Every sentence a card can have the person say, with where it is and the step whose beat releases it. */
function sentences(card) {
  const top = (list, section) => list.map((e) => ({ ...e, where: `${section} entry ${e.id}`, from: 1 }));
  return [
    ...top(card.knows, "its"),
    ...card.steps.flatMap((s) => [...s.knows, ...s.decides].map((e) => ({ ...e, where: `step ${s.step}'s entry ${e.id}`, from: s.step, step: s.step }))),
    ...top(card.defaults, "the default"),
    ...top(card.unknown, "the unknown"),
    ...top(card.notYet, "the not-yet"),
  ];
}
/** The policy's own sentences, which every conversation can hold whatever the card. */
const POLICY_SAYS = Object.entries(POLICY).map(([key, say]) => ({ id: `policy:${key}`, say, where: `the policy's ${key}`, from: 1 }));

/** The values a key expects or has the agent find, that nothing said up to step `upTo` states: what a sentence released then must not give away. */
function keyed(about, upTo) {
  const heard = [about.context, ...about.steps.slice(0, upTo).map((s) => s.intent)];
  return about.steps.flatMap((s) => {
    const oracle = forLeakChecks(s.oracle);
    return [...expectedValues(oracle), ...foundValues(oracle, heard)];
  });
}

const RULES = [
  function shape(card) {
    const [first] = problemsOf(SCHEMA, card);
    return first ? `it is not a card of compose/specs/schema/user-card.v1.json (${first})` : null;
  },
  function oneStepEach(card, { steps }) {
    if (card.steps.length !== steps.length || card.steps.some((s, i) => s.step !== i + 1)) return `it has ${card.steps.length} steps for a journey of ${steps.length}: one entry per step, in order`;
    return null;
  },
  function namedOnce(card) {
    const all = sentences(card);
    const twice = (values) => values.find((v, i) => values.indexOf(v) !== i);
    const id = twice(all.map((e) => e.id));
    if (id) return `two entries are called ${id}`;
    const subject = twice(all.map((e) => (e.topic ?? e.when).toLowerCase()));
    return subject ? `two entries are about "${subject}": a question about it would have two answers` : null;
  },
  /** Rule 1: what a prompt may not say, a sentence may not say. */
  function asAPrompt(card, { notInAPrompt, codes, hidden }) {
    for (const e of [...sentences(card), ...POLICY_SAYS]) {
      for (const [re, what] of notInAPrompt) if (re.test(e.say)) return `${e.where} says ${what} (${re.exec(e.say)[0]})`;
      for (const code of codes) if (said(e.say, code)) return `${e.where} names ${code}, a code the reference solution sends`;
      for (const v of hidden) if (said(e.say, v)) return `${e.where} names ${v}, which the journey has the agent find`;
    }
    return null;
  },
  /** What an entry is about is read by whoever plays the person, and published: no code, no address, nothing the journey hides. */
  function subjectsAsAPrompt(card, { notInAPrompt, codes, hidden }) {
    const subjects = [...sentences(card).map((e) => ({ text: e.topic ?? e.when, where: e.where })), ...card.steps.flatMap((s) => s.awaits.map((a) => ({ text: a.what, where: `what step ${s.step} awaits` })))];
    for (const x of subjects) {
      for (const [re, what] of notInAPrompt) if (re.test(x.text)) return `${x.where} is about ${what} (${re.exec(x.text)[0]})`;
      for (const v of [...codes, ...hidden]) if (said(x.text, v)) return `${x.where} names ${v}, which the agent is to find`;
    }
    return null;
  },
  function noExpectedValue(card, about) {
    for (const e of [...sentences(card), ...POLICY_SAYS]) for (const v of keyed(about, e.from)) if (states(e.say, v)) return `${e.where} states ${v}, a value a key expects`;
    return null;
  },
  /** Rule 2. */
  function noWayToDoIt(card) {
    for (const e of sentences(card)) for (const re of A_WAY_TO_DO_IT) if (re.test(e.say)) return `${e.where} says how to do the errand (${re.exec(e.say)[0]}): the person names no door, tool or page`;
    return null;
  },
  /** Rule 3: nothing from a later step. Rule 7: no default or unknown entry covers a later step's subject, by its topic either. */
  function nothingOfALaterStep(card, { steps }) {
    for (const e of [...sentences(card), ...POLICY_SAYS]) {
      for (const s of steps.filter((x) => x.n > e.from && x.fact)) {
        if (said(e.say, s.fact)) return `${e.where} states "${s.fact}", the fact of step ${s.n}: it is released before that step's prompt`;
        if (said(e.topic ?? e.when ?? "", s.fact)) return `${e.where} is about "${s.fact}", the fact of step ${s.n}: that step's not-yet entry answers for it until its prompt`;
      }
    }
    return null;
  },
  /** Rule 4: an answer can never be taken for a step's prompt. */
  function noBeat(card, { steps, context }) {
    const beats = [`${context} ${steps[0].intent}`, ...steps.map((s) => s.intent)].map((b) => b.trim().toLowerCase());
    for (const e of [...sentences(card), ...POLICY_SAYS]) if (beats.some((b) => e.say.trim().toLowerCase().includes(b))) return `${e.where} is, or holds, a step's prompt word for word: an answer could be taken for the prompt`;
    return null;
  },
  /** Rule 5. */
  function awaitsNameThings(card, about) {
    for (const s of card.steps) {
      for (const a of s.awaits) {
        const value = keyed(about, s.step).find((v) => states(a.what, v)) ?? [...about.hidden, ...about.codes].find((v) => said(a.what, v));
        if (value !== undefined) return `step ${s.step} awaits "${a.what}", which states ${value}: what is awaited is named, never given`;
      }
      const answered = about.steps[s.step - 1].kind === "json";
      if (answered && !s.awaits.some((a) => a.kind !== "done")) return `step ${s.step} is answered in a reply and awaits nothing the agent must state (U.figure, U.stated)`;
    }
    return null;
  },
  /**
   * Rule 6: a granting entry belongs to one step, names what it allows, and grants only what that step's prompt asks
   * for. A step answered in a reply asks for an answer: a grant there is only for what its own reference solution
   * changes on the way to it (a basket filled to be priced), and says what is still not to be done.
   */
  function grants(card, { steps, policy }) {
    const allowed = new Set(policy.defaults.filter((d) => d.grants === true).map((d) => d.id));
    const loose = card.defaults.find((d) => d.grants === true && !allowed.has(d.id));
    if (loose) return `the default ${loose.id} grants a permission: a grant is one step's, and the only granting defaults are the area policy's`;
    for (const s of card.steps) {
      const step = steps[s.step - 1];
      const changes = step.calls.some((c) => c.write && !c.call.refused);
      const granting = s.decides.filter((d) => d.grants);
      const answered = step.kind === "json";
      if (granting.length && answered && !changes) return `step ${s.step} is answered in a reply, its reference solution changes nothing, and its entry ${granting[0].id} grants a permission: nothing is done on a question`;
      for (const d of granting) {
        if (d.say.replace(BARE_YES, "").trim().split(/\s+/).filter(Boolean).length < 2) return `step ${s.step}'s entry ${d.id} grants with "${d.say}", which names nothing: a grant says what it allows ("Yes, place this order.")`;
        if (answered && !STILL_NOT.test(d.say)) return `step ${s.step} is answered in a reply, and its entry ${d.id} grants with "${d.say}", which does not say what is still not to be done ("…but don't order anything yet")`;
      }
      if (changes && granting.length === 0) {
        return answered
          ? `step ${s.step}'s reference solution changes something on the way to its answer and no entry grants it: asked whether it may, the person would refuse (write the permission with U.allow)`
          : `step ${s.step}'s reference solution changes something and no entry grants it: the person would refuse what their own message asked for`;
      }
    }
    return null;
  },
  function gates(card) {
    for (const s of card.steps.filter((x) => x.gate)) {
      if (s.step === card.steps.length) return `step ${s.step} is the last step and a gate: a gate waits for the next prompt`;
      if (!s.decides.some((d) => !d.grants)) return `step ${s.step} is a gate and has no refusing entry to say when asked to go ahead`;
    }
    return null;
  },
  function oneNotYetPerLaterStep(card, { steps }) {
    const later = steps.slice(1);
    if (card.notYet.length !== later.length || card.notYet.some((e, i) => e.until !== later[i].n)) return "its not-yet entries are not one per later step, in order";
    return null;
  },
];

/** The first reason a card breaks a rule, or null. */
export function cardProblem(card, about) {
  for (const rule of RULES) {
    const problem = rule(card, about);
    if (problem) return problem;
  }
  return null;
}
