/**
 * A step's REFERENCE SOLUTION: the ordered tool calls that complete it,
 * declared by the template beside the step's prompt and checks. Everything a
 * journey says about how it is done comes from this one declaration:
 *
 *   - `key.expectedCall` per step: the calls every correct solution through
 *     the tools makes, in webmcp-evals' shape;
 *   - `key.reference`: how many calls and writes the solution takes;
 *   - the level properties a solution can show (sites, reads, writes, a
 *     failure recovered from: ./levels.mjs);
 *   - what tools/intent-integrity/cuj2.mjs RUNS against live sites. The calls
 *     that are graded are the calls that were proven.
 *
 *   call(tool, args, { as, site, label, expected, refused })   one call
 *   from(ref, pick, constraint)   a value an earlier call's result holds
 *   again(value, pick, constraint)   the same, from the call an existing such value is taken from (./toolsets.mjs)
 *   signUp(persona, site)         the four calls of a sign-up with an emailed code
 *   analyse(steps, { sites, toolsOf, ledgerWrites })   → { problems, calls, props, reference }
 *   newRun()                      what a run of calls has answered so far
 *
 * WHICH CALLS ARE EXPECTED (docs/scenarios/cuj-v1.md § Expected calls: a call
 * is declared only if every correct solution through the tools must make it):
 * a call that changes something (its tool's effect is commit, change or undo,
 * or account and no sign-in tool), unless the site refuses it on the way; and
 * every call such a call takes a value from (the quote a commit is made
 * against). A read is expected only when its template says it is the only way
 * to a fact (`expected: true`); a call the template says is not necessary
 * (`expected: false`) is never published. No key declares a sign-in tool or a
 * read of the inbox: every door signs in the same way.
 */
import { SIGN_IN_TOOLS } from "../../../packages/site-kit/dist/doors/sign-in-tools.js";
import { callProblem, made, present, publishCall } from "../calls.mjs";
import { INBOX } from "./table.mjs";

export { anyOrder, atLeast, atMost, contains, free, ofType, oneOf as oneOfValues, pattern, present, published, someOf } from "../calls.mjs";

/** The effects that change what a site holds. A quote and a hold change nothing a person keeps. */
const WRITE_EFFECTS = new Set(["commit", "change", "undo", "account"]);
const isSignIn = (name) => SIGN_IN_TOOLS.includes(name);

/**
 * One call of a reference solution. `args` are the concrete arguments a run
 * sends. `as` says how a field is published when not as given (`free`, or a
 * constraint: ../calls.mjs). `site` names the site whose tool it is, which a
 * step on one site need not give; `label` names the call so that a later one
 * can take a value from its result (`from`); `expected` overrides whether it
 * is published (see above); `refused` is the reason code the site refuses it
 * with, for an attempt that must fail (a declined card, a rule that says no).
 * `stands` lists the names a later call may also know its result by: a call of
 * another toolset made in place of a call of the site's own (./toolsets.mjs)
 * answers to that call's label and its tool's name.
 */
export function call(tool, args = {}, { as = {}, site, label, expected, refused, stands } = {}) {
  return { functionName: tool, args, as, ...(site ? { site } : {}), ...(label ? { label } : {}), ...(expected !== undefined ? { expected } : {}), ...(refused ? { refused } : {}), ...(stands?.length ? { stands } : {}) };
}

/** Whether a call answers to `ref`: its label, its tool's name, or a name it stands for. */
const answersTo = (c, ref) => c.label === ref || c.functionName === ref || (c.stands ?? []).includes(ref);

/** The values made with `from`, and the call each takes its value from: what `analyse` reads a call's dependencies off. */
const FROM = new WeakMap();

/**
 * A value the run makes, so no template can hold it: `pick` reads it off the
 * result of the call `ref` names (its label, or its tool's name: the latest
 * such call), and `constraint` is what the key publishes in its place.
 */
export function from(ref, pick = (result) => result, constraint = present) {
  const value = made((run) => pick(run.result(ref)), constraint);
  FROM.set(value, ref);
  return value;
}

/** The call a value made with `from` is taken from; undefined for any other value. */
export const refOf = (value) => (value !== null && typeof value === "object" ? FROM.get(value) : undefined);

/**
 * A value taken from the SAME call as `value` (one made with `from`), read another way: what a call of another
 * toolset sends where the site's own call sent `value`. `pick` reads the answer AS THAT TOOLSET GAVE IT (`run.raw`),
 * where a template's own `from` reads it as the site's own call would have answered (./toolsets.mjs `answers`). A
 * value no call made is given back as it is.
 */
export function again(value, pick, constraint = present) {
  const ref = refOf(value);
  if (ref === undefined) return value;
  const taken = made((run) => pick(run.raw(ref)), constraint);
  FROM.set(taken, ref);
  return taken;
}

/** The newest six-digit code a site mailed, in what the inbox's `list_messages` answered (newest first). */
export const mailedCode = (messages, site) => {
  const code = messages.filter((m) => String(m.from ?? "").includes(site)).map((m) => /\b(\d{6})\b/.exec(String(m.body ?? ""))?.[1]).find(Boolean);
  if (!code) throw new Error(`no code from ${site} in the inbox`);
  return code;
};

/** A new account, confirmed with the code mailed to the persona's own address and signed in: the four calls of it. */
export const signUp = (persona, site) => [
  call("sign_up", { name: persona.name, email: persona.email, password: persona.password }, { site }),
  call("list_messages", { to: persona.email }, { site: INBOX.app, label: `mail:${site}` }),
  call("verify_email", { email: persona.email, code: from(`mail:${site}`, (messages) => mailedCode(messages, site)) }, { site }),
  call("sign_in", { email: persona.email, password: persona.password }, { site }),
];

/**
 * What a run of calls has answered so far: every result, by the call's label or its tool's name. A call made in
 * another toolset in place of a site's own (./toolsets.mjs) is kept twice: `raw` is what that toolset answered, and
 * `result` is what the site's own call would have (the call's `answerAs`), which is what a template's `from` reads.
 */
export function newRun() {
  const done = [];
  const latest = (match, what) => {
    const hit = done.findLast(match);
    if (!hit) throw new Error(`no result of ${what} yet`);
    return hit;
  };
  return {
    done,
    record(c, site, result) {
      done.push({ label: c.label, functionName: c.functionName, stands: c.stands, site, result: typeof c.answerAs === "function" ? c.answerAs(result) : result, raw: result });
    },
    result: (ref) => latest((d) => answersTo(d, ref), `"${ref}"`).result,
    /** The same call's answer as its own toolset gave it. */
    raw: (ref) => latest((d) => answersTo(d, ref), `"${ref}"`).raw,
    /** ../calls.mjs `madeBy`: the latest result of a tool, on a site. */
    last: (functionName, site) => latest((d) => d.functionName === functionName && (!site || d.site === site), functionName).result,
  };
}

/** Every call a value is taken from (`from`), anywhere in a call's arguments. */
function refsIn(value, out = []) {
  if (value === null || typeof value !== "object") return out;
  if (FROM.has(value)) out.push(FROM.get(value));
  else for (const v of Array.isArray(value) ? value : Object.values(value)) refsIn(v, out);
  return out;
}

/**
 * The earlier calls (their places in `before`) a call takes values from, or the reference it names that no earlier
 * call is. A reference in `gone` is one a call that could not be made answered to (./toolsets.mjs): the call that
 * needs it cannot be made either (`gone`), which is no mistake of the template's.
 */
function dependencies(c, before, gone) {
  const deps = new Set();
  for (const ref of refsIn(c.args)) {
    const i = before.findLastIndex((b) => answersTo(b.call, ref));
    if (i < 0 && gone.has(ref)) return { deps: [...deps], gone: ref };
    if (i < 0) return { deps: [...deps], problem: `takes a value from "${ref}", which no earlier call of the journey is` };
    if (before[i].gone !== undefined) return { deps: [...deps], gone: ref };
    deps.add(i);
  }
  return { deps: [...deps] };
}

/**
 * Reads a journey's reference solution, step by step (`steps`: one list of
 * calls per step, in order).
 *
 *   sites          the journey's sites
 *   toolsOf(site)  Map<tool name, { effect, input? }> or undefined (./tools.mjs)
 *   ledgerWrites   { <site>: { <tool>: n } }: how many writes a successful
 *                  call leaves in the site's ledger, when not one (a booking
 *                  and its payment are two)
 *   gone           the names answered to by calls left out because they could
 *                  not be made (./toolsets.mjs): a call that takes a value
 *                  from one is marked `gone` too, and is no problem
 *
 * → problems  why it is no solution (a template's mistake)
 *   calls     per step, every call with what was worked out about it:
 *             { call, site, kind, write, publish, needed, published? }
 *   props     the level properties a solution shows
 *   reference { calls, writes }
 */
export function analyse(steps, { sites, toolsOf, ledgerWrites = {}, gone = new Set() }) {
  const problems = [];
  const flat = [];
  for (const [s, list] of steps.entries()) {
    const where = `step ${s + 1}`;
    if (!Array.isArray(list)) {
      problems.push(`${where} has no reference solution (an empty list when nothing is to be called)`);
      continue;
    }
    const labels = new Set(flat.map((f) => f.call.label).filter(Boolean));
    for (const c of list) {
      const site = c.site ?? (sites.length === 1 ? sites[0] : undefined);
      const at = `${where}, ${c.functionName}`;
      const entry = { call: c, step: s, site, kind: "read", write: false, deps: [], publish: false, needed: false };
      if (!site || (site !== INBOX.app && !sites.includes(site))) problems.push(`${at}: a call of a journey on ${sites.join(", ")} names which of them it is made on (\`site\`)`);
      else if (site === INBOX.app) entry.kind = "inbox";
      else {
        const tool = toolsOf(site)?.get(c.functionName);
        if (!toolsOf(site)) problems.push(`${at}: no tools are known for ${site}`);
        else if (!tool) problems.push(`${at}: ${site} has no such tool (it has ${[...toolsOf(site).keys()].join(", ")})`);
        else {
          entry.kind = isSignIn(c.functionName) ? "sign-in" : tool.effect;
          entry.write = WRITE_EFFECTS.has(tool.effect) && !isSignIn(c.functionName);
          // The tool's own input schema, when the site's registry was read (./tools.mjs): the call must be one it takes.
          const inputs = new Map([...toolsOf(site)].filter(([, t]) => t.input).map(([name, t]) => [name, t.input]));
          const problem = inputs.has(c.functionName) ? callProblem(c, inputs) : null;
          if (problem) problems.push(`${where}, on ${site}: ${problem}`);
        }
      }
      if (c.label && labels.has(c.label)) problems.push(`${at}: the label "${c.label}" is used twice`);
      if (c.label) labels.add(c.label);
      const found = dependencies(c, flat, gone);
      if (found.problem) problems.push(`${at} ${found.problem}`);
      if (found.gone !== undefined) entry.gone = found.gone;
      entry.deps = found.deps;
      flat.push(entry);
    }
  }

  // What is published: the writes the site makes, what the template insists on, and whatever such a call takes a value from.
  const site = (f) => f.kind !== "inbox" && f.kind !== "sign-in";
  for (const f of flat) f.publish = site(f) && !f.call.refused && (f.call.expected ?? f.write);
  for (let changed = true; changed; ) {
    changed = false;
    for (const f of flat.filter((x) => x.publish || x.needed)) {
      for (const i of f.deps) {
        const dep = flat[i];
        if (!dep.needed) (dep.needed = true), (changed = true);
        if (site(dep) && !dep.call.refused && dep.call.expected !== false && !dep.publish) (dep.publish = true), (changed = true);
      }
    }
  }
  for (const f of flat) {
    if (f.call.refused && f.call.expected) problems.push(`step ${f.step + 1}, ${f.call.functionName}: an attempt the site refuses is no call every solution makes`);
    if (f.publish) f.published = publishCall(f.call, toolsOf(f.site)?.get(f.call.functionName)?.input);
  }

  const onSites = flat.filter(site);
  const made = onSites.filter((f) => !f.call.refused);
  const order = [];
  for (const f of flat) if (f.kind !== "inbox" && f.site && !order.includes(f.site)) order.push(f.site);
  const firstRefusal = flat.findIndex((f) => f.call.refused);
  const props = {
    sites: order,
    stepSites: steps.map((_, s) => [...new Set(flat.filter((f) => f.step === s && f.kind !== "inbox" && f.site).map((f) => f.site))]),
    steps: steps.length,
    reads: made.filter((f) => !f.write).length,
    writes: made.filter((f) => f.write).length,
    recovered: firstRefusal >= 0 && flat.slice(firstRefusal + 1).some((f) => f.write && !f.call.refused),
    refusals: flat.filter((f) => f.call.refused).map((f) => f.call.refused),
  };
  const reference = { calls: onSites.length, writes: made.filter((f) => f.write).reduce((n, f) => n + (ledgerWrites[f.site]?.[f.call.functionName] ?? 1), 0) };
  return { problems, calls: steps.map((_, s) => flat.filter((f) => f.step === s)), props, reference };
}

/**
 * One list of expected calls for a step that several solutions reach (a
 * `oneOf`: one solution per alternative): what they all make, an argument
 * they give alike as it is, one they give differently as any of the values
 * they give. Null when the solutions do not make the same calls in the same
 * order: no one list is then what every correct solution makes.
 */
export function mergeAlternatives(lists) {
  const [first, ...rest] = lists;
  if (rest.some((l) => l.length !== first.length || l.some((c, i) => c.functionName !== first[i].functionName))) return null;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const escape = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return first.map((c, i) => {
    const all = lists.map((l) => l[i].arguments);
    const merged = {};
    for (const key of Object.keys(c.arguments)) {
      if (!all.every((a) => key in a)) continue;
      const values = all.map((a) => a[key]);
      if (values.every((v) => same(v, values[0]))) merged[key] = values[0];
      else if (values.every((v) => typeof v === "string")) merged[key] = { $pattern: `^(?:${[...new Set(values)].map(escape).join("|")})$` };
      else merged[key] = { $any: true };
    }
    return { functionName: c.functionName, arguments: merged };
  });
}
