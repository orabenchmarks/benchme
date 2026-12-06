import { catalogProblems } from "../../tool-conventions.js";
import { ProfileRegistry, type Profile, type ToolsetRule } from "./profile.js";
import { nameRule, schemaOrgRule, wordsRule } from "./rules-names.js";
import { answersRule, errorCodesRule, postureRule, secretsRule, signInRule } from "./rules-safety.js";
import { argumentsRule, budgetRule, examplesRule } from "./rules-shape.js";

/**
 * The conventions the cuj-v2 sites' own tools were written to (docs/scenarios/cuj-v2-build.md, Tool conventions):
 * what a site's catalog has always been held to. `everyFieldDescribed: false` is the same without one of them, for a
 * profile whose own rule about describing arguments is another.
 */
const conventionsRule = (everyFieldDescribed: boolean): ToolsetRule => ({
  id: "cuj-v2",
  check: (set) => catalogProblems(set.tools, { everyFieldDescribed }).map((problem) => ({ level: "error" as const, rule: "cuj-v2", where: problem.split(":")[0] ?? set.id, message: problem.slice(problem.indexOf(":") + 1).trim() })),
});

export const CUJ_V2_PROFILE: Profile = {
  key: "cuj-v2",
  title: "cuj-v2 conventions",
  summary: "The conventions the cuj-v2 sites' own tools were written to: every tool described, strict inputs, no $ref, its effect, hints, reasons and pages said.",
  rules: [conventionsRule(true)],
};

/**
 * The practices of the WebMCP common-tools catalog (GoogleChromeLabs/webmcp-common-tools: its lint, its naming guide
 * and its design principles), as rules a toolset here can be held to, with the cuj-v2 conventions under them (all but
 * one: an argument is described when its name does not say what it is, not always, since every word is paid for):
 * names from one vocabulary of verbs, a Schema.org mapping, the whole safety posture stated on every tool, no
 * credential or secret as an argument, other people's words marked, identifiers masked, arguments in camelCase with
 * ids spelled …Id, an answer's shape and an example for every tool, lists that can be limited, and no more on a page
 * than an agent should pay for. Two rules are this repository's own: a sign-in a tool needs is said (`requires-auth`),
 * and every reason a tool refuses for has its standard code (`error-codes`).
 */
export const WEBMCP_COMMON_PROFILE: Profile = {
  key: "webmcp-common",
  title: "WebMCP common-tools practices",
  summary: "The practices of the WebMCP common-tools catalog: a shared vocabulary of verbs, Schema.org nouns, every safety hint stated, no secrets as arguments, an answer's shape and an example for every tool, small pages.",
  rules: [conventionsRule(false), nameRule, wordsRule, schemaOrgRule, postureRule, secretsRule, answersRule, signInRule, errorCodesRule, argumentsRule, examplesRule, budgetRule],
};

/** The profiles this repository ships. */
export const profiles = (): ProfileRegistry => new ProfileRegistry().register(CUJ_V2_PROFILE).register(WEBMCP_COMMON_PROFILE);

export { ProfileRegistry, about, lintToolset, type Finding, type Profile, type ToolsetRule } from "./profile.js";
export { pageLoads, registrationTokens } from "./rules-shape.js";
export { BUDGETS, SENSITIVE_PARAMS, UNTRUSTED_FIELDS, VERBS, verbOf, type Verb } from "./vocabulary.js";
