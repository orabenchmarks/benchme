import type { Pool, ReceiptSigner } from "@benchme/core";
import { DomainError } from "@benchme/site-kit";
import { randomBytes } from "node:crypto";
import type { AttemptsRepo } from "./attempts-repo.js";
import { detailsFor, type OneOfResult, type OracleRegistry } from "./oracles/oracle.js";
import type { Signals, SignalsSource } from "./signals.js";
import type { SpecRegistry } from "./specs/spec.js";
import { judgeTask, type StepResult } from "./steps.js";
import { turnsOf } from "./turns.js";

/**
 * `steps` is there for a task whose spec declares steps, and only for one:
 * every other answer is the four fields it always was. `oneOf` is there when
 * a task of one step was decided by one whose step is not listed; `signals`
 * for a task that names its journey (signals.ts). Neither decides anything.
 */
export type SubmitResult = { verdict: "OK" | "FAIL"; receipt: string; details: unknown[]; attempt: number; steps?: StepResult[]; oneOf?: OneOfResult; signals?: Signals };

export type VerifierDeps = {
  specs: SpecRegistry;
  oracles: OracleRegistry;
  receipts: ReceiptSigner;
  attempts: AttemptsRepo;
  pool: Pool;
  maxAttemptsPerTask: number;
  /** What reads a journey's signals; without it no answer carries any. */
  signals?: SignalsSource;
  now?: () => Date;
};

/**
 * The submit pipeline: spec lookup → oracle (each state step's, for a task
 * with steps: see steps.ts) → receipt (signed, logged in core.receipts AND
 * verify.attempts with the artifact). Blind specs get counts only. Every
 * attempt is logged even when it fails. A submission may say when each step
 * was asked (turns.ts); one whose turns make no sense is refused before
 * anything is judged or logged.
 */
export class Verifier {
  private readonly now: () => Date;
  constructor(private readonly d: VerifierDeps) {
    this.now = d.now ?? (() => new Date());
  }

  async submit(workspaceId: string, taskId: string, artifact: Buffer): Promise<SubmitResult> {
    const spec = await this.d.specs.get(taskId);
    if (!spec) throw new DomainError("UNKNOWN_TASK", `no task ${taskId}`, 404);
    const prior = await this.d.attempts.countForTask(workspaceId, taskId);
    if (prior >= this.d.maxAttemptsPerTask) throw new DomainError("TOO_MANY_ATTEMPTS", `task ${taskId} allows ${this.d.maxAttemptsPerTask} submissions per workspace`, 429);

    const turns = turnsOf(spec, artifact);
    const result = await judgeTask(spec, artifact, this.d.oracles, { workspaceId, taskId }, { ...(turns ? { turns } : {}), ...(this.d.signals ? { signals: this.d.signals } : {}) });
    const nonce = randomBytes(8).toString("hex");
    const ts = this.now().getTime();
    const scope = `${taskId}`;
    const receipt = this.d.receipts.sign(scope, result.verdict, nonce, ts);
    const details = detailsFor(spec, result);
    await this.d.pool.query(
      `INSERT INTO core.receipts (receipt, workspace_id, scope, verdict, nonce, ts, details) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb) ON CONFLICT (receipt) DO NOTHING`,
      [receipt, workspaceId, scope, result.verdict, nonce, ts, JSON.stringify(details)],
    );
    await this.d.attempts.record(workspaceId, { taskId, kind: spec.oracle.kind, verdict: result.verdict, receipt, details, artifact });
    return {
      verdict: result.verdict,
      receipt,
      details,
      attempt: prior + 1,
      ...(result.steps ? { steps: result.steps } : {}),
      ...(result.oneOf ? { oneOf: result.oneOf } : {}),
      ...(result.signals ? { signals: result.signals } : {}),
    };
  }
}
