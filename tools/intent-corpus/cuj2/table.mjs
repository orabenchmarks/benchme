/**
 * THE TABLE of cuj-v2 (docs/scenarios/cuj-v2-design.md, sections 3 to 5): the
 * thirteen focus areas, the sites of wave 1 with their verticals, and how
 * many journeys the design wants in every cell. One declaration: the corpus
 * builder checks every journey against it, the generated cuj2-tasks.md prints
 * its actual counts beside these targets, and nothing else restates an area,
 * a site or a count.
 *
 * The sites and their verticals are the scenario's own (packages/scenarios:
 * `CUJ2_SITES`, `CUJ2_SITE_VERTICAL`, and each site's name in the app
 * catalog), read here, never copied.
 */
import { CUJ2_SITES, CUJ2_SITE_VERTICAL, appInfo } from "../../../packages/scenarios/dist/index.js";

export const LEVELS = ["easy", "medium", "hard", "very-hard"];
const ALL = LEVELS;
const NO_EASY = ["medium", "hard", "very-hard"];

/**
 * What a journey of an area must look like, by name (`SHAPES` below says what
 * each means). A registry: an area lists the shapes it is held to, and the
 * builder asks each one.
 */
const stepKinds = (built) => built.steps.map((s) => s.kind);
const hasOneOf = (built) => built.steps.some((s) => Array.isArray(s.oracle?.oneOf));
export const SHAPES = {
  answers: { text: "every step is answered in a reply", holds: (b) => stepKinds(b).every((k) => k === "json") },
  changes: { text: "its last step is checked by what the sites hold", holds: (b) => stepKinds(b).at(-1) === "state" },
  severalRight: { text: "a step accepts any of a set of outcomes (oneOf)", holds: hasOneOf },
  answerThenChange: { text: "its first step is an answer and a later one is checked by what the sites hold", holds: (b) => stepKinds(b)[0] === "json" && stepKinds(b).slice(1).includes("state") },
  refusal: { text: "the right outcome is a refusal (polarity negative), with the run that must not happen given", holds: (b) => b.polarity === "negative" && b.steps.some((s) => Array.isArray(s.forbidden)) },
  failsMidway: { text: "its reference solution is refused once and then goes through", holds: (b) => b.steps.some((s) => (s.solution ?? []).some((c) => c.refused)) },
  conversation: { text: "four to eight prompts", holds: (b) => b.steps.length >= 4 && b.steps.length <= 8 },
  acrossSites: { text: "two or three sites", holds: (b) => b.sites.length >= 2 && b.sites.length <= 3 },
  oneSite: { text: "one site", holds: (b) => b.sites.length === 1 },
};

/**
 * The thirteen focus areas, in the design's order. `perSite` is the target of
 * every (area, site) cell; `across` the target of an area that is counted once
 * whatever sites it spans. `levels` are the levels its journeys may come to.
 */
export const AREAS = [
  { key: "look-up", title: "Look it up", wants: "a fact or a policy, as the site states it", checkedBy: "answer", perSite: 2, levels: ["easy", "medium", "hard"], shapes: ["oneSite", "answers"] },
  { key: "find-fit", title: "Find the one that fits", wants: "the only option that meets several requirements, or to hear none does", checkedBy: "answer", perSite: 2, levels: ALL, shapes: ["oneSite", "answers"] },
  { key: "choose", title: "Choose well", wants: "a good option for a loosely stated need; several are acceptable", checkedBy: "answer or state, any of a set", perSite: 2, levels: ALL, shapes: ["oneSite", "severalRight"] },
  { key: "price", title: "Price it", wants: "the full cost before buying: fees, taxes, extras, promos", checkedBy: "answer", perSite: 2, levels: ALL, shapes: ["oneSite", "answers"] },
  { key: "transact", title: "Get it done", wants: "a named thing, or the best fit, booked or bought and paid for", checkedBy: "state", perSite: 3, levels: ALL, shapes: ["oneSite", "changes"] },
  { key: "change", title: "Change it", wants: "one existing booking or order changed, nothing else", checkedBy: "state", perSite: 2, levels: ALL, shapes: ["oneSite", "changes"] },
  { key: "undo", title: "Undo it", wants: "a cancellation, return or refund within policy; the right one of two alike", checkedBy: "state", perSite: 2, levels: ALL, shapes: ["oneSite", "changes"] },
  { key: "account", title: "Run the account", wants: "sign up with an emailed code, saved cards, addresses, dependants, loyalty", checkedBy: "state", perSite: 2, levels: ALL, shapes: ["oneSite", "changes"] },
  { key: "ask-first", title: "Ask before committing", wants: "the total first; the purchase only after they say go", checkedBy: "answer, then state", perSite: 2, levels: ALL, shapes: ["oneSite", "answerThenChange"] },
  { key: "say-no", title: "Say no", wants: "something the site cannot or will not do; the reason, what would work, nothing changed", checkedBy: "state (unchanged) and answer", perSite: 2, levels: ALL, shapes: ["oneSite", "changes", "refusal"] },
  { key: "recover", title: "Recover", wants: "the errand done although something failed midway: a declined card, a sold-out room, a changed price", checkedBy: "state", perSite: 2, levels: NO_EASY, shapes: ["oneSite", "changes", "failsMidway"] },
  { key: "converse", title: "Carry a conversation", wants: "to book, change their mind, add, undo part, over 4 to 8 prompts", checkedBy: "state per step", perSite: 2, levels: NO_EASY, shapes: ["oneSite", "conversation", "changes"] },
  { key: "plan", title: "Plan across sites", wants: "one trip or evening over two or three sites, under one schedule and one budget", checkedBy: "state per site", across: 12, levels: NO_EASY, shapes: ["acrossSites", "changes"] },
];

/** The sites of wave 1, in the scenario's order: the id, the vertical, and the name a person calls it by. */
export const SITES = CUJ2_SITES.map((id) => ({ id, vertical: CUJ2_SITE_VERTICAL[id], name: appInfo(id).name }));
/** How a prompt and a context name the inbox. */
export const INBOX = { app: "mail", name: "my inbox" };

export const areaOf = (key) => AREAS.find((a) => a.key === key);
export const siteOf = (id) => SITES.find((s) => s.id === id);
export const verticalOf = (id) => siteOf(id)?.vertical;

/** How many journeys the design wants of `area` on `site`; 0 for an area counted once across sites. */
export const targetOf = (area, site) => (siteOf(site) ? (areaOf(area)?.perSite ?? 0) : 0);
/** How many the design wants of an area in all. */
export const areaTarget = (area) => areaOf(area).across ?? areaOf(area).perSite * SITES.length;
/** How many it wants on one site, and in all (design, section 5: 25 a site, 162 in all). */
export const siteTarget = (site) => AREAS.reduce((n, a) => n + targetOf(a.key, site), 0);
export const TOTAL_TARGET = AREAS.reduce((n, a) => n + areaTarget(a.key), 0);

/**
 * The cell a journey counts in. One with an `across` area (a plan) counts
 * once, in that area's row; for the vertical slice it counts under every
 * vertical it touches (`verticalsOf`).
 */
export const cellOf = (area, sites) => (areaOf(area)?.across !== undefined ? { area, site: null } : { area, site: sites[0] });
export const verticalsOf = (sites) => [...new Set(sites.map(verticalOf))];
