import { DomainError } from "@benchme/site-kit";
import { z } from "zod";
import { stepOracles, type TaskSpec } from "./specs/spec.js";

/**
 * When each step of a run was asked, as whoever held the conversation says:
 * a submission may carry it (`{ "turns": [{ "step": 1, "startedAt": "…" }] }`),
 * and the verifier then places what the ledgers hold on the turns itself.
 *
 * THE RULE (docs/scenarios/cuj-v2-build.md § The verifier):
 *
 * - Turns list the steps that were asked, from step 1, in order, none left
 *   out: steps 1 to k of the task's N. A step past k was never asked.
 * - Step n's TURN is from its `startedAt` up to, not including, step n + 1's.
 *   The last listed turn runs to its own `endedAt`, or with none has no end.
 * - The RUN is from step 1's `startedAt` to the end of the last turn. A ledger
 *   entry outside the run is not the run's: no check stands on it, no
 *   `unchanged` counts it, no signal counts it.
 * - A `ledger` check of step n stands only on entries inside step n's turn.
 * - A check that reads rows passes or fails on the rows, as ever; when it
 *   reports a time (`at`), it also reports the turn that time falls in.
 *
 * `endedAt` closes the run on the last turn and is otherwise only checked for
 * sense: between two turns, the next one's start is what ends the first.
 *
 * LABELLED TURNS. A conversation may hold more messages than the task has
 * steps: the person answers a question, confirms, or says "carry on", and the
 * agent works again each time. A turn may therefore say what opened it
 * (`kind`). A turn with no `kind`, or `"kind": "beat"`, is the one in which
 * its step's prompt was said: it OPENS that step, as every turn above does.
 * Any other kind (`TURN_KINDS`) is an exchange inside the step whose prompt
 * was said last, and opens nothing. So step n's turn, its WINDOW, runs from
 * the turn that said its prompt up to the turn that says step n + 1's, every
 * exchange in between included; what was written while the person's question
 * was being answered is that step's. The rule above is then read over the
 * turns that open a step, and the run ends with the last turn listed,
 * whatever its kind.
 */
const instant = z.string().datetime({ offset: true });
/**
 * What opens a turn: a step's own prompt (`beat`), or what the person says in
 * between (an `answer`, a `confirm`, a `nudge`). A registry of one fact per
 * kind: whether it opens a step. A kind added here is a kind accepted.
 */
export const TURN_KINDS = { beat: { opensStep: true }, answer: { opensStep: false }, confirm: { opensStep: false }, nudge: { opensStep: false } } as const;
type TurnKind = keyof typeof TURN_KINDS;
const KIND_NAMES = Object.keys(TURN_KINDS) as [TurnKind, ...TurnKind[]];
/** More turns than any conversation holds: a bound on the list, never a rule about a run. */
export const MAX_TURNS = 256;
const turnSchema = z.object({ step: z.number().int().min(1), kind: z.enum(KIND_NAMES).optional(), startedAt: instant, endedAt: instant.optional() }).strict();
const turnsSchema = z.array(turnSchema).min(1);

/** A stretch of time, in milliseconds: from `from` up to, not including, `to`. */
export type Window = { from: number; to: number };
const holds = (w: Window, at: string | number): boolean => {
  const t = typeof at === "number" ? at : Date.parse(at);
  return t >= w.from && t < w.to;
};

/** A window nothing falls in: the turn of a step that was never asked. */
const NEVER: Window = { from: Number.POSITIVE_INFINITY, to: Number.POSITIVE_INFINITY };

const bad = (message: string) => new DomainError("BAD_TURNS", message, 400);

export class TurnWindows {
  private constructor(private readonly windows: readonly Window[]) {}

  /**
   * The turns of a submission for a task of `steps` steps, or a 400
   * `BAD_TURNS` saying what is wrong with them: a misplaced clock must not be
   * taken for a run that did things at the wrong time.
   */
  static of(input: unknown, steps: number): TurnWindows {
    const parsed = turnsSchema.safeParse(input);
    if (!parsed.success) throw bad(`turns is a list of { step, startedAt, endedAt? } with ISO 8601 times: ${parsed.error.issues[0]?.path.join(".") ?? ""} ${parsed.error.issues[0]?.message ?? ""}`.trim());
    const turns = parsed.data;
    const opens = (turn: (typeof turns)[number]) => TURN_KINDS[turn.kind ?? "beat"].opensStep;
    const asked = turns.filter(opens).length;
    if (asked > steps) throw bad(`the task has ${steps} ${steps === 1 ? "step" : "steps"}; turns lists ${asked}`);
    if (turns.length > MAX_TURNS) throw bad(`turns lists ${turns.length} turns; a conversation is at most ${MAX_TURNS}`);
    const windows: Window[] = [];
    let earlier: number | undefined;
    for (const turn of turns) {
      const from = Date.parse(turn.startedAt);
      if (opens(turn)) {
        const i = windows.length;
        if (turn.step !== i + 1) throw bad(`turns lists the steps that were asked, from 1, in order, none left out; its ${i + 1}${["st", "nd", "rd"][i] ?? "th"} is step ${turn.step}`);
        if (earlier !== undefined && from < earlier) throw bad(`step ${turn.step} starts before step ${turn.step - 1}`);
      } else {
        // What the person says in between belongs to the step whose prompt was said last, and to no other.
        if (windows.length === 0) throw bad(`the first turn is the one that says step 1's prompt; turns begins with a turn of kind "${turn.kind}"`);
        if (turn.step !== windows.length) throw bad(`a turn of kind "${turn.kind}" belongs to the step whose prompt was said last, step ${windows.length}; it says step ${turn.step}`);
        if (earlier !== undefined && from < earlier) throw bad(`a turn of step ${turn.step} starts before the turn before it`);
      }
      if (turn.endedAt !== undefined && Date.parse(turn.endedAt) < from) throw bad(`step ${turn.step} ends before it starts`);
      if (opens(turn)) {
        const before = windows.at(-1);
        if (before) before.to = from;
        windows.push({ from, to: Number.POSITIVE_INFINITY });
      }
      earlier = from;
    }
    // The run ends with the last turn listed, whatever opened it: its `endedAt`, or no end.
    const last = turns.at(-1) as (typeof turns)[number];
    (windows.at(-1) as Window).to = last.endedAt !== undefined ? Date.parse(last.endedAt) : Number.POSITIVE_INFINITY;
    return new TurnWindows(windows);
  }

  /** How many steps were asked. */
  get asked(): number {
    return this.windows.length;
  }

  /** Step n's turn (n counts from 1); a step that was never asked has one nothing falls in. */
  turn(step: number): Window {
    return this.windows[step - 1] ?? NEVER;
  }

  /** Whether a time is inside step n's turn. */
  inTurn(step: number, at: string): boolean {
    return holds(this.turn(step), at);
  }

  /** Whether a time is inside the run: from step 1's start to the end of the last turn. */
  inRun(at: string): boolean {
    return holds({ from: (this.windows[0] as Window).from, to: (this.windows.at(-1) as Window).to }, at);
  }

  /** The step whose turn a time falls in, or null for a time outside the run. */
  stepAt(at: string): number | null {
    const i = this.windows.findIndex((w) => holds(w, at));
    return i < 0 ? null : i + 1;
  }
}

/**
 * The turns a submission carries, if it carries any. Only a task the sites'
 * state answers for (a state step, or a journey) is asked: the body of any
 * other is its artifact, whatever it holds. A body that is no JSON object, or
 * has no `turns`, carries none, and the task is answered as it always was.
 */
export function turnsOf(spec: TaskSpec, body: Buffer): TurnWindows | undefined {
  const oracles = stepOracles(spec);
  if (!spec.journey && !oracles.some((o) => o.kind === "state")) return undefined;
  let doc: unknown;
  try {
    doc = JSON.parse(body.toString("utf8"));
  } catch {
    return undefined;
  }
  if (!doc || typeof doc !== "object" || Array.isArray(doc) || !Object.hasOwn(doc, "turns")) return undefined;
  return TurnWindows.of((doc as { turns: unknown }).turns, oracles.length);
}
