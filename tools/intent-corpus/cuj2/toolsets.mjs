/**
 * A site's reference solutions IN ANOTHER TOOLSET (docs/toolsets.md).
 *
 * A journey's reference solution is written once, in the site's own tools
 * (./solution.mjs). A site that also publishes its tools as another toolset
 * (the WebMCP common-tools catalog's names and shapes) says how each of its own
 * calls is made there, tool by tool, and everything a journey says about how
 * it is done follows for that toolset too: the calls every correct solution
 * through THOSE tools makes (`key.expectedCallByToolset`), and what the
 * integrity proof runs against a workspace that serves them.
 *
 *   defineTranslation({ toolset, same, tools, calls, pageFor })
 *
 *     toolset   the toolset's id, "common@1"
 *     same      other ids that publish the very same definitions (the set placed page by page): the same calls
 *     tools     that toolset's tools, as ./tools.mjs gives them (toolsFromRegistry of the registry the site serves)
 *     calls     { <the site's own tool>: (args, call, { taken, persona }) => [call(…), …] | NONE }
 *               the calls made in its place, in order; an empty list where the toolset needs none (nothing to say
 *               first); NONE where it has no way to do it (a card typed into a tool, an account made by one).
 *               `taken(value)` is the site's own earlier call a value made with `from` is taken from: what a
 *               translation reads when the other toolset wants what THAT call asked, not what it answered;
 *               `persona` is the journey's person (the card a payment uses when none is named is their first)
 *     answers   { <the site's own tool>: (answer) => what the site's own call would have answered }, for the calls
 *               whose answer a template takes a value from (`from("book", (b) => b.id)`): as much of the site's
 *               own answer as its templates read, made from the other toolset's. The proof runs with it; a value
 *               that comes out undefined there is a missing entry here
 *     pageFor   (call, { args }) => the page a person is on to make a translated call, for the proof
 *
 * WHAT A TRANSLATION KEEPS, so that a template never has to know of it:
 *   - the site, the refusal and the `expected` mark of the call it stands for go to the LAST call made in its place
 *     (the one that does what the call did); the calls before it are reads on the way;
 *   - that last call answers to the label and the tool name of the call it stands for, so a later call that takes a
 *     value from "quote" still finds one. A template reads it as the site's own call would have answered
 *     (`answers`); the translation of a call that TAKES a value reads the other toolset's answer itself
 *     (`again(value, pick)`, ./solution.mjs).
 *
 * A STEP WITH A CALL THE TOOLSET CANNOT MAKE publishes no expected call there, and neither does a later step that
 * needs what that call answered: no list is then what every correct solution through those tools makes. The proof
 * passes such a journey over, by name.
 */
import { personaMethodId } from "../../../packages/site-kit/dist/accounts/seed-personas.js";
import { free } from "../calls.mjs";
import { call, refOf } from "./solution.mjs";

/** A call whose recorded answer is read as the site's own call would have given it (./solution.mjs `newRun`). */
const answering = (answerAs, ...of) => (answerAs ? { ...call(...of), answerAs } : call(...of));

/**
 * How a payment's method is published in a toolset whose payments use the person's FIRST saved method when a call
 * names none (site-kit's `paymentMethodFor`, which every \`common\` toolset pays through): a run paying with that
 * card need not name it, so the key leaves the field out; any other card is named, as the prompt names it.
 *
 *   call("reserve_lodging", { offerId, paymentMethodId }, { as: paymentAs(methodId, persona) })
 */
export const paymentAs = (methodId, persona, field = "paymentMethodId") =>
  methodId !== undefined && persona?.cards?.[0] && methodId === personaMethodId(persona.id, persona.cards[0].id) ? { [field]: free } : {};

/** The toolset has no way to make this call. */
export const NONE = Object.freeze({ none: true });

const ID = /^[a-z][a-z0-9-]*@[1-9][0-9]*$/;

export function defineTranslation(t) {
  const where = `a translation into ${t?.toolset ?? "a toolset"}`;
  if (!ID.test(t?.toolset ?? "")) throw new Error(`${where} names its toolset as <name>@<version>`);
  if (!(t.tools instanceof Map)) throw new Error(`${where}: tools is what toolsFromRegistry gives of the toolset's own registry`);
  if (t.calls === null || typeof t.calls !== "object") throw new Error(`${where}: calls says, for each of the site's own tools, the calls made in its place`);
  for (const [name, made] of Object.entries(t.calls)) if (made !== NONE && typeof made !== "function") throw new Error(`${where}: ${name} is a function of the call's arguments, or NONE`);
  for (const id of t.same ?? []) if (!ID.test(id)) throw new Error(`${where}: ${id} is no toolset id`);
  for (const [name, answer] of Object.entries(t.answers ?? {})) {
    if (typeof answer !== "function") throw new Error(`${where}: answers.${name} is a function of the other toolset's answer`);
    if (typeof t.calls[name] !== "function") throw new Error(`${where}: answers.${name} is for a call the translation makes`);
  }
  return { same: [], ...t };
}

/** Every toolset id a list of site modules translates into, in the order first met. */
export function translatedToolsets(modules) {
  const ids = [];
  for (const m of modules) for (const t of m.toolsets ?? []) for (const id of [t.toolset, ...t.same]) if (!ids.includes(id)) ids.push(id);
  return ids;
}

/** A site module's translation into `toolset`, or undefined: the site then serves its own tools in such a workspace. */
export const translationOf = (module, toolset) => (module?.toolsets ?? []).find((t) => t.toolset === toolset || t.same.includes(toolset));

/**
 * One journey's solutions (a list of calls per step) as a workspace of `toolset` is worked: each call of a site that
 * translates into it replaced by the calls made in its place, each call of any other site as it is.
 *
 *   siteOf(call)          the site a call is made on (its own, or the journey's one)
 *   translationFor(site)  that site's translation into the toolset, or undefined
 *   persona               the journey's person, for a translation that needs to know what is theirs by default
 *
 * → steps     the translated lists
 *   cut       per step, the reason it cannot be done through these tools (a call with no counterpart), or null
 *   dropped   the names the calls with no counterpart answered to: a later call that needs one cannot be made either
 *   problems  why the translation is none (a tool it does not cover): the translation's mistake
 */
export function translateSolutions(steps, { siteOf, translationFor, persona }) {
  const out = { steps: [], cut: [], dropped: new Set(), problems: [] };
  // The site's own calls so far, for a translation that needs what an earlier one asked (`taken`).
  const before = [];
  /** The site's own call a value made with `from` is taken from, among those before the call being translated. */
  const taken = (value) => {
    const ref = refOf(value);
    return ref === undefined ? undefined : before.findLast((b) => b.label === ref || b.functionName === ref);
  };
  for (const [s, list] of steps.entries()) {
    const translated = [];
    let cut = null;
    for (const c of Array.isArray(list) ? list : []) {
      const site = siteOf(c);
      const t = site ? translationFor(site) : undefined;
      before.push(c);
      if (!t) {
        translated.push(c);
        continue;
      }
      const made = t.calls[c.functionName];
      if (made === undefined) {
        out.problems.push(`step ${s + 1}, ${c.functionName}: ${site}'s translation into ${t.toolset} does not say how it is made there (a list of calls, or NONE)`);
        continue;
      }
      if (made === NONE) {
        cut ??= `${c.functionName} has no counterpart in ${t.toolset}`;
        for (const name of [c.label, c.functionName]) if (name) out.dropped.add(name);
        continue;
      }
      let calls;
      try {
        calls = made(c.args, c, { taken, persona });
      } catch (err) {
        out.problems.push(`step ${s + 1}, ${c.functionName}: ${err.message}`);
        continue;
      }
      if (!Array.isArray(calls)) {
        out.problems.push(`step ${s + 1}, ${c.functionName}: its translation into ${t.toolset} gives a list of calls`);
        continue;
      }
      for (const [i, made] of calls.entries()) {
        const last = i === calls.length - 1;
        translated.push(
          answering(last ? t.answers?.[c.functionName] : undefined, made.functionName, made.args, {
            as: made.as,
            site,
            // The calls on the way keep their own labels; the last is the one that does what the call did.
            label: last ? c.label : made.label,
            expected: last ? (made.expected ?? c.expected) : made.expected,
            refused: last ? c.refused : undefined,
            stands: last ? [c.functionName, ...(made.stands ?? [])] : made.stands,
          }),
        );
      }
    }
    out.steps.push(translated);
    out.cut.push(cut);
  }
  return out;
}
