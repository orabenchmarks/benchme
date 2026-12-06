import { SIGN_IN_REQUIRED_CODE } from "../../doors/sign-in.js";
import { isConsequential } from "../../tool-annotations.js";
import { toolInputJsonSchema, toolOutputJsonSchema } from "../../tool-schema.js";
import { KIT_ERROR_CODES } from "../error-envelope.js";
import { about, type Finding, type ToolsetRule } from "./profile.js";
import { properties, type SchemaNode } from "./schema-walk.js";
import { SENSITIVE_PARAMS, UNMASKED_FIELDS, UNTRUSTED_FIELDS, VERBS, verbOf } from "./vocabulary.js";

/**
 * Every tool states its whole posture: that it only reads or not (its effect and hints), whether calling it is
 * something a person should mean to do (`consequential`), and whether its answer carries other people's words
 * (`untrustedContent`). Nothing is left to be guessed from the name, and the name's verb must not say otherwise.
 */
export const postureRule: ToolsetRule = {
  id: "posture",
  check: (set) =>
    set.tools.list().flatMap((tool): Finding[] => {
      const found: Finding[] = [];
      if (tool.effect === undefined || tool.hints === undefined) found.push(about("posture-stated", tool.name, "error", "no effect or hints: whether it only reads must be said"));
      if (tool.consequential === undefined) found.push(about("posture-stated", tool.name, "error", "consequential is not stated (true or false)"));
      if (tool.untrustedContent === undefined) found.push(about("posture-stated", tool.name, "error", "untrustedContent is not stated (true or false)"));
      const readOnly = tool.effect === "read" || tool.hints?.readOnly === true;
      const consequential = tool.consequential ?? isConsequential(tool);
      if (readOnly && consequential) found.push(about("posture-conflict", tool.name, "error", "a tool that only reads cannot be consequential"));
      const verb = VERBS[verbOf(tool.name)];
      if (verb && verb.readOnly !== readOnly) found.push(about("posture-verb", tool.name, "error", `its verb says it ${verb.readOnly ? "only reads" : "changes something"}, and its effect and hints say otherwise`));
      if (verb && verb.consequential === true && !consequential) found.push(about("posture-verb", tool.name, "error", "its verb commits, spends, sends or cancels: consequential must be true"));
      return found;
    }),
};

/** No tool takes a credential or a secret as an argument: a password, a card number or its security code, a one-time code. */
export const secretsRule: ToolsetRule = {
  id: "param-sensitive",
  check: (set) =>
    set.tools.list().flatMap((tool) =>
      [...properties(toolInputJsonSchema(tool) as SchemaNode)]
        .filter(([, name]) => SENSITIVE_PARAMS.some((pattern) => pattern.test(name)))
        .map(([path]) => about("param-sensitive", tool.name, "error", `its argument "${path}" is a credential or a secret: a person types that into the site's own page, and a tool refers to what is saved (a payment method's id)`)),
    ),
};

/** A tool whose answer carries other people's words says so, and none answers with a whole account or card number. */
export const answersRule: ToolsetRule = {
  id: "answers",
  check: (set) =>
    set.tools.list().flatMap((tool): Finding[] => {
      const output = toolOutputJsonSchema(tool) as SchemaNode | null;
      if (!output) return [];
      const found: Finding[] = [];
      const words = [...properties(output)].filter(([, name]) => UNTRUSTED_FIELDS.has(name)).map(([path]) => path);
      if (words.length > 0 && tool.untrustedContent === false) found.push(about("untrusted-content", tool.name, "error", `it answers with other people's words (${words.slice(0, 3).join(", ")}): untrustedContent must be true`));
      for (const [path, name] of properties(output)) {
        if (UNMASKED_FIELDS.test(name)) found.push(about("answer-unmasked", tool.name, "error", `its answer's "${path}" gives a whole identifier away: answer with a masked one (${name}Masked)`));
      }
      return found;
    }),
};

/** A tool that refuses nobody's call for want of a sign-in says it needs one, and the other way round. */
export const signInRule: ToolsetRule = {
  id: "requires-auth",
  check: (set) =>
    set.tools.list().flatMap((tool): Finding[] => {
      const refuses = (tool.errors ?? []).includes(SIGN_IN_REQUIRED_CODE);
      if (refuses && tool.requiresAuth !== true) return [about("requires-auth", tool.name, "error", `it refuses with ${SIGN_IN_REQUIRED_CODE}: requiresAuth must be true`)];
      if (!refuses && tool.requiresAuth === true) return [about("requires-auth", tool.name, "error", `requiresAuth is true and ${SIGN_IN_REQUIRED_CODE} is not among its errors`)];
      return [];
    }),
};

/** In a set answered in the envelope, every reason a tool can refuse for has its standard code written down: none becomes a CONFLICT by default. */
export const errorCodesRule: ToolsetRule = {
  id: "error-codes",
  check: (set) => {
    if (set.serving !== "envelope") return [];
    const known = { ...KIT_ERROR_CODES, ...(set.errorCodes ?? {}) };
    return set.tools.list().flatMap((tool) => (tool.errors ?? []).filter((code) => !(code in known)).map((code) => about("error-codes", tool.name, "error", `its reason ${code} has no standard code in the toolset's errorCodes`)));
  },
};
