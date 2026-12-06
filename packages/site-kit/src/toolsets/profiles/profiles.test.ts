import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ToolRegistry, type ToolDef } from "../../tool-registry.js";
import type { Toolset } from "../toolset.js";
import { BUDGETS, VERBS, lintToolset, pageLoads, profiles, registrationTokens } from "./index.js";

type Ctx = { workspaceId: string };
type Tool = ToolDef<Ctx>;

/** One tool that keeps every rule of the `webmcp-common` profile. Each case below changes one thing of it. */
const good = (): Tool =>
  ({
    name: "search_lodging",
    title: "Search places to stay",
    description: "Search places to stay by location, with bookable offers when dates are given.",
    schemaOrg: { action: "SearchAction", object: "LodgingBusiness" },
    effect: "read",
    hints: { readOnly: true, destructive: false, idempotent: true },
    consequential: false,
    untrustedContent: false,
    errors: ["BAD_DATES"],
    pages: ["*"],
    input: { location: z.string().describe("City."), lodgingId: z.string().optional(), limit: z.coerce.number().int().min(1).max(50).default(10) },
    output: { items: z.array(z.object({ lodgingId: z.string(), name: z.string() })) },
    examples: [{ input: { location: "Velmora" }, output: { items: [{ lodgingId: "maison-ember", name: "Maison Ember" }] } }],
    handler: async () => ({ items: [] }),
  }) as Tool;

/** A commit that keeps every rule: what a rule about committing is broken from. */
const commit = (): Tool =>
  ({
    ...good(),
    name: "reserve_lodging",
    title: "Reserve lodging",
    description: "Reserve an offer for the signed-in user. Only when the user asked to book.",
    schemaOrg: { action: "ReserveAction", object: "LodgingReservation" },
    effect: "commit",
    hints: { readOnly: false, destructive: false, idempotent: false },
    consequential: true,
    requiresAuth: true,
    errors: ["UNAUTHORIZED", "SOLD_OUT"],
    input: { offerId: z.string() },
    output: { confirmationNumber: z.string() },
    examples: [{ input: { offerId: "of_1" }, output: { confirmationNumber: "LS-1" } }],
  }) as Tool;

const setOf = (tools: Tool[], more: Partial<Toolset<Ctx>> = {}): Toolset<unknown> => {
  const registry = new ToolRegistry<Ctx>({ vertical: "travel" });
  for (const tool of tools) registry.register(tool);
  return { id: "common@1", title: "Common tools", summary: "s", profile: "webmcp-common", serving: "envelope", errorCodes: { BAD_DATES: { code: "INVALID_ARGUMENT" }, SOLD_OUT: { code: "UNAVAILABLE" } }, tools: registry, ...more } as Toolset<unknown>;
};
const found = (set: Toolset<unknown>, as?: string) => lintToolset(set, profiles(), as).map((f) => `${f.level} ${f.rule} ${f.where}`);

describe("the webmcp-common profile", () => {
  it("finds nothing in a tool that keeps its rules, a read or a commit", () => {
    expect(found(setOf([good(), commit()]))).toEqual([]);
  });

  // The good read, with one thing changed.
  it.each<[string, Partial<Tool>, string[]]>([
    ["a verb outside the vocabulary", { name: "find_lodging" }, ["error name-verb find_lodging"]],
    ["a name that is not verb_noun in snake case", { name: "Search_Lodging" }, ["error cuj-v2 Search_Lodging", "error name-style Search_Lodging"]],
    ["no title", { title: undefined }, ["error cuj-v2 search_lodging", "warning title search_lodging"]],
    ["a description too short to say when", { description: "Search." }, ["error description search_lodging"]],
    ["a description past the most", { description: "x".repeat(BUDGETS.descriptionMax + 1) }, ["error description-long search_lodging"]],
    ["a description past the aim", { description: "x".repeat(BUDGETS.descriptionAim + 1) }, ["warning description-long search_lodging"]],
    ["no Schema.org mapping", { schemaOrg: undefined }, ["error schema-org search_lodging"]],
    ["a Schema.org object that is no type name", { schemaOrg: { action: "SearchAction", object: "lodging business" } }, ["error schema-org search_lodging", "warning noun-object search_lodging"]],
    ["a Schema.org action that is no action name", { schemaOrg: { action: "Search", object: "LodgingBusiness" } }, ["error schema-org search_lodging", "warning action-verb search_lodging"]],
    ["an action other than its verb's usual one", { schemaOrg: { action: "FindAction", object: "LodgingBusiness" } }, ["warning action-verb search_lodging"]],
    ["a noun that is not the type's, with no reason given", { schemaOrg: { action: "SearchAction", object: "Hotel" } }, ["warning noun-object search_lodging"]],
    ["consequential not stated", { consequential: undefined }, ["error posture-stated search_lodging"]],
    ["untrustedContent not stated", { untrustedContent: undefined }, ["error posture-stated search_lodging"]],
    ["a read said to be consequential", { consequential: true }, ["error posture-conflict search_lodging"]],
    ["a read verb on a tool that changes something", { effect: "change", hints: { readOnly: false, destructive: false, idempotent: false } }, ["error posture-verb search_lodging"]],
    ["an argument that is a secret", { input: { location: z.string().describe("City."), password: z.string().optional() } }, ["error param-sensitive search_lodging", "warning limit search_lodging"]],
    ["an argument not in camelCase", { input: { location: z.string().describe("City."), check_in: z.string().optional(), limit: z.number().max(50).optional() } }, ["error param-case search_lodging"]],
    ["an id not spelled …Id", { input: { location: z.string().describe("City."), lodgingID: z.string().optional(), limit: z.number().max(50).optional() } }, ["error param-id search_lodging"]],
    ["a required argument that does not say what it is", { input: { location: z.string(), limit: z.number().max(50).optional() }, examples: [{ input: { location: "Velmora" }, output: { items: [] } }] }, ["warning param-described search_lodging"]],
    ["a search that cannot be limited", { input: { location: z.string().describe("City.") } }, ["warning limit search_lodging"]],
    ["a limit that goes above fifty", { input: { location: z.string().describe("City."), limit: z.number().max(200).optional() } }, ["warning limit search_lodging"]],
    ["no word of what it answers with", { output: undefined }, ["error output-schema search_lodging"]],
    ["no example", { examples: [] }, ["error examples search_lodging"]],
    ["an example whose call does not fit the schema", { examples: [{ input: { city: "Velmora" }, output: { items: [] } }] }, ["error example-invalid search_lodging", "error example-invalid search_lodging"]],
    ["an example whose answer does not fit the schema", { examples: [{ input: { location: "Velmora" }, output: { items: [{ lodgingId: 7, name: "x" }] } }] }, ["error example-invalid search_lodging"]],
    ["other people's words not said to be", { output: { items: z.array(z.object({ lodgingId: z.string(), reviewBody: z.string() })) }, examples: [{ input: { location: "Velmora" }, output: { items: [] } }] }, ["error untrusted-content search_lodging"]],
    ["a whole card number in the answer", { output: { cardNumber: z.string() }, examples: [{ input: { location: "Velmora" }, output: { cardNumber: "x" } }] }, ["error answer-unmasked search_lodging"]],
    ["a sign-in said to be needed that is refused for nowhere", { requiresAuth: true }, ["error requires-auth search_lodging"]],
    ["a refusal for want of a sign-in that is not said", { errors: ["BAD_DATES", "UNAUTHORIZED"] }, ["error requires-auth search_lodging"]],
    ["a reason with no standard code", { errors: ["BAD_DATES", "TOO_FAR_AHEAD"] }, ["error error-codes search_lodging"]],
  ])("finds %s", (_what, change, findings) => {
    expect(found(setOf([{ ...good(), ...change } as Tool]))).toEqual(findings);
  });

  // The good commit, with one thing changed.
  it.each<[string, Partial<Tool>, string[]]>([
    ["a commit not said to be consequential", { consequential: false }, ["error posture-verb reserve_lodging"]],
    ["a commit verb on a tool that only reads", { effect: "read", hints: { readOnly: true, destructive: false, idempotent: true } }, ["error posture-conflict reserve_lodging", "error posture-verb reserve_lodging"]],
  ])("finds %s", (_what, change, findings) => {
    expect(found(setOf([{ ...commit(), ...change } as Tool]))).toEqual(findings);
  });

  it("does not ask every argument to say what it is: an optional one, an id, a limit and a short enum are plain from their names", () => {
    const quiet = { ...good(), input: { location: z.string().describe("City."), lodgingId: z.string(), maxPrice: z.number().optional(), sort: z.enum(["price_asc", "rating"]).optional(), limit: z.number().max(50).optional() }, examples: [{ input: { location: "Velmora", lodgingId: "x" }, output: { items: [] } }] } as Tool;
    expect(found(setOf([quiet]))).toEqual([]);
    // The same arguments under the sites' own conventions: each one is to be described.
    expect(found(setOf([quiet]), "cuj-v2")).toEqual(["error cuj-v2 search_lodging", "error cuj-v2 search_lodging", "error cuj-v2 search_lodging", "error cuj-v2 search_lodging"]);
  });

  it("counts what each kind of page registers, and warns past a dozen tools or about 3,500 tokens", () => {
    const many = Array.from({ length: 13 }, (_, i) => ({ ...good(), name: `get_thing_${String.fromCharCode(97 + i)}`, schemaOrg: { action: null, object: "Thing" }, pages: i === 0 ? ["*"] : ["busy"], input: {}, examples: [{ input: {}, output: { items: [] } }] }) as Tool);
    const quiet = { ...good(), pages: ["quiet"] } as Tool;
    const set = setOf([...many, quiet]);
    expect(pageLoads(set).map((load) => [load.page, load.tools])).toEqual([["busy", 13], ["quiet", 2]]);
    expect(found(set)).toEqual(["warning page-tools page busy"]);
    const wordy = { ...good(), input: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`filter${i}`, z.string().optional().describe("x".repeat(380))])), examples: [{ input: {}, output: { items: [] } }] } as Tool;
    expect(registrationTokens(wordy, true)).toBeGreaterThan(BUDGETS.tokensPerPage);
    expect(found(setOf([wordy]))).toEqual(["warning limit search_lodging", "warning page-tokens page *"]);
  });

  it("counts a tool's tokens as a quarter of the characters a browser is handed for it, hints stated or not", () => {
    const stated = registrationTokens(good(), true);
    const whenTrue = registrationTokens(good(), false);
    // The two differ by the two hints that are false, 55 characters of them: 13 or 14 tokens, as the quarter falls.
    expect([13, 14]).toContain(stated - whenTrue);
    expect(whenTrue).toBeGreaterThan(40);
  });

  it("holds the vocabulary's verbs to what each says: a read verb only reads, and none both reads and commits", () => {
    for (const [verb, says] of Object.entries(VERBS)) expect([verb, says.readOnly && says.consequential === true]).toEqual([verb, false]);
    expect([VERBS.search?.readOnly, VERBS.reserve?.consequential, VERBS.update?.consequential, VERBS.book]).toEqual([true, true, null, undefined]);
  });
});

describe("a toolset and its profile", () => {
  it("is held to the profile it names, and can be read against another", () => {
    const native = setOf([{ ...good(), name: "search_stays", schemaOrg: undefined, consequential: undefined, untrustedContent: undefined, examples: undefined, input: { city: z.string().describe("the city"), limit: z.number().max(50).optional().describe("how many") } } as Tool], { profile: "cuj-v2", serving: "described" });
    expect(found(native)).toEqual([]);
    expect(found(native, "webmcp-common")).toEqual(["error schema-org search_stays", "error posture-stated search_stays", "error posture-stated search_stays", "error examples search_stays"]);
  });

  it("says so of a profile there is none of", () => {
    expect(lintToolset(setOf([good()], { profile: "house-style" }), profiles())).toEqual([{ level: "error", rule: "profile", where: "common@1", message: 'no profile "house-style" (there are: cuj-v2, webmcp-common)' }]);
  });

  it("asks an envelope toolset for a standard code for every reason, and a described one for none", () => {
    const set = setOf([commit()], { errorCodes: {} });
    expect(found(set)).toEqual(["error error-codes reserve_lodging"]);
    expect(found({ ...set, serving: "described" })).toEqual([]);
  });
});
