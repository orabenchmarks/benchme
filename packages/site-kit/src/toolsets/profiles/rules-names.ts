import { about, type Finding, type ToolsetRule } from "./profile.js";
import { BUDGETS, VERBS, verbOf } from "./vocabulary.js";

const SPEC_NAME = /^[A-Za-z0-9_.-]{1,128}$/;
const VERB_NOUN = /^[a-z][a-z0-9]*(_[a-z0-9]+)+$/;
const pascal = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);
const singular = (word: string): string => word.replace(/ies$/, "y").replace(/s$/, "");

/** A name a browser's registry takes, spelled `verb_noun` in snake case, its verb one of the vocabulary's. */
export const nameRule: ToolsetRule = {
  id: "name",
  check: (set) =>
    set.tools.list().flatMap((tool): Finding[] => {
      const found: Finding[] = [];
      if (!SPEC_NAME.test(tool.name)) found.push(about("name-spec", tool.name, "error", "its name is not 1 to 128 letters, digits, underscores, dots and dashes: what a browser's WebMCP registry takes"));
      if (!VERB_NOUN.test(tool.name)) found.push(about("name-style", tool.name, "error", "its name is not verb_noun in snake case (search_lodging, cancel_reservation)"));
      else if (!(verbOf(tool.name) in VERBS)) found.push(about("name-verb", tool.name, "error", `its verb "${verbOf(tool.name)}" is not one of the vocabulary's (${Object.keys(VERBS).join(", ")})`));
      return found;
    }),
};

/** A title a person reads, and a description that says when to use the tool in a sentence or two. */
export const wordsRule: ToolsetRule = {
  id: "words",
  check: (set) =>
    set.tools.list().flatMap((tool): Finding[] => {
      const found: Finding[] = [];
      const length = tool.description.trim().length;
      if (!tool.title) found.push(about("title", tool.name, "warning", "no title: a few words a person reads in the browser"));
      if (length < 20) found.push(about("description", tool.name, "error", "its description is missing or too short to say when to use it"));
      else if (length > BUDGETS.descriptionMax) found.push(about("description-long", tool.name, "error", `its description is ${length} characters (${BUDGETS.descriptionMax} at most): say when to use it and what the answer makes possible, not the schema`));
      else if (length > BUDGETS.descriptionAim) found.push(about("description-long", tool.name, "warning", `its description is ${length} characters (aim for ${BUDGETS.descriptionAim} or fewer)`));
      return found;
    }),
};

/**
 * The Schema.org action a tool performs and the type it acts on, so its name can be read against a vocabulary every
 * site shares. The names are held to their shape (a type in PascalCase, an action that ends in Action), not to a
 * copy of the vocabulary itself.
 */
export const schemaOrgRule: ToolsetRule = {
  id: "schema-org",
  check: (set) =>
    set.tools.list().flatMap((tool): Finding[] => {
      const so = tool.schemaOrg;
      if (!so) return [about("schema-org", tool.name, "error", "no schemaOrg: the Schema.org action it performs (or null) and the type it acts on")];
      const found: Finding[] = [];
      if (!/^[A-Z][A-Za-z]+$/.test(so.object)) found.push(about("schema-org", tool.name, "error", `schemaOrg.object "${so.object}" is not a type name (LodgingBusiness, Reservation)`));
      if (so.action !== null && !/^[A-Z][A-Za-z]*Action$/.test(so.action)) found.push(about("schema-org", tool.name, "error", `schemaOrg.action "${so.action}" is not an action name (SearchAction, ReserveAction) or null`));
      const usual = VERBS[verbOf(tool.name)]?.action;
      if (usual && so.action && so.action !== usual) found.push(about("action-verb", tool.name, "warning", `its verb usually means ${usual}, and it says ${so.action}`));
      const nouns = tool.name.split("_").slice(1).map(pascal);
      if (!tool.nounRationale && !nouns.some((noun) => so.object.includes(noun) || noun.includes(so.object) || so.object.includes(singular(noun)))) {
        found.push(about("noun-object", tool.name, "warning", `its name's nouns (${nouns.join(", ")}) do not say "${so.object}": name it after the type, or say why not (nounRationale)`));
      }
      return found;
    }),
};
