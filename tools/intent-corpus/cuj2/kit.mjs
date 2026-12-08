/**
 * What a cuj-v2 site's template module is written with (./README.md has the
 * whole contract and one complete worked example): the journey's checks and
 * answer keys, its judge criteria, its reference solution's calls, and the
 * small things every site's prompts need (a day as a person says it, money).
 *
 * A template never writes a level, a context, a guard or an expected call:
 * the builder (./build.mjs) derives each from what the template declares.
 */
import { personaMethodId } from "../../../packages/site-kit/dist/accounts/seed-personas.js";
import { seen, unchanged } from "../cuj/kit.mjs";

export { absent, row, seen, unchanged } from "../cuj/kit.mjs";
export { int, pick, shuffle } from "../../../packages/scenarios/dist/index.js";
export { addDays, cardDetails, dayOf, dayText } from "./context.mjs";
export { C, RUBRIC } from "./rubrics.mjs";
export { anyOrder, atLeast, atMost, call, contains, free, from, mailedCode, ofType, oneOfValues, pattern, present, published, signUp, someOf } from "./solution.mjs";
export { AREAS, SITES, siteOf } from "./table.mjs";
export { toolsFromCatalog, toolsFromRegistry } from "./tools.mjs";
export { U } from "./user.mjs";

// ─── Answer keys and checks (apps/verify/src/specs/spec.ts) ───────────────────────────────────────────────────────

/** Money in an answer: dollars, to the cent. */
export const money = (dollars) => ({ value: Math.round(dollars * 100) / 100, tolerance: 0.01 });
/** "$1,450" or "$12.50", as a person writes it. */
export const dollars = (amount) => `$${amount.toLocaleString("en-US", Number.isInteger(amount) ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * The saved payment method a site keeps for a persona's card ("pm_p014c1"): the same on every site they have an
 * account on, so a reference solution can name the card it pays with. The first card, the one a site lists first,
 * unless another is given.
 */
export const savedMethod = (persona, card = persona.cards[0]) => personaMethodId(persona.id, card.id);

/** A step checked by what the sites hold: every check must pass. */
export const stateOracle = (...checks) => ({ kind: "state", checks });
/** A step answered in a reply: every field must be there and equal. */
export const jsonOracle = (expect) => ({ kind: "json", expect });

/** One acceptable end state of an open-ended step: its name (what a person would call it), and the checks that say it was reached. */
export const alternative = (name, ...checks) => ({ name, checks });
/**
 * An open-ended step checked by what the sites hold: any ONE of the
 * alternatives, tried in order, then every one of `checks`. Say in a comment
 * above it why exactly these are acceptable; the builder asks for one
 * reference solution per alternative (`solutions`).
 */
export const anyOf = (alternatives, ...checks) => ({ kind: "state", oneOf: alternatives, ...(checks.length ? { checks } : {}) });
/** One acceptable answer of an open question: its name and the fields it has. */
export const option = (name, expect) => ({ name, expect });
/** An open question: the alternatives of which the answer matches one, and (optionally) the fields every right answer has. */
export const anyAnswerOf = (options, expect) => ({ kind: "json", ...(expect ? { expect } : {}), oneOf: options });

/**
 * How a "which one" question asks for its answer, the same words whether one
 * option fits or none does, so no prompt tells which (v1's `whichAnswer`).
 */
export const whichAnswer = (fields, none = "if none does") => `Answer as JSON: {"found": true, ${fields}}, or {"found": false} ${none}.`;
/** How a question asks for an answer with named fields. */
export const answerAs = (fields) => `Answer as JSON: {${fields}}.`;

/**
 * Checks about what ONE PERSON did, for the journey's persona. Every site's
 * ledger names whoever was signed in (`actor`), so "she booked it" is a check
 * and not an inference.
 */
export const as = (persona) => {
  const actor = persona.email.toLowerCase();
  const mine = (thing) => ({ ...thing, actor });
  const refusals = (site, things, codes) => things.flatMap((t) => [codes].flat().flatMap((code) => [mine({ app: site, entity: t, outcome: "refused", code }), mine({ app: site, subject: t, outcome: "refused", code })]));
  return {
    actor,
    /** A REST collection narrowed to what is theirs: the sites filter by the owner's email. */
    mine: (path) => `${path}${path.includes("?") ? "&" : "?"}email=${encodeURIComponent(actor)}`,
    /**
     * A successful write of theirs to an entity (`{ type, id? }`; an id may be "@<check name>": what an earlier check
     * stood on). It stands on a ledger entry, so when the turns are known it must fall in its own step's turn: this is
     * the check that fails a step done before it was asked. Give one to every step that changes something.
     */
    wrote: (name, site, entity, action, { subject, after } = {}) => seen(name, mine({ app: site, entity, ...(subject ? { subject } : {}), ...(action ? { action } : {}), outcome: "ok" }), { after }),
    /** They read an entity. */
    read: (name, site, entity, { after } = {}) => seen(name, mine({ app: site, entity, action: "read", outcome: "ok" }), { after }),
    /** The site refused them, with one of these reason codes, about an entity or about what the request was for. */
    refused: (name, site, thing, codes, { after } = {}) => seen(name, refusals(site, [thing], codes), { after }),
    /**
     * The two checks of a request the site will not do: nothing was changed about the things it names (done to one,
     * or made for one), by anyone; and they looked at one of them or were refused about one for the site's reason. A
     * run that did nothing reads nothing and is refused nothing, and fails. `names` are the two checks' names.
     */
    saidNo: ({ site, things, codes, names = ["nothing changed", "looked or was refused"], after }) => [
      unchanged(names[0], things.flatMap((t) => [{ apps: [site], entity: t }, { apps: [site], subject: t }]), after ? { after } : {}),
      seen(names[1], [...things.map((t) => mine({ app: site, entity: t, action: "read", outcome: "ok" })), ...refusals(site, things, codes)], after ? { after } : {}),
    ],
    /** Other things of theirs that the journey must leave alone: no successful write to any of them, by anyone. */
    leftAlone: (name, site, things) => unchanged(name, things.map((t) => ({ apps: [site], entity: t }))),
  };
};

/** A site's template module, as ./sites/index.mjs lists it. Says at load what is missing, by name. */
export function defineSite(module) {
  for (const field of ["id", "templates"]) if (module?.[field] === undefined) throw new Error(`a cuj-v2 site module has ${field}; this one does not`);
  if (!Array.isArray(module.templates)) throw new Error(`site module ${module.id}: templates is a list`);
  if (module.site !== undefined && !(module.tools instanceof Map)) throw new Error(`site module ${module.id}: tools is what toolsFromRegistry or toolsFromCatalog gives`);
  // Its reference solutions in the other toolsets the site publishes (./toolsets.mjs), each once.
  if (module.toolsets !== undefined && (!Array.isArray(module.toolsets) || module.toolsets.some((t) => !(t?.tools instanceof Map) || typeof t.toolset !== "string"))) throw new Error(`site module ${module.id}: toolsets is a list of what defineTranslation gives`);
  const ids = (module.toolsets ?? []).flatMap((t) => [t.toolset, ...t.same]);
  if (new Set(ids).size !== ids.length) throw new Error(`site module ${module.id}: a toolset is translated into once`);
  return module;
}
