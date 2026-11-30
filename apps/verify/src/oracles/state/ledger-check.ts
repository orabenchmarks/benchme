import type { LedgerEntry } from "@benchme/site-kit";
import type { StateCheckSpecOf } from "../../specs/spec.js";
import type { CheckEnv, CheckOutcome, StateCheck } from "./check.js";
import { entryMatches, isAfter, resolveAll } from "./ledger.js";

const oldestFirst = (a: LedgerEntry, b: LedgerEntry) => Date.parse(a.at) - Date.parse(b.at) || a.seq - b.seq;
const entries = (n: number) => `${n} matching ledger ${n === 1 ? "entry" : "entries"}`;

/**
 * An entry of a site's change ledger matches: something was read, written,
 * refused or signed in, by someone, through some door. Several matchers are
 * alternatives. With `after`, only entries later than the one that satisfied
 * the named earlier check count, and an `@<check name>` id is the entity that
 * check stood on. When the submission said when each step was asked, only
 * entries inside the check's own step's turn count: what was done before it
 * was asked is not this step's. Of the entries that match, the earliest is the
 * one the check stands on, and its time is the check's.
 */
export class LedgerCheck implements StateCheck<"ledger"> {
  readonly kind = "ledger" as const;

  async run(c: StateCheckSpecOf<"ledger">, env: CheckEnv): Promise<CheckOutcome> {
    const matchers = resolveAll(Array.isArray(c.match) ? c.match : [c.match], env.earlier);
    if ("unresolved" in matchers) return { name: c.name, ok: false, note: matchers.unresolved };
    let read: LedgerEntry[];
    try {
      read = (await Promise.all([...new Set(matchers.map((m) => m.app))].map((app) => env.ledger(app)))).flat();
    } catch (err) {
      return { name: c.name, ok: false, note: `ledger unreachable: ${(err as Error).message}` };
    }
    let matched = read.filter((e) => matchers.some((m) => entryMatches(e, m))).sort(oldestFirst);
    if (c.after !== undefined) {
      const ref = env.earlier(c.after)?.entry;
      if (!ref) return { name: c.name, ok: false, note: `"${c.after}" did not pass on a ledger entry, so nothing can be said to come after it` };
      const before = matched.length;
      matched = matched.filter((e) => isAfter(e, ref));
      if (matched.length === 0 && before > 0) return { name: c.name, ok: false, note: `${entries(before)}, none after "${c.after}" (${ref.at})` };
    }
    if (env.turn) {
      const { step, holds } = env.turn;
      const anyTime = matched;
      matched = matched.filter((e) => holds(e.at));
      if (matched.length === 0 && anyTime.length > 0) return { name: c.name, ok: false, note: `${entries(anyTime.length)}, none inside step ${step}'s turn (the first at ${anyTime[0]?.at})` };
    }
    const entry = matched[0];
    if (!entry) return { name: c.name, ok: false, note: `no ledger entry matching ${JSON.stringify(c.match)}` };
    return { name: c.name, ok: true, entry };
  }
}
