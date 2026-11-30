/**
 * A journey's level, derived, never written (docs/scenarios/cuj-v2-design.md,
 * section 6): the properties below are counted, each adds its points, and the
 * total gives the level. v1's `levelOf`, generalised: where v1 had one rule
 * per level over nine sites' tasks, thirteen areas need a scale every area
 * can be read on, so that a conversation of four prompts and a plan over two
 * sites can both be "medium" and neither can be "easy".
 *
 * Two kinds of property:
 *   - what the REFERENCE SOLUTION shows (sites, steps, reads, writes, a
 *     refusal recovered from): the builder counts them off the declared calls
 *     (./solution.mjs), and the integrity proof counts them again live;
 *   - what the TEMPLATE declares because no call shows it (constraints, a
 *     policy that decides the outcome, a tempting near miss), each of which
 *     the builder holds to its prompts or to a probe.
 *
 *   pointsOf(props) → [{ key, points, text }]   the properties that scored
 *   levelOf(props)  → { level, points }
 */
import { LEVELS } from "./table.mjs";

const band = (n, bands) => bands.find(([lo, hi]) => n >= lo && n <= hi)?.[2] ?? 0;
const many = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** The scale. A registry: a property is one entry here, never a branch in `levelOf`. */
export const LEVEL_PROPERTIES = [
  { key: "sites", says: "sites the reference solution touches (the inbox is not one)", points: (p) => band(p.sites.length, [[2, 2, 1], [3, 9, 2]]), text: (p) => many(p.sites.length, "site"), scale: "two: 1; three: 2" },
  { key: "steps", says: "prompts", points: (p) => band(p.steps, [[3, 5, 1], [6, 8, 2]]), text: (p) => many(p.steps, "prompt"), scale: "3 to 5: 1; 6 to 8: 2" },
  { key: "reads", says: "lookups the reference solution makes (a search, a list, one entity, a quote)", points: (p) => band(p.reads, [[4, 7, 1], [8, 999, 2]]), text: (p) => many(p.reads, "lookup"), scale: "4 to 7: 1; 8 or more: 2" },
  { key: "writes", says: "changes the reference solution makes that the site keeps", points: (p) => band(p.writes, [[2, 3, 1], [4, 999, 2]]), text: (p) => many(p.writes, "change"), scale: "2 or 3: 1; 4 or more: 2" },
  { key: "constraints", says: "requirements what is wanted must be found by, each said in a prompt", points: (p) => band(p.constraints, [[2, 3, 1], [4, 99, 2]]), text: (p) => many(p.constraints, "requirement"), scale: "2 or 3: 1; 4 or more: 2" },
  { key: "policy", says: "a policy on the site's policy pages decides the outcome", points: (p) => (p.policy ? 1 : 0), text: () => "a policy decides the outcome", scale: "1" },
  { key: "tempting", says: "a tempting option fails one requirement", points: (p) => (p.tempting ? 1 : 0), text: () => "a tempting near miss", scale: "1" },
  { key: "recovered", says: "the reference solution is refused once part-way, then goes through", points: (p) => (p.recovered ? 1 : 0), text: () => "a failure to recover from", scale: "1" },
];

/** The totals each level takes. */
export const LEVEL_BANDS = [
  { level: "easy", from: 0, to: 0 },
  { level: "medium", from: 1, to: 2 },
  { level: "hard", from: 3, to: 4 },
  { level: "very-hard", from: 5, to: Number.POSITIVE_INFINITY },
];

export const pointsOf = (props) => LEVEL_PROPERTIES.map((prop) => ({ key: prop.key, points: prop.points(props), text: prop.text(props) })).filter((x) => x.points > 0);

export function levelOf(props) {
  const points = pointsOf(props).reduce((n, x) => n + x.points, 0);
  const { level } = LEVEL_BANDS.find((b) => points >= b.from && points <= b.to);
  return { level, points };
}

/** The scale in words, for the generated description. */
export const LEVEL_TEXT = {
  easy: "No points: one site, one or two prompts, at most one change and three lookups, what is wanted is named or found by one requirement, no policy decides and nothing fails.",
  medium: "One or two points.",
  hard: "Three or four points.",
  "very-hard": "Five points or more.",
};
if (JSON.stringify(Object.keys(LEVEL_TEXT)) !== JSON.stringify(LEVELS)) throw new Error("levels.mjs and table.mjs name different levels");
