import type { LedgerEntry } from "@benchme/site-kit";
import type { z } from "zod";
import type { stateSpec } from "../specs/spec.js";
import type { TurnWindows } from "../turns.js";
import { verdictOf, type CheckResult, type OneOfResult, type Oracle, type OracleContext, type OracleResult } from "./oracle.js";
import { AbsentCheck } from "./state/absent-check.js";
import { StateCheckRegistry, type CheckEnv, type CheckOutcome } from "./state/check.js";
import { LedgerCheck } from "./state/ledger-check.js";
import { ledgerSnapshot } from "./state/ledger.js";
import { RowCheck } from "./state/row-check.js";
import { UnchangedCheck } from "./state/unchanged-check.js";
import type { WorkspaceStateReader } from "./state-reader.js";

type Spec = z.infer<typeof stateSpec>;
type Alternative = NonNullable<Spec["oneOf"]>[number];

/** Every kind of check a state spec may name (specs/spec.ts has the schema of each). */
export const defaultStateChecks = (): StateCheckRegistry => new StateCheckRegistry().register(new RowCheck()).register(new AbsentCheck()).register(new LedgerCheck()).register(new UnchangedCheck());

/** What a submission's checks read and found, for whoever reports on the run besides (signals.ts): the ledgers as the checks saw them, and every check that counted. */
export interface SubmissionEvidence {
  evidenceOf(ctx: OracleContext): { ledger(app: string): Promise<LedgerEntry[]>; outcomes: readonly CheckOutcome[] };
}

/** One submission's checks so far, and the ledgers they read. */
type Run = { ledger: CheckEnv["ledger"]; done: CheckOutcome[] };

/**
 * A ledger as a run sees it. When the submission said when the run was
 * (turns.ts), an entry outside it is not the run's and is left out for every
 * check alike; otherwise the whole ledger is the run's, as it always was.
 */
const within = (turns: TurnWindows | undefined, ledger: CheckEnv["ledger"]): CheckEnv["ledger"] => (turns ? async (app) => (await ledger(app)).filter((e) => turns.inRun(e.at)) : ledger);

/**
 * Checks what actually happened in a workspace's apps — the submitted
 * artifact is ignored entirely. The evidence is the END STATE (an order
 * shipped, a ticket resolved), read live through each app's own REST API, and
 * the sites' change ledgers (what was read, written and refused, by whom,
 * through which door, when), both via the injected WorkspaceStateReader. Each
 * check is run by its own kind (oracles/state/); they run in order, so one
 * may stand on an earlier one. Asked for several steps of one submission
 * (`ctx.submission`), it carries the checks already run and the ledgers
 * already read from step to step.
 *
 * A step's `oneOf` is decided first: its alternatives are tried in the key's
 * order, each on its own (a check of one never leans on another's), and the
 * first whose checks all pass decides. Only that one's checks count from then
 * on. The step's `checks` run after it and must pass too.
 */
export class StateOracle implements Oracle<Spec>, SubmissionEvidence {
  readonly kind = "state" as const;
  private readonly carried = new WeakMap<object, Run>();

  constructor(
    private readonly reader: WorkspaceStateReader,
    private readonly checks: StateCheckRegistry = defaultStateChecks(),
  ) {}

  async check(_artifact: Buffer, spec: Spec, ctx: OracleContext): Promise<OracleResult> {
    const run = this.runOf(ctx);
    const results: CheckResult[] = [];
    let oneOf: OneOfResult | undefined;
    if (spec.oneOf) {
      const decided = await this.decide(spec.oneOf, run, ctx);
      oneOf = decided.oneOf;
      run.done.push(...decided.counted);
      results.push(...decided.shown.map(({ outcome, alternative }) => ({ ...this.resultOf(outcome, ctx), alternative })));
    }
    for (const c of spec.checks) {
      const outcome = await this.checks.run(c, this.envOf(run, run.done, ctx));
      run.done.push(outcome);
      results.push(this.resultOf(outcome, ctx));
    }
    return { verdict: verdictOf(results), checks: results, ...(oneOf ? { oneOf } : {}) };
  }

  evidenceOf(ctx: OracleContext): { ledger(app: string): Promise<LedgerEntry[]>; outcomes: readonly CheckOutcome[] } {
    const run = this.runOf(ctx);
    return { ledger: run.ledger, outcomes: run.done };
  }

  /**
   * The first alternative whose checks all pass. `counted` are its checks'
   * outcomes, which later checks may stand on; `shown` is what the answer
   * lists: the deciding alternative's checks, or every failing check of
   * every alternative when none passed.
   */
  private async decide(alternatives: readonly Alternative[], run: Run, ctx: OracleContext): Promise<{ oneOf: OneOfResult; counted: CheckOutcome[]; shown: { outcome: CheckOutcome; alternative: number }[] }> {
    const failures: { index: number; name?: string; outcomes: CheckOutcome[] }[] = [];
    for (const [index, alternative] of alternatives.entries()) {
      const own: CheckOutcome[] = [];
      for (const c of alternative.checks) own.push(await this.checks.run(c, this.envOf(run, [...run.done, ...own], ctx)));
      const named = alternative.name !== undefined ? { name: alternative.name } : {};
      if (own.every((o) => o.ok)) return { oneOf: { index, ...named }, counted: own, shown: own.map((outcome) => ({ outcome, alternative: index })) };
      failures.push({ index, ...named, outcomes: own.filter((o) => !o.ok) });
    }
    return {
      oneOf: { index: null, alternatives: failures.map(({ outcomes, ...which }) => ({ ...which, failed: outcomes.map((o) => o.name) })) },
      counted: [],
      shown: failures.flatMap((f) => f.outcomes.map((outcome) => ({ outcome, alternative: f.index }))),
    };
  }

  /** What one check works with: the run's ledgers, the checks that count so far (`counted`), and its own step's turn. */
  private envOf(run: Run, counted: readonly CheckOutcome[], ctx: OracleContext): CheckEnv {
    const { turns, step } = ctx;
    return {
      workspaceId: ctx.workspaceId,
      reader: this.reader,
      ledger: run.ledger,
      earlier: (name) => counted.find((c) => c.name === name),
      ran: () => counted,
      ...(turns && step !== undefined ? { turn: { step, holds: (at: string) => turns.inTurn(step, at) } } : {}),
    };
  }

  /** A check's outcome as the answer gives it: the time of the entry it stood on, and the turn that time falls in when the turns are known. */
  private resultOf({ entry, extra: _extra, ...result }: CheckOutcome, ctx: OracleContext): CheckResult {
    if (!entry) return result;
    const turn = ctx.turns?.stepAt(entry.at);
    return { ...result, at: entry.at, ...(turn ? { turn } : {}) };
  }

  /** What a submission's checks share: one reading of each ledger, and the checks run so far. A call that is no step of a submission gets its own. */
  private runOf(ctx: OracleContext): Run {
    const carried = ctx.submission && this.carried.get(ctx.submission);
    if (carried) return carried;
    const run: Run = { done: [], ledger: within(ctx.turns, ledgerSnapshot(this.reader, ctx.workspaceId)) };
    if (ctx.submission) this.carried.set(ctx.submission, run);
    return run;
  }
}
