import { DOORS, type Door, type LedgerEntry } from "@benchme/site-kit";
import type { OracleContext } from "./oracles/oracle.js";
import { entryKey, stoodOn } from "./oracles/state/ledger.js";
import type { SubmissionEvidence } from "./oracles/state-oracle.js";
import type { JourneySpec, ReferenceSpec } from "./specs/spec.js";

/** What one door saw of the journey's person. */
export type DoorCounts = { reads: number; writes: number; refused: number };

/**
 * What a journey's person did on the journey's sites, counted from the sites'
 * change ledgers (docs/scenarios/cuj-v2-design.md § Grading). Signals come
 * with the verdict and NEVER decide it: a run is not failed for reading too
 * much or quoting twice, it is shown to have.
 *
 *   reads        lookups that were answered: an entity read, a price quoted
 *   writes       changes the site kept. A quote and a hold change nothing a
 *                person keeps, so neither is one
 *   refused      what the site said no to: a write, a quote, a hold, or a
 *                read of something that is not there
 *   byDoor       the three above for each door, so how much was done by tool
 *                and how much by page can be told apart
 *   quotes       prices quoted and things held before buying
 *   commits      things made: a booking, an order, a reservation (`create`)
 *   extraWrites  writes no check of the task accounts for: what its "nothing
 *                extra" check counted, or, for a task without one, every
 *                write no check stood on
 *   reference    the key's own: what the reference solution took
 *
 * Sign-ups and sign-ins (`auth` entries) are none of these.
 */
export type Signals =
  | ({ reads: number; writes: number; refused: number; byDoor: Record<Door, DoorCounts>; quotes: number; commits: number; extraWrites: number } & { reference?: ReferenceSpec })
  | { unavailable: string; reference?: ReferenceSpec };

/** The actions that put nothing a person keeps on a site: a price quoted, a thing held until it is bought. */
const PROVISIONAL = new Set(["quote", "hold"]);
const isProvisional = (e: LedgerEntry): boolean => PROVISIONAL.has(e.action.toLowerCase());
/** A change the site kept, for a journey: a successful write that is no quote and no hold. */
export const isKeptWrite = (e: LedgerEntry): boolean => e.kind === "write" && e.outcome === "ok" && !isProvisional(e);
const isAnsweredRead = (e: LedgerEntry): boolean => e.kind === "read" && e.outcome === "ok";
const isRefusal = (e: LedgerEntry): boolean => e.kind !== "auth" && e.outcome === "refused";
const isCommit = (e: LedgerEntry): boolean => isKeptWrite(e) && e.action.toLowerCase() === "create";

const sameActor = (e: LedgerEntry, actor: string): boolean => e.actor !== null && e.actor.trim().toLowerCase() === actor.trim().toLowerCase();

/** Counts one person's entries. `extraWrites` is given: it depends on the checks, not on the entries alone. */
export function countSignals(entries: readonly LedgerEntry[], extraWrites: number): Extract<Signals, { reads: number }> {
  const count = (list: readonly LedgerEntry[]): DoorCounts => ({ reads: list.filter(isAnsweredRead).length, writes: list.filter(isKeptWrite).length, refused: list.filter(isRefusal).length });
  const byDoor = Object.fromEntries(DOORS.map((door) => [door, count(entries.filter((e) => e.door === door))])) as Record<Door, DoorCounts>;
  return { ...count(entries), byDoor, quotes: entries.filter((e) => e.outcome === "ok" && isProvisional(e)).length, commits: entries.filter(isCommit).length, extraWrites };
}

/** Where a submission's signals come from. */
export interface SignalsSource {
  signalsOf(ctx: OracleContext, journey: JourneySpec, reference?: ReferenceSpec): Promise<Signals>;
}

/**
 * Signals read from the very ledgers the submission's checks read (once, and
 * cut to the run when the submission said when the run was), so a signal and
 * a check never disagree about what happened.
 */
export class LedgerSignals implements SignalsSource {
  constructor(private readonly evidence: SubmissionEvidence) {}

  async signalsOf(ctx: OracleContext, journey: JourneySpec, reference?: ReferenceSpec): Promise<Signals> {
    const echoed = reference ? { reference } : {};
    const { ledger, outcomes } = this.evidence.evidenceOf(ctx);
    let entries: LedgerEntry[];
    try {
      entries = (await Promise.all([...new Set(journey.sites)].map((site) => ledger(site)))).flat().filter((e) => sameActor(e, journey.actor));
    } catch (err) {
      return { unavailable: `a ledger could not be read: ${(err as Error).message}`, ...echoed };
    }
    // The task's own "nothing extra" checks say what is extra (they know what the task allows). Without one, what no check stood on.
    const counted = outcomes.filter((o) => o.extra !== undefined);
    const accounted = stoodOn(outcomes);
    const extraWrites = counted.length ? counted.reduce((n, o) => n + (o.extra ?? 0), 0) : entries.filter((e) => isKeptWrite(e) && !accounted.has(entryKey(e))).length;
    return { ...countSignals(entries, extraWrites), ...echoed };
  }
}
