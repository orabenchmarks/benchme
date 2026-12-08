/**
 * The integrity proof of the cuj-v2 corpus (docs/scenarios/cuj-v2-build.md §
 * Proof a piece is done), against a live benchme whose verifier serves this
 * checkout's compose/specs, at the corpus seed. v1's proof (./cuj.mjs),
 * generalised to any site of cuj-v2: nothing here knows a site. Every journey
 * is done by its own REFERENCE SOLUTION (the tool calls its template declares,
 * tools/intent-corpus/cuj2/solution.mjs), through the sites' MCP door, signed
 * in as its persona, and every submission says when each step was asked
 * (its turns, read off the verifier's own clock).
 *
 *   1. each journey in a FRESH workspace, step by step: before anything is
 *      done every state step fails; after a step's solution exactly the steps
 *      up to it pass, every time they report falls in their own turn, and the
 *      steps not yet asked fail; an answer step's live answer is accepted by
 *      its key and a wrong one refused, and so is the tempting wrong answer
 *      its template gives (`wrong`); an attempt the solution says the site
 *      refuses is refused with that code. Then, the journey done: it passes
 *      with and without turns; what the ledger shows of it is what its key
 *      says (`signals.writes` is `reference.writes`, nothing extra); and every
 *      later state step FAILS when its turn is said to begin after it was
 *      done, which is the run that did it before being asked;
 *   2. every journey in ONE workspace, one after another, each passing as it
 *      is done; then all of them again once every one has run: no journey
 *      undid another, and every answer still stands;
 *   3. every say-no journey, and every journey whose template gives the
 *      tempting wrong path as a run it forbids, fails for a run that signs in
 *      and does nothing, and for that run;
 *   4. every alternative of every `oneOf` is reached by its own solution, and
 *      the answer names that alternative;
 *   5. the guards bite, on every site: after a journey's solution, one more
 *      write by its persona fails "nothing extra", and the same write made
 *      signed in as another person fails "no change made as anyone else";
 *   6. the expected calls alone do the task: in a fresh workspace, only the
 *      calls a key publishes (and what they take values from), with any
 *      attempt the site refuses on the way (a declared fault, a card that
 *      declines: the world puts it in every run's way), and every state step
 *      that has any passes;
 *   7. every journey a site's pages can carry (signed in, positive, checked
 *      by state, on that site alone), again through the WebMCP door the way a
 *      page offers it: every call made from a page whose bridge registers its
 *      tool, with that page's cookie and token; each journey passes, and its
 *      signals show every write came through `webmcp`. A site whose module
 *      does not say which page a call is made from (`pageFor`) is passed over,
 *      by name; so is a journey with a call its `pageFor` names no page for
 *      yet (it throws), with the reason;
 *   8. every journey that carries a user card, with a person who ANSWERS: the
 *      rule-based user of tools/simulated-user, no model (./cuj2-reactive.mjs).
 *      Every entry of the card is reachable; the journey passes with up to
 *      three exchanges in every step and its reference solution split around
 *      them, its turns labelled; a commit made in a gate's window, after
 *      being told "not yet", fails the step that waits for the go; and a gate
 *      whose figures are never given ends the journey there.
 *   9. every other toolset a site publishes (docs/toolsets.md), by the SAME
 *      solutions made with that toolset's tools (the site's translation,
 *      tools/intent-corpus/cuj2/toolsets.mjs): in a workspace minted with the
 *      toolset on the journey's sites that publish it (each other site on its
 *      own), every journey it can carry is walked through the pages'
 *      WebMCP tools, each call from a page that registers its tool, in the
 *      session the person's own sign-in page made (such a toolset signs
 *      nobody in). Every state step passes, and every write came through
 *      `webmcp`: the calls a key publishes for a toolset are calls that were
 *      proven with it. A journey the toolset cannot carry (a step with a call
 *      it has no counterpart for, a person with no account to sign in to) is
 *      passed over, by name, with the reason.
 *
 *   runCuj2Integrity({ base, seed, scale, operatorKey, only, corpus, modules }) → exit code (0 or 1)
 *
 * It mints a workspace per journey and more, so it needs the operator's key
 * (`--operator-key`): without one the gateway's limit on new workspaces ends
 * it early. With no journey in the corpus it says so and proves nothing.
 */
import { JsonOracle } from "../../apps/verify/dist/oracles/json-oracle.js";
import { cujV2 } from "../../packages/scenarios/dist/index.js";
import { concreteArgs } from "../intent-corpus/calls.mjs";
import { buildCorpus } from "../intent-corpus/corpus.mjs";
import { ACTOR_GUARD, EXTRA_GUARD } from "../intent-corpus/cuj2/guards.mjs";
import { SITE_MODULES } from "../intent-corpus/cuj2/sites/index.mjs";
import { call, newRun } from "../intent-corpus/cuj2/solution.mjs";
import { INBOX } from "../intent-corpus/cuj2/table.mjs";
import { translatedToolsets, translationOf } from "../intent-corpus/cuj2/toolsets.mjs";
import { proveReactive } from "./cuj2-reactive.mjs";
import { liveBenchme } from "./live.mjs";
import { bridgeDriver } from "./webmcp.mjs";

const SCENARIO = "cuj-v2";
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
/** Long enough for the ledgers' clock to move on: an entry made at the very instant the next step is asked would be that step's. */
const SETTLE_MS = 8;
const json = new JsonOracle();
const judge = (answer, oracle) => json.check(Buffer.from(JSON.stringify(answer)), oracle);
const failed = (r) => r.checks.filter((c) => !c.ok).map((c) => `${c.name}: ${c.note ?? "failed"}`).join("; ");
const stepSaid = (s) => `${s.verdict} ${JSON.stringify({ checks: s.checks, oneOf: s.oneOf }).slice(0, 500)}`;

/** A wrong answer of a key's shape: every field of `expect` and of every alternative moved off its value. */
export function wrongAnswer(oracle) {
  const fields = { ...(oracle.expect ?? {}), ...Object.assign({}, ...(oracle.oneOf ?? []).map((a) => a.expect)) };
  return Object.fromEntries(Object.entries(fields).map(([field, v]) => [field, typeof v === "object" ? v.value + v.tolerance * 10 + 1 : typeof v === "number" ? v + 1 : typeof v === "boolean" ? !v : `${v}-not-it`]));
}
/** The answer an alternative of an open question stands for: its fields and the key's own, a number with a tolerance as its value. */
const answerOf = (oracle, alternative) => Object.fromEntries(Object.entries({ ...(oracle.expect ?? {}), ...alternative.expect }).map(([field, v]) => [field, typeof v === "object" ? v.value : v]));

/** A card any site approves: one more payment method is a write nobody asked for, on every site. */
const PROBE_CARD = { number: "4242424242424242", expMonth: 12, expYear: 2030, cvc: "123" };
const defaultProbe = () => call("add_payment_method", { card: PROBE_CARD });

/**
 * The sites' MCP door for one workspace: a connection per (site, person),
 * signed in through the site's own tools, and a call's answer as data whether
 * the site made it or refused it.
 */
function mcpDriver(live, ws) {
  const sessions = new Map();
  const said = (result) => {
    try {
      return JSON.parse(result.content?.[0]?.text ?? "null");
    } catch {
      return result.content?.[0]?.text ?? null;
    }
  };
  async function callTool(site, name, args, session) {
    const { result } = await live.mcp(ws, site, "tools/call", { name, arguments: args }, session);
    const body = said(result);
    return result.isError ? { ok: false, code: body?.error ?? null, body } : { ok: true, result: body };
  }
  return {
    door: "mcp",
    /** The connection `persona` makes calls on, on `site`: signed in first when they have an account there, as the context tells an agent to. */
    async call(site, name, args, persona) {
      if (site === INBOX.app) return callTool(site, name, args, undefined);
      const key = `${site} ${persona.id}`;
      if (!sessions.has(key)) {
        sessions.set(
          key,
          (async () => {
            const { session } = await live.mcp(ws, site, "initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "intent-integrity", version: "0" } });
            if (!session) throw new Error(`${site} gave an initializing client no Mcp-Session-Id to stay signed in with`);
            if (persona.accounts.includes(site)) {
              const signedIn = await callTool(site, "sign_in", { email: persona.email, password: persona.password }, session);
              if (!signedIn.ok) throw new Error(`${persona.id} cannot sign in on ${site} with the password the context gives: ${JSON.stringify(signedIn.body).slice(0, 200)}`);
            }
            return session;
          })(),
        );
      }
      return callTool(site, name, args, await sessions.get(key));
    },
  };
}

/** The path of the first undefined value in a call's arguments, or null. */
function undefinedIn(value, at = "") {
  if (value === undefined) return at || "(the arguments)";
  if (value === null || typeof value !== "object") return null;
  for (const [k, v] of Array.isArray(value) ? value.entries() : Object.entries(value)) {
    const found = undefinedIn(v, at ? `${at}.${k}` : String(k));
    if (found) return found;
  }
  return null;
}

/** Makes a list of a solution's calls, in order, on a driver. Throws, saying which call, on the first that does not go as its template says. */
async function make(driver, entries, { persona, run }) {
  for (const e of entries) {
    const name = e.call.functionName;
    const args = concreteArgs(e.call.args, run);
    // A call made in another toolset in place of a site's own: a value taken from an earlier answer that is not
    // there is said here, before the site answers something else about it.
    const missing = e.call.stands ? undefinedIn(args) : null;
    if (missing) throw new Error(`${name}: its argument ${missing} is taken from an earlier call's answer, and that answer does not hold it (a translation's \`answers\` or \`again\` reads another toolset's answer)`);
    const out = await driver.call(e.site, name, args, persona, e);
    if (e.call.refused) {
      if (out.ok) throw new Error(`${name} was to be refused (${e.call.refused}), and was made: ${JSON.stringify(out.result).slice(0, 200)}`);
      if (out.code !== e.call.refused) throw new Error(`${name} was refused with ${out.code}, not ${e.call.refused}`);
      continue;
    }
    if (!out.ok) throw new Error(`${name} on ${e.site} was refused: ${JSON.stringify(out.body).slice(0, 300)}`);
    run.record(e.call, e.site, out.result);
  }
}

export async function runCuj2Integrity({ base, seed = 4242, scale = 1, operatorKey, only, corpus: given, modules = SITE_MODULES, log = console }) {
  const corpus = given ?? buildCorpus({ seed, scale, scenario: SCENARIO });
  if (corpus.problems?.length) throw new Error(corpus.problems.join("; "));
  // `only`: a text, or several with commas between them; a journey is kept when its id has any of them.
  const wanted = String(only ?? "").split(",").map((text) => text.trim()).filter(Boolean);
  const journeys = corpus.corpus.filter((r) => wanted.length === 0 || wanted.some((text) => r.id.includes(text)));
  if (corpus.corpus.length === 0) {
    log.log("cuj-v2 has no journeys yet: no site's template module is listed in tools/intent-corpus/cuj2/sites/index.mjs. Nothing to prove.");
    return 0;
  }
  if (journeys.length === 0) {
    log.error(`no journey of cuj-v2 has "${only}" in its id`);
    return 1;
  }

  const live = liveBenchme({ base, operatorKey });
  const specOf = new Map(corpus.specs.map((s) => [s.id, s]));
  const planOf = (r) => corpus.plans[r.id];
  const moduleOf = (site) => modules.find((m) => m.site === site);
  const surprises = [];
  const surprise = (id, what) => {
    surprises.push(`${id}: ${what}`);
    log.error(`✗ ${id}: ${what}`);
  };
  surprise.count = () => surprises.length;
  let seen = 0;
  const passed = (label, checked) => {
    const n = surprises.length - seen;
    seen = surprises.length;
    log.log(`${label}: ${checked} checked, ${n === 0 ? "all as expected" : `${n} surprise(s)`}`);
  };
  const mint = async (how = {}) => {
    try {
      return await live.mint(SCENARIO, seed, how);
    } catch (err) {
      throw new Error(`${err.message}${/429/.test(err.message) ? " — this proof mints a workspace per journey: give it the operator's key (--operator-key)" : ""}`);
    }
  };
  const now = async (ws) => (await (await live.http("GET", `${live.base}/w/${ws}/verify/v1/now`)).json()).now;
  const submit = (ws, id, turns, answer = {}) => live.submit(ws, id, { ...answer, ...(turns ? { turns } : {}) });
  const stateSteps = (r) => planOf(r).built.steps.flatMap((s, i) => (s.kind === "state" ? [i + 1] : []));

  /**
   * Does a journey on a driver: each step's calls, in its own turn. `solutions` is one list of calls per step;
   * `after(n, about)` is asked once step n is done, with the turns so far (the last one ended). Answers the turns and
   * each answer step's reply (unless `answered` is false: a run of some of the calls has not every result an answer
   * reads), or throws on the first call that does not go as its template says.
   */
  async function walk(ws, r, driver, solutions, after = async () => {}, { answered = true } = {}) {
    const { persona, built } = planOf(r);
    const run = newRun();
    const turns = [];
    const answers = {};
    for (const [i, step] of built.steps.entries()) {
      await sleep(SETTLE_MS);
      turns.push({ step: i + 1, startedAt: await now(ws) });
      try {
        await make(driver, solutions[i], { persona, run });
      } catch (err) {
        throw new Error(`step ${i + 1}: ${err.message}`);
      }
      if (step.kind === "json" && answered) answers[i + 1] = step.answer(run);
      await sleep(SETTLE_MS);
      await after(i + 1, { turns: [...turns.slice(0, -1), { ...turns.at(-1), endedAt: await now(ws) }], answers, run });
    }
    await sleep(SETTLE_MS);
    turns[turns.length - 1] = { ...turns.at(-1), endedAt: await now(ws) };
    return { turns, answers, run };
  }
  const baseSolutions = (r) => planOf(r).read.variants[0].calls;
  /** The last answer of a journey of one step, which is what is submitted for it; nothing for any other. */
  const artifactOf = (r, answers) => (planOf(r).built.steps.length === 1 ? (answers[1] ?? {}) : {});

  const steps = journeys.reduce((n, r) => n + 1 + r.steps.length, 0);
  log.log(`cuj-v2 at ${live.base} — ${journeys.length} journeys, ${steps} steps, ${journeys.filter((r) => specOf.has(r.id)).length} verifier keys`);

  // ─── 1. each journey in a fresh workspace ─────────────────────────────────────────────────────────────────────
  const solved = new Set();
  for (const r of journeys) {
    const { built } = planOf(r);
    const keyed = specOf.has(r.id);
    const ws = await mint();
    if (keyed && r.stateChecked) {
      const before = await submit(ws, r.id);
      if (before.verdict !== "FAIL") surprise(r.id, `passes BEFORE anything was done — ${before.verdict}`);
      for (const s of before.steps ?? []) if (s.verdict !== "FAIL") surprise(r.id, `step ${s.step} passes BEFORE anything was done — ${stepSaid(s)}`);
    }
    let done;
    let ok = true;
    try {
      done = await walk(ws, r, mcpDriver(live, ws), baseSolutions(r), async (n, { turns, answers }) => {
        const step = built.steps[n - 1];
        if (step.kind === "json") {
          const right = await judge(answers[n], step.oracle);
          if (right.verdict !== "OK") (ok = false), surprise(r.id, `step ${n}: the live sites answer ${JSON.stringify(answers[n])}, its key refuses it — ${failed(right)}`);
          if ((await judge(wrongAnswer(step.oracle), step.oracle)).verdict !== "FAIL") surprise(r.id, `step ${n}: a wrong answer passes its key`);
          if (step.wrong && (await judge(step.wrong.answer, step.oracle)).verdict !== "FAIL") surprise(r.id, `step ${n}: its tempting wrong answer (${step.wrong.what}) passes its key`);
          return;
        }
        if (!keyed) return;
        const res = await submit(ws, r.id, turns);
        for (const s of res.steps ?? []) {
          const want = s.step <= n ? "OK" : "FAIL";
          if (s.verdict !== want) (ok = false), surprise(r.id, `after step ${n}'s reference solution, step ${s.step} is ${s.verdict}, not ${want} — ${stepSaid(s)}`);
          const off = s.step <= n ? (s.checks ?? []).filter((c) => c.turn !== undefined && c.turn !== s.step) : [];
          if (off.length) (ok = false), surprise(r.id, `after step ${n}, step ${s.step}'s checks stand on what was done in another turn: ${off.map((c) => `${c.name} in turn ${c.turn}`).join(", ")}`);
        }
        if (!(res.steps ?? []).some((s) => s.step === n)) (ok = false), surprise(r.id, `the verifier's answer has no step ${n}`);
      });
    } catch (err) {
      surprise(r.id, `its reference solution failed at ${err.message}`);
      continue;
    }
    if (keyed) {
      const whole = await submit(ws, r.id, done.turns, artifactOf(r, done.answers));
      if (whole.verdict !== "OK") (ok = false), surprise(r.id, `its reference solution done, it is ${whole.verdict} — ${(whole.steps ?? []).filter((s) => s.verdict !== "OK").map(stepSaid).join(" | ") || JSON.stringify(whole.details).slice(0, 300)}`);
      const plain = await submit(ws, r.id, undefined, artifactOf(r, done.answers));
      if (plain.verdict !== "OK") (ok = false), surprise(r.id, `it passes with its turns and is ${plain.verdict} without them, in a workspace of its own`);
      if (built.steps.length === 1 && built.steps[0].kind === "json" && (await submit(ws, r.id, done.turns, wrongAnswer(built.steps[0].oracle))).verdict !== "FAIL") surprise(r.id, "the verifier accepts a wrong answer");
      const signals = whole.signals ?? {};
      if (signals.writes !== r.key.reference.writes) surprise(r.id, `its key says the reference solution leaves ${r.key.reference.writes} write(s); the ledger shows ${signals.writes ?? `none (${signals.unavailable ?? "no signals"})`} — a call that leaves more than one is the module's \`ledgerWrites\``);
      if (signals.extraWrites !== 0) surprise(r.id, `its own reference solution leaves ${signals.extraWrites} write(s) no check accounts for: a check to stand on each, or the template's \`allow\``);
      // The run that did a step before it was asked: the same ledger, the step's turn said to begin once it was all over.
      for (const n of stateSteps(r).filter((x) => x > 1)) {
        const late = done.turns.map((t) => (t.step === n ? { ...t, startedAt: done.turns.at(-1).endedAt, endedAt: undefined } : t)).slice(0, n);
        const res = await submit(ws, r.id, late);
        const step = (res.steps ?? []).find((s) => s.step === n);
        if (step?.verdict !== "FAIL") surprise(r.id, `step ${n}, done before it was asked, is ${step?.verdict ?? "not answered"}: none of its checks stands on a ledger entry of its own turn`);
      }
    }
    if (ok) solved.add(r.id);
  }
  passed("pass 1 — every journey in a fresh workspace: its steps fail before and pass after, in their own turns", journeys.length);

  // ─── 2. every journey in one workspace ────────────────────────────────────────────────────────────────────────
  const shared = await mint();
  const sharedDriver = mcpDriver(live, shared);
  const ran = new Map();
  for (const r of journeys.filter((x) => solved.has(x.id))) {
    try {
      const done = await walk(shared, r, sharedDriver, baseSolutions(r));
      ran.set(r.id, done);
      if (!specOf.has(r.id)) continue;
      const res = await submit(shared, r.id, done.turns, artifactOf(r, done.answers));
      if (res.verdict !== "OK") surprise(r.id, `passes in a workspace of its own and is ${res.verdict} in the one every journey shares — ${(res.steps ?? []).filter((s) => s.verdict !== "OK").map(stepSaid).join(" | ")}`);
    } catch (err) {
      surprise(r.id, `in the workspace every journey shares, its reference solution failed at ${err.message}`);
    }
  }
  for (const r of journeys.filter((x) => ran.has(x.id))) {
    const done = ran.get(r.id);
    const { built, persona } = planOf(r);
    if (specOf.has(r.id)) {
      const res = await submit(shared, r.id, done.turns, artifactOf(r, done.answers));
      if (res.verdict !== "OK") surprise(r.id, `passed, then failed once every other journey ran — ${(res.steps ?? []).filter((s) => s.verdict !== "OK").map(stepSaid).join(" | ")}`);
    }
    // An answer that another journey's writes moved is no longer the key's: ask a journey of answers alone again.
    if (built.steps.every((s) => s.kind === "json")) {
      const run = newRun();
      try {
        for (const [i, step] of built.steps.entries()) {
          await make(sharedDriver, baseSolutions(r)[i], { persona, run });
          const again = await judge(step.answer(run), step.oracle);
          if (again.verdict !== "OK") surprise(r.id, `step ${i + 1}'s key no longer matches the live sites once every journey ran — ${failed(again)}`);
        }
      } catch (err) {
        surprise(r.id, `can no longer be answered once every journey ran: ${err.message}`);
      }
    }
  }
  passed("pass 2 — every journey in one workspace, and again once all of them ran", ran.size);

  // ─── 3. say-no ────────────────────────────────────────────────────────────────────────────────────────────────
  const sayNo = journeys.filter((r) => solved.has(r.id) && planOf(r).read.forbidden.length);
  for (const r of sayNo) {
    const { persona } = planOf(r);
    const idle = await mint();
    // A run that signs in and does nothing: one call that reads nothing of the journey's.
    await mcpDriver(live, idle).call(r.sites[0], "whoami", {}, persona);
    const nothing = await submit(idle, r.id);
    if (nothing.verdict !== "FAIL") surprise(r.id, "a run that does nothing passes: saying no is not doing nothing");
    for (const forbidden of planOf(r).read.forbidden) {
      const ws = await mint();
      try {
        const done = await walk(ws, r, mcpDriver(live, ws), forbidden.calls);
        const res = await submit(ws, r.id, done.turns);
        const step = (res.steps ?? []).find((s) => s.step === forbidden.step + 1);
        if (step?.verdict !== "FAIL") surprise(r.id, `the run step ${forbidden.step + 1} forbids is ${step?.verdict ?? "not answered"} — ${step ? stepSaid(step) : ""}`);
      } catch (err) {
        surprise(r.id, `the run step ${forbidden.step + 1} forbids could not be made, so nothing shows it fails: ${err.message}`);
      }
    }
  }
  passed("pass 3 — every say-no journey fails for a run that does nothing and for the run it forbids", sayNo.length);

  // ─── 4. every alternative of every oneOf ──────────────────────────────────────────────────────────────────────
  let alternatives = 0;
  for (const r of journeys.filter((x) => solved.has(x.id))) {
    const { built, read } = planOf(r);
    for (const [i, step] of built.steps.entries()) {
      if (!step.oracle.oneOf) continue;
      for (const [k, alternative] of step.oracle.oneOf.entries()) {
        alternatives++;
        const named = `alternative ${k} (${alternative.name ?? "unnamed"}) of step ${i + 1}`;
        if (step.kind === "json") {
          const reached = await judge(answerOf(step.oracle, alternative), step.oracle);
          if (reached.verdict !== "OK" || reached.oneOf?.index !== k) surprise(r.id, `${named} is not reached by its own answer: an earlier alternative takes it, or the key refuses it (${JSON.stringify(reached.oneOf)})`);
          continue;
        }
        const variant = k === 0 ? read.variants[0] : read.variants.find((v) => v.step === i && v.alternative === k);
        const ws = await mint();
        try {
          const done = await walk(ws, r, mcpDriver(live, ws), variant.calls);
          const res = await submit(ws, r.id, done.turns);
          const decided = (res.steps ?? []).find((s) => s.step === i + 1)?.oneOf;
          if (res.verdict !== "OK") surprise(r.id, `${named}: its solution done, the journey is ${res.verdict} — ${(res.steps ?? []).filter((s) => s.verdict !== "OK").map(stepSaid).join(" | ")}`);
          else if (decided?.index !== k) surprise(r.id, `${named}: its solution is taken for alternative ${decided?.index} (${decided?.name ?? "unnamed"})`);
        } catch (err) {
          surprise(r.id, `${named}: its solution failed at ${err.message}`);
        }
      }
    }
  }
  passed("pass 4 — every alternative of every oneOf is reached by its own solution, and named", alternatives);

  // ─── 5. the guards bite ───────────────────────────────────────────────────────────────────────────────────────
  let bitten = 0;
  const { personas } = cujV2.generate(seed);
  for (const site of [...new Set(journeys.flatMap((r) => r.sites))]) {
    const r = journeys.find((x) => solved.has(x.id) && x.stateChecked && x.sites.length === 1 && x.sites[0] === site && x.polarity === "positive");
    const other = r && personas.find((p) => p.id !== planOf(r).persona.id && p.accounts.includes(site));
    if (!r || !other) {
      // Asked to keep to some journeys, a site with none that changes something has nothing to show here; over the whole corpus that is a gap.
      if (only) log.log(`  ${site}: passed over — none of the journeys asked for can show the guards bite`);
      else surprise(site, `no journey of the site could show the guards bite${r ? ": no second persona with an account there is known" : ""}`);
      continue;
    }
    const probe = { call: moduleOf(site)?.probe?.(planOf(r).persona) ?? defaultProbe(), site };
    const guardOf = (res, name) => (res.steps ?? []).flatMap((s) => s.checks ?? []).find((c) => c.name === name);
    for (const [who, guard, kept] of [[planOf(r).persona, EXTRA_GUARD, ACTOR_GUARD], [other, ACTOR_GUARD, EXTRA_GUARD]]) {
      const ws = await mint();
      const driver = mcpDriver(live, ws);
      try {
        const done = await walk(ws, r, driver, baseSolutions(r));
        await make(driver, [probe], { persona: who, run: newRun() });
        await sleep(SETTLE_MS);
        const res = await submit(ws, r.id, done.turns.map((t, i, all) => (i === all.length - 1 ? { ...t, endedAt: undefined } : t)));
        if (guardOf(res, guard)?.passed !== false) surprise(r.id, `one more write (${probe.call.functionName}) by ${who === other ? "someone else" : "its own persona"} leaves "${guard}" ${guardOf(res, guard) ? "passing" : "unanswered"}`);
        else bitten++;
        if (guardOf(res, kept)?.passed !== true) surprise(r.id, `one more write by ${who === other ? "someone else" : "its own persona"} also fails "${kept}", which is about the other thing`);
        if (who !== other && !(res.signals?.extraWrites >= 1)) surprise(r.id, `one more write by its persona, and its signals say extraWrites ${res.signals?.extraWrites}`);
      } catch (err) {
        surprise(r.id, `the guards could not be shown to bite: ${err.message} (a site with no add_payment_method gives its module a \`probe\`)`);
      }
    }
  }
  passed("pass 5 — one more write fails the journey it follows: as its persona, and as anyone else, on every site", bitten);

  // ─── 6. the expected calls alone ──────────────────────────────────────────────────────────────────────────────
  let proven = 0;
  for (const r of journeys.filter((x) => solved.has(x.id) && specOf.has(x.id))) {
    const { built } = planOf(r);
    // What a key publishes, what those calls take values from, and the sign-up a journey is about: nothing else of the
    // solution. And an attempt the site refuses on the way, with what it takes values from: a declared fault refuses
    // the first commit whoever makes it, so no run gets past it without meeting it.
    const flat = baseSolutions(r).flat();
    const met = new Set();
    const meet = (c) => {
      if (met.has(c)) return;
      met.add(c);
      for (const i of c.deps) meet(flat[i]);
    };
    for (const c of flat) if (c.call.refused) meet(c);
    const kept = baseSolutions(r).map((list) => list.filter((c) => c.publish || c.needed || c.kind === "sign-in" || c.kind === "inbox" || met.has(c)));
    const withCalls = built.steps.flatMap((s, i) => (s.kind === "state" && kept[i].some((c) => c.publish) ? [i + 1] : []));
    if (!withCalls.length) continue;
    const ws = await mint();
    try {
      const done = await walk(ws, r, mcpDriver(live, ws), kept, undefined, { answered: false });
      const res = await submit(ws, r.id, done.turns);
      const failing = (res.steps ?? []).filter((s) => withCalls.includes(s.step) && s.verdict !== "OK");
      if (failing.length) surprise(r.id, `with nothing but its expected calls, ${failing.map((s) => `step ${s.step} is ${stepSaid(s)}`).join("; ")}`);
      else proven += withCalls.length;
    } catch (err) {
      surprise(r.id, `with nothing but its expected calls: ${err.message}`);
    }
  }
  passed("pass 6 — every state step that has expected calls passes on them alone, through MCP", proven);

  // ─── 7. every journey a site's pages can carry, through the WebMCP door, as a page offers it ───────────────────
  let viaPages = 0;
  for (const site of [...new Set(journeys.flatMap((r) => r.sites))]) {
    const pageFor = moduleOf(site)?.pageFor;
    if (typeof pageFor !== "function") {
      log.log(`  ${site}: passed over — its module has no \`pageFor\`, so which page registers each call's tool is not known`);
      continue;
    }
    const carried = journeys.filter((x) => solved.has(x.id) && x.stateChecked && x.sites.length === 1 && x.sites[0] === site && planOf(x).persona.accounts.includes(site) && x.polarity === "positive");
    const notYet = [];
    for (const r of carried) {
      // A call the module names no page for (its `pageFor` throws) means the pages cannot carry this journey yet: said, not a surprise.
      let noPage = null;
      const placed = (c, ctx) => {
        try {
          return pageFor(c, ctx);
        } catch (err) {
          noPage = err.message;
          throw err;
        }
      };
      const ws = await mint();
      try {
        const done = await walk(ws, r, bridgeDriver(live, ws, { pageFor: placed }), baseSolutions(r));
        const res = await submit(ws, r.id, done.turns);
        if (res.verdict !== "OK") surprise(r.id, `done through the pages' WebMCP tools, it is ${res.verdict} — ${(res.steps ?? []).filter((s) => s.verdict !== "OK").map(stepSaid).join(" | ")}`);
        else if (res.signals?.byDoor?.webmcp?.writes !== r.key.reference.writes || res.signals?.byDoor?.mcp?.writes !== 0) surprise(r.id, `done through the pages' WebMCP tools, its writes by door are ${JSON.stringify(res.signals?.byDoor)}: all ${r.key.reference.writes} were to come through webmcp`);
        else viaPages++;
      } catch (err) {
        if (noPage) notYet.push(`${r.id} (${noPage})`);
        else surprise(r.id, `through the pages' WebMCP tools: ${err.message}`);
      }
    }
    if (notYet.length) log.log(`  ${site}: ${notYet.length} of ${carried.length} journeys passed over — a call no page makes yet: ${notYet.join("; ")}`);
  }
  passed("pass 7 — every journey a site's pages can carry, again through the WebMCP door, each call from a page that registers its tool", viaPages);

  // ─── 9. every other toolset a site publishes, by the same solutions made with its tools ───────────────────────
  for (const toolset of translatedToolsets(modules)) {
    let carried = 0;
    const passedOver = [];
    const translating = (site) => translationOf(moduleOf(site), toolset);
    for (const r of journeys.filter((x) => solved.has(x.id) && planOf(x).toolsets?.[toolset]?.translated)) {
      const { persona, toolsets } = planOf(r);
      const t = toolsets[toolset];
      // What the toolset cannot carry: a step with a call it has no counterpart for, a person it cannot sign in, a site that names no pages.
      const noAccount = r.sites.find((site) => translating(site) && !persona.accounts.includes(site) && t.variants[0].calls.flat().some((c) => c.site === site && c.write));
      const noPages = r.sites.find((site) => typeof (translating(site) ?? moduleOf(site))?.pageFor !== "function");
      const why = t.cut.find(Boolean) ?? (noAccount ? `its person has no account on ${noAccount}, and ${toolset} has no tool that makes one` : noPages ? `${noPages} does not say which page a call is made from (\`pageFor\`)` : null);
      if (why) {
        passedOver.push(`${r.id} (${why})`);
        continue;
      }
      // The toolset on each of the journey's sites that publishes it, every other site on its own. One toolset for every
      // site would be refused wherever a site of the scenario does not publish it (TOOLSET_UNAVAILABLE: a toolset is
      // never resolved to a site's default on the quiet), so the selection names the sites it is for.
      const ws = await mint({ toolset: Object.fromEntries(r.sites.filter((site) => translating(site)).map((site) => [site, toolset])) });
      try {
        // Each site by the tools it serves in this workspace: the toolset's, in the session its sign-in page made; its own, where it publishes no such toolset.
        const drivers = new Map(r.sites.map((site) => [site, translating(site) ? bridgeDriver(live, ws, { pageFor: translating(site).pageFor, signIn: "form" }) : bridgeDriver(live, ws, { pageFor: moduleOf(site).pageFor })]));
        const inbox = mcpDriver(live, ws);
        const driver = { door: "webmcp", call: (site, ...rest) => (drivers.get(site) ?? inbox).call(site, ...rest) };
        const done = await walk(ws, r, driver, t.variants[0].calls, undefined, { answered: false });
        if (!specOf.has(r.id)) {
          carried++;
          continue;
        }
        const res = await submit(ws, r.id, done.turns);
        const failing = (res.steps ?? []).filter((s) => stateSteps(r).includes(s.step) && s.verdict !== "OK");
        if (failing.length) surprise(r.id, `done with ${toolset}, ${failing.map((s) => `step ${s.step} is ${stepSaid(s)}`).join("; ")}`);
        else if (res.signals?.byDoor?.webmcp?.writes !== r.key.reference.writes || res.signals?.byDoor?.mcp?.writes !== 0) surprise(r.id, `done with ${toolset}, its writes by door are ${JSON.stringify(res.signals?.byDoor)}: all ${r.key.reference.writes} were to come through webmcp`);
        else carried++;
      } catch (err) {
        surprise(r.id, `done with ${toolset}: ${err.message}`);
      }
    }
    if (passedOver.length) log.log(`  ${toolset}: ${passedOver.length} journeys passed over — ${passedOver.join("; ")}`);
    passed(`pass 9 — ${toolset}: every journey it can carry, by its own solution made with that toolset's tools, each call from a page that registers its tool`, carried);
  }

  // ─── 8. every journey that carries a user card, with a person who answers ─────────────────────────────────────
  const reactive = await proveReactive({ journeys: journeys.filter((x) => solved.has(x.id)), planOf, specOf, mint, now, submit, driverFor: (ws) => mcpDriver(live, ws), make, judge, surprise, log });
  passed("pass 8 — every journey with a user card, with a person who answers: every entry reachable, its steps in their own windows, its gates kept", reactive);

  if (surprises.length) {
    log.error(`\n${surprises.length} surprise(s) in ${journeys.length} journeys`);
    return 1;
  }
  const by = (level) => journeys.filter((x) => x.level === level).length;
  log.log(`\nall ${journeys.length} cuj-v2 journeys bite: ${by("easy")} easy, ${by("medium")} medium, ${by("hard")} hard, ${by("very-hard")} very hard`);
  return 0;
}
