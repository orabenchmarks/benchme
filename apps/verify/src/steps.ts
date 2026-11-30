import type { Verdict } from "@benchme/core";
import { DomainError } from "@benchme/site-kit";
import { oneOfFor, type CheckResult, type OneOfResult, type OracleContext, type OracleRegistry, type OracleResult } from "./oracles/oracle.js";
import type { Signals, SignalsSource } from "./signals.js";
import { stepOracles, type TaskSpec } from "./specs/spec.js";
import type { TurnWindows } from "./turns.js";

/**
 * One check of a step, as the answer names it: `at` is when what satisfied it
 * happened, when something did, and `turn` the step whose turn that time
 * falls in, when the submission said when each step was asked.
 */
export type StepCheck = { name: string; passed: boolean; at?: string; turn?: number };
/**
 * One state step's result. `step` counts from 1, the task's own prompt. A
 * blind task's steps carry counts where the others carry their checks' names.
 * A step with a `oneOf` says how it was decided: `checks` then lists the
 * deciding alternative's checks before the step's own, or only the step's own
 * when no alternative passed.
 */
export type StepResult = ({ step: number; verdict: Verdict; checks: StepCheck[] } | { step: number; verdict: Verdict; passed: number; failed: number }) & { oneOf?: OneOfResult };

/**
 * What a submission came to: the verdict, every check that was judged (for
 * the receipt's details), for a task that declares steps each state step's
 * result, for a task of one step with a `oneOf` how that was decided, and for
 * a journey its signals.
 */
export type Judged = { verdict: Verdict; checks: CheckResult[]; steps?: StepResult[]; oneOf?: OneOfResult; signals?: Signals };

/** What a submission may bring besides its artifact, and what reads its signals. */
export type JudgeOptions = { turns?: TurnWindows; signals?: SignalsSource };

const stepResult = (spec: TaskSpec, step: number, result: OracleResult): StepResult => {
  const oneOf = result.oneOf ? { oneOf: oneOfFor(spec, result.oneOf) } : {};
  if (spec.blind) {
    const failed = result.checks.filter((c) => !c.ok).length;
    return { step, verdict: result.verdict, passed: result.checks.length - failed, failed, ...oneOf };
  }
  // When no alternative passed, each one's failures are under `oneOf`; `checks` keeps to what the step itself asked.
  const listed = result.oneOf?.index === null ? result.checks.filter((c) => c.alternative === undefined) : result.checks;
  return { step, verdict: result.verdict, checks: listed.map((c) => ({ name: c.name, passed: c.ok, ...(c.at ? { at: c.at } : {}), ...(c.turn !== undefined ? { turn: c.turn } : {}) })), ...oneOf };
};

/** A step the turns do not list was never asked: whatever the sites hold, nobody did it on being asked to. */
const neverAsked = (step: number, turns: TurnWindows): CheckResult => ({ name: `step ${step} was asked`, ok: false, note: `turns lists ${turns.asked} ${turns.asked === 1 ? "step" : "steps"}: step ${step} was never asked` });

/**
 * Judges one submission against a task's spec.
 *
 * A spec that declares no `steps` is judged as it always was: its one oracle,
 * over the artifact.
 *
 * A spec that declares `steps` is answered step by step. Its STATE steps are
 * checked, in order, each standing on the ones before, and each is listed
 * with its checks. A step whose oracle is `json` is not listed: its answer is
 * a reply, which whoever holds the conversation grades against the key. The
 * verifier judges a json oracle only where it always did, on a task of one
 * step, whose reply is the artifact. So the verdict of a task of several
 * steps is OK only when every state step is OK, and such a task with no state
 * step at all has nothing here to verify and is refused.
 *
 * With `turns` (turns.ts), every state step is judged inside its own turn,
 * and one that was never asked fails. A spec that names its `journey` is
 * answered with its signals too, which decide nothing.
 */
export async function judgeTask(spec: TaskSpec, artifact: Buffer, oracles: OracleRegistry, ctx: OracleContext, options: JudgeOptions = {}): Promise<Judged> {
  const plan = stepOracles(spec);
  if (spec.steps !== undefined && plan.length > 1 && !plan.some((oracle) => oracle.kind === "state")) {
    throw new DomainError("NO_STATE_STEP", `every step of task ${spec.id} is answered in a reply: there is no state for the verifier to check; grade the replies against the key`, 422);
  }
  // One submission for every step: the state oracle reads each ledger once, and a later step's check may come `after` an earlier step's.
  // A task of one step shares nothing, unless its turns or its signals need the same reading of the ledgers.
  const shared = plan.length > 1 || options.turns !== undefined || spec.journey !== undefined;
  const run: OracleContext = { ...ctx, ...(shared ? { submission: {} } : {}), ...(options.turns ? { turns: options.turns } : {}) };
  const judged = spec.steps === undefined || plan.length === 1 ? await judgeOne(spec, artifact, oracles, run) : await judgeSteps(spec, artifact, oracles, run);
  if (!spec.journey || !options.signals) return judged;
  return { ...judged, signals: await options.signals.signalsOf(run, spec.journey, spec.reference) };
}

/** A task of one step: its one oracle, over the artifact. Declared with (empty) `steps`, a state step's result is listed too. */
async function judgeOne(spec: TaskSpec, artifact: Buffer, oracles: OracleRegistry, run: OracleContext): Promise<Judged> {
  const result = await oracles.for(spec).check(artifact, spec.oracle, { ...run, step: 1 });
  if (spec.steps === undefined) return { verdict: result.verdict, checks: result.checks, ...(result.oneOf ? { oneOf: oneOfFor(spec, result.oneOf) } : {}) };
  if (spec.oracle.kind === "state") return { verdict: result.verdict, checks: result.checks, steps: [stepResult(spec, 1, result)] };
  // An answer's step is not listed, so how its `oneOf` was decided is said beside the verdict.
  return { verdict: result.verdict, checks: result.checks, steps: [], ...(result.oneOf ? { oneOf: oneOfFor(spec, result.oneOf) } : {}) };
}

async function judgeSteps(spec: TaskSpec, artifact: Buffer, oracles: OracleRegistry, run: OracleContext): Promise<Judged> {
  const steps: StepResult[] = [];
  const checks: CheckResult[] = [];
  let verdict: Verdict = "OK";
  for (const [i, oracle] of stepOracles(spec).entries()) {
    if (oracle.kind !== "state") continue;
    const step = i + 1;
    const checked = await oracles.forKind(oracle.kind).check(artifact, oracle, { ...run, step });
    const result: OracleResult = run.turns && step > run.turns.asked ? { ...checked, verdict: "FAIL", checks: [neverAsked(step, run.turns), ...checked.checks] } : checked;
    steps.push(stepResult(spec, step, result));
    checks.push(...result.checks);
    if (result.verdict !== "OK") verdict = "FAIL";
  }
  return { verdict, checks, steps };
}
