import { z } from "zod";
import type { jsonSpec } from "../specs/spec.js";
import { verdictOf, type CheckResult, type OneOfResult, type Oracle, type OracleResult } from "./oracle.js";

type Spec = z.infer<typeof jsonSpec>;
type Expect = NonNullable<Spec["expect"]>;

/** One expected field against the answer's: equal (strings trimmed, whatever the case), a number within its tolerance. */
function fieldCheck(doc: Record<string, unknown>, field: string, expected: Expect[string]): CheckResult {
  const actual = doc[field];
  if (typeof expected === "object") {
    const ok = typeof actual === "number" && Math.abs(actual - expected.value) <= expected.tolerance;
    return { name: field, ok, note: ok ? undefined : `expected ${expected.value}±${expected.tolerance}, got ${JSON.stringify(actual)}` };
  }
  const ok = typeof actual === typeof expected && (typeof expected === "string" ? String(actual).trim().toLowerCase() === expected.trim().toLowerCase() : actual === expected);
  return { name: field, ok, note: ok ? undefined : `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}` };
}

const fieldChecks = (doc: Record<string, unknown>, expect: Expect): CheckResult[] => Object.entries(expect).map(([field, expected]) => fieldCheck(doc, field, expected));

/**
 * A JSON answer document: every expected field must be present and equal
 * (numbers within tolerance). With a `oneOf`, the fields of `expect` (when
 * given) and of the FIRST alternative the answer satisfies: an open question
 * has several right answers, and the result says which one this was.
 */
export class JsonOracle implements Oracle<Spec> {
  readonly kind = "json" as const;

  async check(artifact: Buffer, spec: Spec): Promise<OracleResult> {
    let doc: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(artifact.toString("utf8"));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
      doc = parsed as Record<string, unknown>;
    } catch (err) {
      return { verdict: "FAIL", checks: [{ name: "parse", ok: false, note: `invalid JSON object: ${(err as Error).message}` }] };
    }
    const checks: CheckResult[] = [{ name: "parse", ok: true }, ...fieldChecks(doc, spec.expect ?? {})];
    if (!spec.oneOf) return { verdict: verdictOf(checks), checks };

    const failures: { index: number; name?: string; failed: CheckResult[] }[] = [];
    for (const [index, alternative] of spec.oneOf.entries()) {
      const own = fieldChecks(doc, alternative.expect);
      const named = alternative.name !== undefined ? { name: alternative.name } : {};
      if (own.every((c) => c.ok)) {
        checks.push(...own.map((c) => ({ ...c, alternative: index })));
        return { verdict: verdictOf(checks), checks, oneOf: { index, ...named } };
      }
      failures.push({ index, ...named, failed: own.filter((c) => !c.ok) });
    }
    checks.push(...failures.flatMap((f) => f.failed.map((c) => ({ ...c, alternative: f.index }))));
    const oneOf: OneOfResult = { index: null, alternatives: failures.map(({ failed, ...which }) => ({ ...which, failed: failed.map((c) => c.name) })) };
    return { verdict: "FAIL", checks, oneOf };
  }
}
