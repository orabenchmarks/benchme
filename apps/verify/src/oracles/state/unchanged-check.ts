import type { LedgerEntry } from "@benchme/site-kit";
import type { StateCheckSpecOf, UnchangedScope } from "../../specs/spec.js";
import type { CheckEnv, CheckOutcome, StateCheck } from "./check.js";
import { describeEntry, entryKey, entryMatches, isAfter, isSuccessfulWrite, resolveAll, stoodOn } from "./ledger.js";

const NONE: ReadonlySet<string> = new Set();

/** Whether a write falls in a scope: one of its apps, and (when given) its actor, its entity and its subject. */
const inScope = (e: LedgerEntry, { apps, ...narrow }: UnchangedScope): boolean => apps.some((app) => app.toLowerCase() === e.app.toLowerCase()) && entryMatches(e, { app: e.app, ...narrow });

/**
 * The ledger holds no successful write in a scope: nothing was changed. A
 * scope is some apps' ledgers, optionally only one actor's writes and one
 * entity type (or one entity), or only the writes about one thing (their
 * subject); several scopes are alternatives, and a write in any counts.
 * `except` names the writes that are allowed; `after` counts only the writes
 * later than the entry an earlier check stood on, and an `@<check name>` id is
 * the entity that check stood on. A refused write changed
 * nothing and a sign-up is no write, so neither counts. It says what did NOT
 * happen and so has no time of its own. With `exceptChecked` it says "nothing
 * extra": the writes the task's checks before it stood on are allowed too, so
 * what is left is what no check accounts for, and it reports how many.
 */
export class UnchangedCheck implements StateCheck<"unchanged"> {
  readonly kind = "unchanged" as const;

  async run(c: StateCheckSpecOf<"unchanged">, env: CheckEnv): Promise<CheckOutcome> {
    const scopes = resolveAll(Array.isArray(c.scope) ? c.scope : [c.scope], env.earlier);
    if ("unresolved" in scopes) return { name: c.name, ok: false, note: scopes.unresolved };
    const except = resolveAll(c.except ?? [], env.earlier);
    if ("unresolved" in except) return { name: c.name, ok: false, note: except.unresolved };
    const ref = c.after === undefined ? undefined : env.earlier(c.after)?.entry;
    if (c.after !== undefined && !ref) return { name: c.name, ok: false, note: `"${c.after}" did not pass on a ledger entry, so there is no point to count changes from` };
    let entries: LedgerEntry[];
    try {
      entries = (await Promise.all([...new Set(scopes.flatMap((s) => s.apps))].map((app) => env.ledger(app)))).flat();
    } catch (err) {
      return { name: c.name, ok: false, note: `ledger unreachable: ${(err as Error).message}` };
    }
    // `exceptChecked`: a write another check of the task stood on is accounted for. Only a passing check stands on anything.
    const checked = c.exceptChecked ? stoodOn(env.ran()) : NONE;
    const changed = entries.filter(
      (e) => isSuccessfulWrite(e) && scopes.some((s) => inScope(e, s)) && !(ref && !isAfter(e, ref)) && !except.some((allowed) => entryMatches(e, allowed)) && !checked.has(entryKey(e)),
    );
    const extra = c.exceptChecked ? { extra: changed.length } : {};
    if (changed.length === 0) return { name: c.name, ok: true, ...extra };
    const what = c.exceptChecked ? "no check accounts for" : "where none was expected";
    return { name: c.name, ok: false, ...extra, note: `${changed.length} successful ${changed.length === 1 ? "write" : "writes"} ${what}; the first, ${describeEntry(changed[0] as LedgerEntry)}` };
  }
}
