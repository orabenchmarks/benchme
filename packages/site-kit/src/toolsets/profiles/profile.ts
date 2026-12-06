import type { Toolset } from "../toolset.js";

/** One thing a rule found: where, what, and whether it keeps the toolset from being served (`error`) or is worth a look (`warning`). */
export type Finding = { level: "error" | "warning"; rule: string; where: string; message: string };

/** One rule a toolset is held to. It reads the whole set, so a rule about one tool and a rule about what a page registers are the same kind of thing. */
export interface ToolsetRule {
  /** The rule's name in a report: `name-verb`, `param-sensitive`. */
  readonly id: string;
  check(set: Toolset<unknown>): Finding[];
}

/**
 * A profile is the rules a toolset says it is held to (`ToolsetInfo.profile`): a named list, so two sets of
 * definitions written to different conventions are each checked against their own, and a report says which.
 */
export type Profile = { key: string; title: string; summary: string; rules: readonly ToolsetRule[] };

/** The profiles there are, by key. A registry: a new set of conventions is a new profile, registered here. */
export class ProfileRegistry {
  private readonly byKey = new Map<string, Profile>();

  register(profile: Profile): this {
    if (this.byKey.has(profile.key)) throw new Error(`profile ${profile.key} is registered twice`);
    this.byKey.set(profile.key, profile);
    return this;
  }

  get(key: string): Profile | undefined {
    return this.byKey.get(key);
  }

  list(): Profile[] {
    return [...this.byKey.values()];
  }
}

/** A finding about one tool. */
export const about = (rule: string, tool: string, level: Finding["level"], message: string): Finding => ({ level, rule, where: tool, message });

/**
 * What a toolset's own profile finds in it, or, with `as`, what another profile would: errors first, then warnings,
 * each in the order of the rules. A toolset that names a profile there is none of has that as its one error.
 */
export function lintToolset(set: Toolset<unknown>, profiles: ProfileRegistry, as?: string): Finding[] {
  const key = as ?? set.profile;
  const profile = profiles.get(key);
  if (!profile) return [{ level: "error", rule: "profile", where: set.id, message: `no profile "${key}" (there are: ${profiles.list().map((p) => p.key).join(", ")})` }];
  const findings = profile.rules.flatMap((rule) => rule.check(set));
  return [...findings.filter((f) => f.level === "error"), ...findings.filter((f) => f.level === "warning")];
}
