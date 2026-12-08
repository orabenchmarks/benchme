/**
 * Builds the cuj-v2 corpus from the sites' template modules (./sites/index.mjs;
 * the contract a module is written to is ./README.md).
 *
 *   buildCuj2Corpus(rows, { seed, scale, modules }) → { problems, specs, tasks, corpus, md, suite, plans }
 *
 * `corpus` is one record per journey (docs/scenarios/cuj-v2-design.md, section
 * 6); `tasks` the same records without their keys; `specs` the verifier's
 * `<id>.json`; `suite` the expected calls as a webmcp-evals suite; `plans`
 * hold, for tools/intent-integrity/cuj2.mjs, each journey's persona, its
 * reference solutions and what was worked out about them. Plans never ship.
 *
 * A template declares; the builder derives. From a template's prompts, checks
 * and reference solution it works out the journey's persona (./personas.mjs),
 * its context (./context.mjs), its level (./levels.mjs), each step's expected
 * calls and the reference counts (./solution.mjs), and adds the two guards
 * every changing journey carries (./guards.mjs). What it cannot derive it
 * holds the template to: a problem refuses the whole corpus, by name.
 */
import { shuffle } from "../../../packages/scenarios/dist/index.js";
import { taskSpecSchema } from "../../../apps/verify/dist/specs/spec.js";
import { streamFor } from "../kit.mjs";
import { criteriaProblem, expectedValues, said } from "../rubrics.mjs";
import { webmcpEvalsSuite } from "../suite.mjs";
import { renderContext } from "./context.mjs";
import { describe } from "./describe.mjs";
import { withGuards } from "./guards.mjs";
import { levelOf, pointsOf } from "./levels.mjs";
import { PersonaPool, needsProblem } from "./personas.mjs";
import { forLeakChecks } from "./rubrics.mjs";
import { SITE_MODULES } from "./sites/index.mjs";
import { analyse, mergeAlternatives } from "./solution.mjs";
import { translateSolutions, translatedToolsets, translationOf } from "./toolsets.mjs";
import { SHAPES, areaOf, siteOf, verticalsOf } from "./table.mjs";
import { USER_POLICY, cardSummary, userCardOf } from "./user.mjs";

const asList = (v) => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const STARTS = ["on-site", "open"];
const POLARITIES = ["positive", "negative"];

/**
 * What no prompt says: where a site is, that anything is checked, that the
 * world is made up, or a thing by its code. People name things; codes come
 * from searching (design, section 2).
 */
const NOT_IN_A_PROMPT = [
  [/https?:\/\//i, "an address"],
  [/\blocalhost\b|\/w\/|\{\{base\}\}/i, "an address"],
  [/\b(verif(y|ier|ied)|rubric|grad(e|ed|er|ing)|benchmark|scor(e|ed|ing)|integrity|oracle)\b/i, "that it is checked"],
  [/\bfictional\b|\bmade[- ]up\b|\bsimulat(ed|ion)\b/i, "that the world is not real"],
  [/\b[A-Z]{2,5}-\d{2,}\b|\b[a-z]{1,4}_(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{4,}\b/, "an entity code"],
  [/\bthe (user|customer|persona)('s)?\b/i, "the person in the third person (a prompt is in their own voice)"],
];
/** An argument that names a thing by its code: what a reference call sends and no prompt may say. */
const CODE_ARGUMENT = /(Id|Ids|No|Code|Sku|Number)$/;

/** The values a reference solution names things by: the codes its calls send. */
function codesOf(solutions) {
  const out = new Set();
  const walk = (value, key) => {
    if (Array.isArray(value)) value.forEach((v) => walk(v, key));
    else if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) for (const [k, v] of Object.entries(value)) walk(v, k);
    else if (typeof value === "string" && key && CODE_ARGUMENT.test(key) && value.length >= 3) out.add(value);
  };
  for (const c of solutions.flat()) walk(c.args, undefined);
  return [...out];
}

/** Every list of calls a step declares: its solution, each alternative's, and the run a refusal must not be. */
const solutionsOf = (step) => [...(step.solutions ?? [step.solution]), ...(step.forbidden ? [step.forbidden] : [])].filter(Array.isArray);

/** Why this pick is no journey for this persona, so the next one is tried: its answer is in its own prompt, or it names what it has the agent find. */
function pickIssue(built) {
  const intents = built.steps.map((s) => s.intent);
  for (const s of built.steps) for (const v of expectedValues(forLeakChecks(s.oracle))) if (intents.some((i) => said(i, v))) return `an intent states its own answer ${v}`;
  for (const v of asList(built.hidden)) if (intents.some((i) => said(i, v))) return `an intent names ${v}, which the journey must find`;
  return null;
}

/** Why a built journey is not one at all: a template's mistake, which refuses the corpus. */
function journeyProblem(built, area) {
  const steps = built.steps ?? [];
  if (steps.length < 1 || steps.length > 8) return `a journey has 1 to 8 steps, not ${steps.length}`;
  if (!STARTS.includes(built.start)) return `start is ${STARTS.join(" or ")}, not ${built.start}`;
  if (!POLARITIES.includes(built.polarity)) return `polarity is ${POLARITIES.join(" or ")}, not ${built.polarity}`;
  if (!Array.isArray(built.tags) || built.tags.some((t) => typeof t !== "string" || !/^[a-z0-9-]+$/.test(t))) return "tags is a list of short lower-case words";
  if (!built.summary) return "no summary";
  const intents = steps.map((s) => s.intent);
  const codes = codesOf(steps.flatMap(solutionsOf));
  const oracles = steps.map((s) => forLeakChecks(s.oracle ?? { kind: s.kind }));
  for (const [i, s] of steps.entries()) {
    const where = `step ${i + 1}`;
    if (!s.intent || typeof s.intent !== "string") return `${where} has no intent`;
    for (const [re, what] of NOT_IN_A_PROMPT) if (re.test(s.intent)) return `${where}'s prompt says ${what} (${re.exec(s.intent)[0]})`;
    for (const code of codes) if (said(s.intent, code)) return `${where}'s prompt names ${code}, a code its reference solution sends: a prompt names things as people do`;
    if (built.start === "open") for (const id of built.sites) if (said(s.intent, siteOf(id).name)) return `${where}'s prompt names ${siteOf(id).name}; an open journey names no site`;
    if (s.kind !== s.oracle?.kind || !["json", "state"].includes(s.kind)) return `${where}: kind ${s.kind} and oracle ${s.oracle?.kind} disagree`;
    const criteria = criteriaProblem(s.rubric, { where, lo: 2, hi: 4, oracles, intents, hidden: built.hidden });
    if (criteria) return criteria;
    const alternatives = s.oracle.oneOf;
    if (s.kind === "json") {
      if (typeof s.answer !== "function") return `${where} is answered in a reply and has no \`answer\` (what the reference solution's results give)`;
      if (!Array.isArray(s.solution)) return `${where} has no reference solution`;
    } else if (alternatives) {
      if (!Array.isArray(s.solutions) || s.solutions.length !== alternatives.length) return `${where} accepts ${alternatives.length} outcomes and gives ${s.solutions?.length ?? 0} reference solutions: one per alternative, in the oracle's order (\`solutions\`)`;
      if (alternatives.some((a) => !a.name)) return `${where}: every alternative of a oneOf has a name`;
    } else if (!Array.isArray(s.solution)) return `${where} has no reference solution`;
    // A step done before it was asked must fail: only a check that stands on a ledger entry is held to its own turn.
    const lists = s.kind === "state" ? (alternatives ? alternatives.map((a) => [...a.checks, ...(s.oracle.checks ?? [])]) : [s.oracle.checks]) : [];
    if (i > 0 && lists.some((checks) => !checks.some((c) => c.kind === "ledger"))) return `${where} has no check that stands on a ledger entry (\`as(persona).wrote\`, \`.saidNo\`): done before it was asked, it would still pass`;
    if (i > 0) {
      // A later step carries a fact the earlier ones did not, so it cannot be done early.
      if (!s.fact) return `${where} names no fact of its own`;
      if (!said(s.intent, s.fact)) return `${where}'s fact "${s.fact}" is not in its prompt`;
      if (steps.slice(0, i).some((e) => said(e.intent, s.fact))) return `${where}'s fact "${s.fact}" is already in an earlier step`;
    }
    if (s.forbidden !== undefined && (s.kind !== "state" || !Array.isArray(s.forbidden) || s.forbidden.length === 0)) return `${where}: \`forbidden\` is the calls of the run a refusal must not be, on a step checked by state`;
  }
  for (const c of asList(built.constraints)) if (!intents.some((i) => said(i, c))) return `the requirement "${c}" is in no prompt`;
  if (built.tempting && !built.tempting.what) return "a tempting near miss says what it is (`tempting.what`)";
  if (built.policy !== undefined && typeof built.policy !== "string") return "`policy` says which policy decides the outcome";
  for (const name of area.shapes) if (!SHAPES[name].holds(built)) return `a ${area.key} journey is one where ${SHAPES[name].text}`;
  return null;
}

/** Every variant of a journey's solutions: the first alternative of every `oneOf` step, then each other alternative of each such step in turn. */
function variantsOf(steps) {
  const base = steps.map((s) => (s.solutions ? s.solutions[0] : s.solution));
  const out = [{ step: null, alternative: 0, solutions: base }];
  for (const [i, s] of steps.entries()) for (const [k, list] of (s.solutions ?? []).entries()) if (k > 0) out.push({ step: i, alternative: k, solutions: base.map((b, j) => (j === i ? list : b)) });
  return out;
}

/** A journey's reference solutions, read (./solution.mjs): the base one, every other alternative's, and the forbidden runs. */
function readSolutions(built, about) {
  const variants = variantsOf(built.steps).map((v) => ({ ...v, ...analyse(v.solutions, about) }));
  const forbidden = built.steps.flatMap((s, i) => (s.forbidden ? [{ step: i, ...analyse(variants[0].solutions.map((b, j) => (j === i ? s.forbidden : b)), about) }] : []));
  const problems = [...variants.flatMap((v) => v.problems.map((p) => (v.step === null ? p : `alternative ${v.alternative} of step ${v.step + 1}: ${p}`))), ...forbidden.flatMap((f) => f.problems.map((p) => `the forbidden run of step ${f.step + 1}: ${p}`))];
  return { variants, forbidden, problems: [...new Set(problems)] };
}

/** Each step's expected calls: the base solution's, or for a `oneOf` step what every alternative's solution makes. */
function expectedCalls(built, variants) {
  const published = (v, i) => v.calls[i].filter((c) => c.publish).map((c) => c.published);
  return built.steps.map((s, i) => {
    if (!s.solutions) return { calls: published(variants[0], i) };
    const merged = mergeAlternatives([variants[0], ...variants.filter((v) => v.step === i)].map((v) => published(v, i)));
    return merged ? { calls: merged } : { calls: [], problem: `step ${i + 1}: its alternatives' solutions do not make the same calls in the same order, so no one list is what every correct solution makes` };
  });
}

/**
 * A journey's reference solutions in ONE other toolset (./toolsets.mjs): every variant translated and read as the
 * site's own are, and each step's expected calls there. A step with a call that toolset cannot make, or one that
 * needs what such a call answered, expects none (`cut` says why): no list is then what every correct solution
 * through those tools makes. A journey none of whose sites translates into the toolset is worked there with the
 * sites' own tools: its own lists stand.
 */
function inToolset(built, toolset, about, own) {
  const translationFor = (site) => translationOf(about.moduleOf(site), toolset);
  if (!built.sites.some(translationFor)) return { toolset, translated: false, expected: own.expected, variants: own.variants, cut: built.steps.map(() => null), problems: [] };
  const siteOf = (c) => c.site ?? (built.sites.length === 1 ? built.sites[0] : undefined);
  const toolsOf = (site) => translationFor(site)?.tools ?? about.toolsOf(site);
  const problems = [];
  const variants = variantsOf(built.steps).map((v) => {
    const made = translateSolutions(v.solutions, { siteOf, translationFor, persona: about.persona });
    const read = analyse(made.steps, { sites: about.sites, toolsOf, ledgerWrites: about.ledgerWrites, gone: made.dropped });
    problems.push(...made.problems, ...read.problems);
    // Why each step cannot be done through these tools: a call with no counterpart, or one that needs what such a call answered.
    const needing = (i) => read.calls[i].find((c) => c.gone !== undefined);
    const cut = made.cut.map((reason, i) => reason ?? (needing(i) ? `${needing(i).call.functionName} needs what "${needing(i).gone}" answered, and that call has no counterpart in ${toolset}` : null));
    return { ...v, solutions: made.steps, ...read, cut };
  });
  const cut = built.steps.map((_, i) => variants.map((v) => v.cut[i]).find(Boolean) ?? null);
  const expected = expectedCalls(built, variants).map((e, i) => (cut[i] ? { calls: [] } : e));
  for (const e of expected) if (e.problem) problems.push(e.problem);
  return { toolset, translated: true, expected, variants, cut, problems: [...new Set(problems)].map((p) => `in ${toolset}: ${p}`) };
}

/** A step's expected calls in every other toolset, by toolset id: only the toolsets it has any in. */
const byToolset = (toolsets, i) => {
  const lists = Object.fromEntries(toolsets.filter((t) => t.expected[i].calls.length).map((t) => [t.toolset, t.expected[i].calls]));
  return Object.keys(lists).length ? { expectedCallByToolset: lists } : {};
};

function recordOf({ id, template, built, persona, level, context, userCard, expected, reference, toolsets }) {
  const [first, ...rest] = built.steps;
  const stateChecked = built.steps.some((s) => s.kind === "state");
  const calls = (i) => ({ ...(expected[i].calls.length ? { expectedCall: expected[i].calls } : {}), ...byToolset(toolsets, i) });
  return {
    id,
    vertical: siteOf(built.sites[0]).vertical,
    verticals: verticalsOf(built.sites),
    sites: built.sites,
    area: template.area,
    level: level.level,
    start: built.start,
    polarity: built.polarity,
    tags: built.tags,
    user: persona.id,
    context,
    // The person, for whoever plays them (./user.mjs): beside the context, on every journey of several prompts.
    ...(userCard ? { userCard } : {}),
    intent: first.intent,
    rubric: first.rubric,
    // A later step's `fact`: words of its prompt that nothing before it holds. It is in the prompt, so it tells nothing; published, a platform can see that nothing said before a step's prompt carried it.
    steps: rest.map((s) => ({ intent: s.intent, rubric: s.rubric, kind: s.kind, fact: s.fact })),
    kind: first.kind,
    // Present, and true, when a step is checked by state; absent otherwise (never false), as in cuj-v1: the one field to test before calling the verifier.
    ...(stateChecked ? { stateChecked: true } : {}),
    key: {
      blind: false,
      oracle: first.oracle,
      ...calls(0),
      steps: rest.map((s, i) => ({ oracle: s.oracle, ...calls(i + 1) })),
      journey: { actor: persona.email.toLowerCase(), sites: built.sites },
      reference,
    },
  };
}

/**
 * One journey from what its template built, or the first reason it is none (a template's mistake): its solutions
 * read, its level derived and held to its area, its guards added, its context rendered, its key as the verifier
 * reads it.
 */
function assemble({ id, template, area, built, persona, world, allow, about }) {
  const problem = journeyProblem(built, area);
  if (problem) return { problem };
  const read = readSolutions(built, about);
  if (read.problems.length) return { problem: read.problems[0] };
  const expected = expectedCalls(built, read.variants);
  const unmergeable = expected.find((e) => e.problem);
  if (unmergeable) return { problem: unmergeable.problem };
  // The same solutions in every other toolset a site of the corpus publishes: what is expected of a run there.
  const toolsets = about.toolsets.map((toolset) => inToolset(built, toolset, { ...about, persona }, { expected, variants: read.variants }));
  const mistranslated = toolsets.flatMap((t) => t.problems)[0];
  if (mistranslated) return { problem: mistranslated };
  const props = { ...read.variants[0].props, constraints: asList(built.constraints).length, policy: !!built.policy, tempting: !!built.tempting };
  const level = levelOf(props);
  const scored = pointsOf(props).map((x) => x.text).join(", ") || "no points";
  if (!area.levels.includes(level.level)) return { problem: `its properties come to ${level.level} (${scored}), which a ${area.key} journey is never` };
  if (id.length > 64) return { problem: `its id ${id} is longer than the 64 characters the verifier takes` };
  let guarded;
  try {
    guarded = { ...built, steps: withGuards(built.steps, { persona, sites: built.sites, allow }) };
  } catch (err) {
    return { problem: err.message };
  }
  const context = renderContext({ persona, world, sites: built.sites, start: built.start, ...(built.context ?? {}) });
  // The user card. A journey of several prompts is a conversation, and a platform may play its person instead of
  // sending the prompts as a script: every such journey carries a card, under its area's user policy, derived from the
  // template's `user` parts and held to its rules (./user-rules.mjs). A journey of one prompt has none.
  const carded = built.steps.length > 1;
  const written = built.user !== undefined || built.steps.some((s) => s.user !== undefined);
  if (carded && USER_POLICY[template.area] === undefined) return { problem: `it has ${built.steps.length} prompts, and ${template.area} has no user policy (\`USER_POLICY\` in ./user.mjs): a journey of several prompts carries a user card` };
  if (!carded && written) return { problem: "it writes a `user` part, and a journey of one prompt has no user card" };
  const made = carded ? userCardOf({ area: template.area, built, calls: read.variants[0].calls, persona, world, sites: built.sites, context, about: { notInAPrompt: NOT_IN_A_PROMPT, codes: codesOf(built.steps.flatMap(solutionsOf)) } }) : {};
  if (made.problem) return { problem: `its user card: ${made.problem}` };
  const record = recordOf({ id, template, built: guarded, persona, level, context, userCard: made.card, expected, reference: read.variants[0].reference, toolsets });
  const spec = { id, blind: false, oracle: record.key.oracle, steps: record.key.steps.map((s) => ({ oracle: s.oracle })), journey: record.key.journey, reference: record.key.reference };
  const parsed = taskSpecSchema.safeParse(spec);
  if (!parsed.success) return { problem: `the verifier would not read its key: ${parsed.error.issues[0]?.path.join(".")}: ${parsed.error.issues[0]?.message}` };
  return { record, spec, guarded, props, level, read, expected, context, toolsets };
}

export function buildCuj2Corpus(rows, { seed, scale = 1, modules = SITE_MODULES } = {}) {
  const { world, personas } = rows;
  const out = { problems: [], specs: [], tasks: [], corpus: [], plans: {}, suite: [], sections: [] };
  if (!world || !Array.isArray(personas)) return { ...out, problems: ["the scenario's rows have no world and personas: this is not cuj-v2"], md: "", suite: [] };
  const pool = new PersonaPool(personas);
  const claims = new Set();
  const toolsBySite = new Map(modules.filter((m) => m.site).map((m) => [m.site, m.tools]));
  const about = {
    toolsOf: (site) => toolsBySite.get(site),
    ledgerWrites: Object.fromEntries(modules.filter((m) => m.site).map((m) => [m.site, m.ledgerWrites ?? {}])),
    // Every other toolset a listed site publishes its tools as, and the module that says how its calls are made there.
    toolsets: translatedToolsets(modules),
    moduleOf: (site) => modules.find((m) => m.site === site),
  };
  const moduleIds = new Set();

  for (const module of modules) {
    // A module that cannot be read at all is refused whole: its templates would only fail one by one on what is missing.
    const unusable = [
      moduleIds.has(module.id) && "is listed twice",
      module.site && !siteOf(module.site) && `${module.site} is no site of cuj-v2`,
      module.site && rows[module.site] === undefined && `the scenario generates no rows for ${module.site} (packages/scenarios/src/sites2/index.ts)`,
    ].find(Boolean);
    moduleIds.add(module.id);
    if (unusable) {
      out.problems.push(`${module.id}: ${unusable}`);
      continue;
    }
    const ctx = module.index ? module.index(rows[module.site], { world, personas, rows }) : rows[module.site];
    const keys = new Set();
    const notes = [];
    for (const template of module.templates) {
      const say = (what) => out.problems.push(`${module.id}, template ${template.key}: ${what}`);
      const area = areaOf(template.area);
      const sites = template.sites ?? (module.site ? [module.site] : []);
      const needs = template.needs ?? null;
      const refusal = [
        !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(template.key ?? "") && "its key is lower-case words joined by hyphens",
        keys.has(template.key) && "its key is used twice",
        !area && `${template.area} is no focus area`,
        (sites.length === 0 || sites.some((s) => !siteOf(s) || !toolsBySite.has(s))) && `its sites (${sites.join(", ") || "none"}) are sites of cuj-v2 whose module is listed`,
        needsProblem(needs, { sites, rows }) && `it ${needsProblem(needs, { sites, rows })}`,
        typeof template.build !== "function" && "it has no build",
        !template.about && "it does not say what it asks and how its keys are derived (`about`)",
      ].find(Boolean);
      keys.add(template.key);
      if (refusal) {
        say(refusal);
        continue;
      }
      const want = Math.max(1, Math.round((template.count ?? 1) * scale));
      const rng = streamFor(seed, `cuj2:${module.id}:${template.key}`);
      const made = [];
      let broken = false;
      for (const persona of shuffle(rng, pool.candidates(needs, sites, { ctx, rows }))) {
        if (made.length >= want) break;
        // `claimed(k)`: whether a journey made before this one claims `k`, so a template can fit around what is taken (a plan, around the sites' own journeys) instead of being passed over persona after persona.
        const raw = template.build({ persona, ctx, rng, world, sites, rows, n: made.length + 1, claimed: (k) => claims.has(k) });
        if (!raw) continue;
        const built = { start: template.start ?? "on-site", polarity: template.polarity ?? "positive", tags: template.tags ?? [], ...raw, sites };
        if (pickIssue(built)) continue;
        if (asList(built.claims).some((k) => claims.has(k))) continue;
        const id = `cuj2-${module.id}-${template.key}-${String(made.length + 1).padStart(2, "0")}`;
        const allow = [...sites.flatMap((site) => modules.find((m) => m.site === site)?.allow ?? []), ...asList(built.allow)];
        const journey = assemble({ id, template, area, built, persona, world, allow, about: { sites, ...about } });
        if (journey.problem) {
          say(journey.problem);
          broken = true;
          break;
        }
        const { record, spec, guarded, props, level, read, expected, context, toolsets } = journey;
        pool.claim(persona, sites, id);
        for (const k of asList(built.claims)) claims.add(k);
        made.push(id);
        out.corpus.push(record);
        const { key: _key, ...task } = record;
        out.tasks.push(task);
        // A journey whose every step is answered in a reply gives the verifier nothing to check (422 NO_STATE_STEP), unless it is one step: its reply is then the artifact.
        if (record.stateChecked || built.steps.length === 1) out.specs.push(spec);
        out.plans[id] = { persona, sites, built: guarded, props, level, read, expected, needs, toolsets: Object.fromEntries(toolsets.map((t) => [t.toolset, t])) };
        for (const [i, e] of expected.entries()) {
          const apps = [...new Set(read.variants[0].calls[i].filter((c) => c.publish).map((c) => c.site))];
          out.suite.push({ id, step: built.steps.length > 1 ? i + 1 : undefined, apps, intents: [context, ...built.steps.slice(0, i + 1).map((s) => s.intent)], calls: e.calls });
        }
        notes.push(`- **${id}** (${persona.id}) — ${level.level}${pointsOf(props).length ? `: ${pointsOf(props).map((x) => x.text).join(", ")}` : ""}. ${built.note ?? built.summary}${record.userCard ? ` ${cardSummary(record.userCard)}` : ""}`);
      }
      if (!broken && made.length < want) say(`made ${made.length} of the ${want} it is to make: ${pool.shortage(needs, sites, { ctx, rows })}, and its build took none of the others`);
      out.sections.push({ module: module.id, key: template.key, area: template.area, sites, about: template.about, notes: notes.splice(0) });
    }
  }
  const ids = out.corpus.map((r) => r.id);
  for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) out.problems.push(`${id} is two journeys`);
  return { problems: out.problems, specs: out.specs, tasks: out.tasks, corpus: out.corpus, plans: out.plans, suite: webmcpEvalsSuite(out.suite), md: describe(out, { seed, scale, modules }) };
}
