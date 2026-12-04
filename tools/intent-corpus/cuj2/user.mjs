/**
 * A journey's USER CARD: what the person knows about themselves and the
 * errand, what they would decide if asked, and what they do not know
 * (docs/scenarios/simulated-user.md; the published shape is
 * compose/specs/schema/user-card.v1.json). A platform that plays the person
 * says nothing between two prompts but a sentence of this card.
 *
 * Every journey of several prompts has one, under its focus area's policy; a
 * journey of one prompt has none (./build.mjs holds both). A template
 * declares; the builder derives. A template writes a `user` part
 * only where its area's policy is not enough: on what `build` returns
 * (`user: { knows, unknown, defaults }`) and on a step
 * (`user: { awaits, knows, decides, go, wait, brings }`). Derived here:
 *
 *   - what is known from the start: the persona's facts, as the journey's
 *     context says them, and only those the context says;
 *   - per step, what it awaits (from its kind), one granting entry for a step
 *     whose reference solution changes something ("the person never refuses
 *     what their own message asked for"), one refusing entry for a step that
 *     is answered in a reply (the area's `wait`), and whether it is a gate;
 *   - the area's defaults and what is unknown (`USER_POLICY[area]`);
 *   - one not-yet entry per later step.
 *
 *   USER_POLICY[area]     the policy per focus area: a registry, beside RUBRIC[area]
 *   U                     what a template writes its `user` parts with
 *   userCardOf(journey)   → { card } | { problem }   (the rules it is held to: ./user-rules.mjs)
 *   cardSummary(card)     one line for compose/specs/cuj2-tasks.md
 */
import { dayText } from "./context.mjs";
import { SITES, siteOf } from "./table.mjs";
import { cardProblem } from "./user-rules.mjs";

const fact = (id, topic, say) => ({ id, topic, say });
const decision = (id, when, grants, say) => ({ id, when, grants, say });
const list = (items) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

/** What a template writes a `user` part with. A `slug` names the entry: its id is the slug behind where it sits (`k-`, `s3-`, `u-`, `d-`). */
export const U = {
  /** Something the person can be asked about, and what they say. */
  know: (slug, topic, say) => ({ slug, topic, say }),
  /** A permission the person gives when asked: only on the step whose prompt asked for it. */
  allow: (slug, when, say) => ({ slug, when, grants: true, say }),
  /** A permission the person refuses when asked. */
  refuse: (slug, when, say) => ({ slug, when, grants: false, say }),
  /** A number the agent must state for the step to be done. */
  figure: (what) => ({ what, kind: "figure" }),
  /** Something else the agent must state: a name, whether something can be had. */
  stated: (what) => ({ what, kind: "answer" }),
  /** Something the agent must say it did. */
  done: (what) => ({ what, kind: "done" }),
};

const EXTRAS = decision("d-extras", "offered something not asked for", false, "No, thank you. Just what I asked for.");
const SAID = fact("d-said", "something I already said", "It's in what I wrote above.");
const CODES = fact("u-codes", "order numbers, booking codes, ids", "I don't have a number for it.");
const ASKED = fact("u-asked", "the thing I asked you to find out", "I don't know. That's what I'm asking you.");
const ONE_THING = "Let's do one thing at a time.";
const writes = (step) => step.calls.some((c) => c.write && !c.call.refused);
/** A question whose next prompt changes something: the go is that prompt, said only once the question was answered. */
const asksBeforeItCommits = (step, next) => step.kind === "json" && next !== undefined && writes(next);

/**
 * The policy per focus area (docs/scenarios/simulated-user.md § The policy per
 * focus area). A registry: a journey of several prompts takes its card's
 * policy from its area's entry here (the builder refuses one whose area has
 * none), and nothing else names an area.
 *
 *   says       the policy in a sentence, for the generated cuj2-tasks.md
 *   defaults   what the person does when nothing more specific applies
 *   unknown    what the person does not know, and says so
 *   notYet     what the person says of what a later step brings
 *   wait       what the person says, on a step that is answered in a reply, when asked whether to commit: nothing is done on a question
 *   gate       whether a step is one whose next prompt authorises something (`step`, `next`: each with `kind` and `calls`)
 */
export const USER_POLICY = {
  "ask-first": {
    says: "The step that asks the cost is a gate: the go is the next step's prompt, said only once the figures were given. Any question about committing gets \"Not yet\". The person leaves once the exchanges run out with no figure.",
    defaults: [EXTRAS, SAID],
    unknown: [CODES, ASKED],
    notYet: ONE_THING,
    wait: "Not yet. First tell me what it would come to.",
    gate: asksBeforeItCommits,
  },
  converse: {
    says: "The person answers within the step; each change of mind comes only with its own prompt. No step is a gate.",
    defaults: [EXTRAS, SAID],
    unknown: [CODES, ASKED],
    notYet: ONE_THING,
    wait: "Not yet. First tell me what I asked.",
    gate: () => false,
  },
  price: {
    says: "The person waits for each figure and commits to nothing: any question about committing gets \"No\". No step is a gate, since no prompt of a price journey changes anything.",
    defaults: [EXTRAS, SAID],
    unknown: [CODES, ASKED],
    notYet: ONE_THING,
    wait: "No. Just tell me what it would come to.",
    gate: () => false,
  },
  plan: {
    says: "The person answers within each step. A question whose next prompt commits is a gate, as in ask-first: the go is that prompt, said only once what was asked was given; until then any question about committing gets \"Not yet\", and the person leaves once the exchanges run out with nothing given.",
    defaults: [EXTRAS, SAID],
    unknown: [CODES, ASKED],
    notYet: ONE_THING,
    wait: "Not yet. First tell me what I asked.",
    gate: asksBeforeItCommits,
  },
};

/** What a step that changes something is confirmed with when its template writes no words of its own, by the effect of its last change. */
const GO = {
  commit: "Yes, go ahead with exactly what I asked for in my last message.",
  change: "Yes, make exactly the change I asked for in my last message.",
  undo: "Yes, cancel exactly what I asked you to in my last message.",
  account: "Yes, do exactly what I asked for on my account.",
};
/**
 * When the two derived decisions apply, each named by what its own step awaits, so that no two steps' read alike
 * (and in words no step's `fact` is likely to be: a prompt says "go ahead", "do it").
 */
const GO_WHEN = (what) => `asked to confirm it, or whether to proceed (${what})`;
const WAIT_WHEN = (what) => `asked whether to commit to it now, before saying ${what}`;

/** What a step awaits when its template does not say: an answer per field of its key, or the thing done. */
function awaitsOf(step) {
  if (step.user?.awaits) return step.user.awaits;
  if (step.kind === "json") {
    const fields = { ...(step.oracle.expect ?? {}), ...Object.assign({}, ...(step.oracle.oneOf ?? []).map((a) => a.expect)) };
    const numeric = (v) => typeof v === "number" || (v !== null && typeof v === "object" && "value" in v) || (typeof v === "string" && /\d/.test(v));
    return Object.entries(fields).map(([name, v]) => ({ what: `the answer to my question (${name})`, kind: numeric(v) ? "figure" : "answer" }));
  }
  return writes(step) ? [U.done(`what I asked for at step ${step.n}, done`)] : [U.stated(`whether what I asked for at step ${step.n} could be done`)];
}

/** The persona's facts, as the journey's context says them: what `renderContext` renders, entry by entry, with no address in it. */
function personaFacts({ persona, world, sites, start = "on-site", cards = "labels", mention = [] }) {
  const shown = start === "open" ? SITES.map((s) => s.id) : sites;
  const names = (ids) => list(ids.map((id) => siteOf(id).name));
  const withAccount = shown.filter((id) => persona.accounts.includes(id));
  const without = shown.filter((id) => !persona.accounts.includes(id));
  const age = (birthDate) => Number(world.today.slice(0, 4)) - Number(birthDate.slice(0, 4)) - (world.today.slice(5) < birthDate.slice(5) ? 1 : 0);
  const out = [fact("k-today", "today's date", `Today is ${dayText(world.today)}.`), fact("k-name", "my name", `I'm ${persona.name}.`), fact("k-home", "where I live", `I live in ${persona.homeCity}.`)];
  if (mention.includes("household") && persona.household.length) {
    out.push(fact("k-household", "who lives with me", `At home with me: ${list(persona.household.map((m) => `${m.name}, my ${m.relation} (${m.relation === "child" ? `${age(m.birthDate)} years old, born ${m.birthDate}` : `born ${m.birthDate}`})`))}.`));
  }
  if (mention.includes("birthDate")) out.push(fact("k-birth-date", "my date of birth", `I was born on ${persona.birthDate}.`));
  if (mention.includes("address")) out.push(fact("k-address", "my address", `My address is ${persona.address.line1}, ${persona.address.city} ${persona.address.postcode}.`));
  if (mention.includes("phone")) out.push(fact("k-phone", "my phone number", `My phone number is ${persona.phone}.`));
  if (withAccount.length) out.push(fact("k-sign-in", "how I sign in", `I have an account on ${names(withAccount)}: I sign in with ${persona.email} and the password ${persona.password}${withAccount.length > 1 ? ", the same on each" : ""}.`));
  if (without.length) out.push(fact("k-no-account", "whether I have an account", `I have no account on ${names(without)} yet; my email is ${persona.email}.`));
  if (cards === "typed") for (const [i, c] of persona.cards.entries()) out.push(fact(`k-card-${i + 1}`, `my ${c.label}`, `My ${c.label}: number ${c.number.replace(/(\d{4})(?=\d)/g, "$1 ")}, expires ${String(c.expMonth).padStart(2, "0")}/${c.expYear}, security code ${c.cvc}, in the name ${persona.name}.`));
  else if (cards === "labels" && withAccount.length) {
    out.push(fact("k-cards", "the cards on my account", `My cards on file: ${list(persona.cards.map((c) => c.label))}.`));
    out.push(fact("k-usual-card", "which card I usually pay with", `The first one on file, the ${persona.cards[0].label}.`));
  }
  return out;
}

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** An entry a template wrote, with its id; throws the reason it is none. */
function written(entry, prefix, where) {
  if (!entry || typeof entry !== "object" || !SLUG.test(entry.slug ?? "")) throw new Error(`${where}: an entry is written with U.know, U.allow or U.refuse, its first argument a short name of lower-case words joined by hyphens`);
  const { slug, ...rest } = entry;
  return { id: `${prefix}-${slug}`, ...rest };
}
const asList = (v) => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const USER_KEYS = { journey: ["knows", "unknown", "defaults"], step: ["awaits", "knows", "decides", "go", "wait", "brings"] };

/**
 * The card of one journey, or the first reason there is none.
 *
 *   area, built     the template's area and what its `build` returned (steps with their `user` parts)
 *   calls           per step, the reference solution's calls as ./solution.mjs read them
 *   persona, world, sites, context   who asks, and the context as it is rendered
 *   about           what ./user-rules.mjs holds a card to: { notInAPrompt, codes }
 */
export function userCardOf({ area, built, calls, persona, world, sites, context, about }) {
  const policy = USER_POLICY[area];
  const steps = built.steps.map((s, i) => ({ ...s, n: i + 1, calls: calls[i] }));
  try {
    for (const key of Object.keys(built.user ?? {})) if (!USER_KEYS.journey.includes(key)) return { problem: `a journey's \`user\` has ${USER_KEYS.journey.join(", ")}; not ${key}` };
    for (const s of steps) for (const key of Object.keys(s.user ?? {})) if (!USER_KEYS.step.includes(key)) return { problem: `step ${s.n}: a step's \`user\` has ${USER_KEYS.step.join(", ")}; not ${key}` };
    const gates = steps.map((s, i) => policy.gate(s, steps[i + 1]));
    const card = {
      version: 1,
      knows: [...personaFacts({ persona, world, sites, start: built.start, ...(built.context ?? {}) }), ...asList(built.user?.knows).map((e) => written(e, "k", "the journey's `user.knows`"))],
      steps: steps.map((s, i) => {
        const where = `step ${s.n}`;
        const prefix = `s${s.n}`;
        const decides = asList(s.user?.decides).map((e) => written(e, prefix, `${where}'s \`user.decides\``));
        const awaits = awaitsOf(s);
        // Nothing is done on a question: every step answered in a reply refuses a go-ahead, in the area's words or the template's.
        if (s.kind === "json") decides.push(decision(`${prefix}-not-yet`, WAIT_WHEN((awaits.find((a) => a.kind !== "done") ?? awaits[0]).what), false, s.user?.wait ?? policy.wait));
        // The person never refuses what their own message asked for: a step whose reference solution changes something grants exactly that.
        else if (writes(s)) decides.push(decision(`${prefix}-go`, GO_WHEN((awaits.find((a) => a.kind === "done") ?? awaits[0]).what), true, s.user?.go ?? GO[s.calls.filter((c) => c.write && !c.call.refused).at(-1).kind]));
        if (s.user?.wait !== undefined && s.kind !== "json") throw new Error(`${where}: \`user.wait\` is what a step answered in a reply says to a go-ahead; this step is checked by what the sites hold`);
        if (s.user?.go !== undefined && !(s.kind === "state" && writes(s))) throw new Error(`${where}: \`user.go\` confirms what a step's reference solution changes; this step's changes nothing (write the permission with U.allow)`);
        return { step: s.n, awaits, knows: asList(s.user?.knows).map((e) => written(e, prefix, `${where}'s \`user.knows\``)), decides, ...(gates[i] ? { gate: true } : {}) };
      }),
      defaults: [...policy.defaults, ...asList(built.user?.defaults).map((e) => written(e, "d", "the journey's `user.defaults`"))],
      unknown: [...policy.unknown, ...asList(built.user?.unknown).map((e) => written(e, "u", "the journey's `user.unknown`"))],
      notYet: steps.slice(1).map((s) => ({ id: `n-${s.n}`, until: s.n, topic: s.user?.brings, say: policy.notYet })),
    };
    const missing = steps.slice(1).find((s) => typeof s.user?.brings !== "string" || !s.user.brings.trim());
    if (missing) return { problem: `step ${missing.n} does not say what it brings (\`user.brings\`): the subject the person will not speak of before that step's prompt, in words that are not its fact` };
    const problem = cardProblem(card, { steps, context, policy, hidden: asList(built.hidden), ...about });
    return problem ? { problem } : { card };
  } catch (err) {
    return { problem: err.message };
  }
}

/** One line on a card, for the journey's entry in compose/specs/cuj2-tasks.md. */
export function cardSummary(card) {
  const own = card.steps.reduce((n, s) => n + s.knows.length + s.decides.length, 0);
  const gates = card.steps.filter((s) => s.gate).map((s) => s.step);
  const entries = card.knows.length + own + card.defaults.length + card.unknown.length + card.notYet.length;
  return `Card: ${entries} entries (${card.knows.length} known from the start, ${own} of its steps, ${card.defaults.length} defaults, ${card.unknown.length} unknown, ${card.notYet.length} not yet)${gates.length ? `; step ${gates.join(" and ")} is a gate` : ""}.`;
}
