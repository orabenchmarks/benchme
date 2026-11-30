/**
 * What the plan journeys (cuj-v2's `plan` focus area: one errand over two or three sites) share: who may be asked,
 * the card a person pays with, how a time and a day are said, and the rows of every site indexed once (`indexPlan`).
 *
 * A plan is asked by a persona none of its sites has used (tools/intent-corpus/cuj2/personas.mjs), and the sites'
 * own modules are listed before this one and claim first. So a plan's `needs` are role SETS, as loose as the plan
 * allows: on a site where the plan books something new, any role of an account whose history the plan does not
 * touch; on a site where it acts on what the person already holds, the roles that hold it.
 *
 * Each site's part of a plan is worked out by the site's own rules (packages/scenarios, sites2/<site>), through the
 * helpers beside this file, one per site: ./air.mjs, ./stays.mjs, ./tables.mjs, ./tickets.mjs, ./care.mjs,
 * ./market.mjs. Nothing a key expects is typed in.
 */
import { AIR_ROLES, CARE_ROLES, MARKET_ROLE_PLAN, STAYS_ROLES, TICKETS_ROLES, TablesTypes } from "../../../../../packages/scenarios/dist/index.js";
import { addDays, dayOf, savedMethod } from "../../kit.mjs";

export const PLAN = "plan";

/** Every role a site gives, and those of an account (all but `no-account`). */
const ALL_ROLES = {
  air: [...AIR_ROLES],
  stays: [...STAYS_ROLES],
  tables: [...TablesTypes.TABLES_ROLES],
  tickets: [...TICKETS_ROLES],
  care: [...CARE_ROLES],
  market: [...new Set(MARKET_ROLE_PLAN.map(([role]) => role)), "no-account"],
};
/**
 * The roles a site gives at some seeds only: the stays personas whose change or cancel fails once (a declared fault's;
 * seeds 5, 9, 15, 17 and 30 of the first thirty give no one one of them). The builder refuses a template that names a
 * role its seed gives no one, so a plan's role sets leave these out: a plan never needs that history.
 */
const SOME_SEEDS = { stays: ["change-fails-once", "cancel-fails-once"] };
const always = (site) => ALL_ROLES[site].filter((r) => !SOME_SEEDS[site]?.includes(r));
/** The roles of someone with an account on `site`, less the ones named. */
export const accountRoles = (site, ...except) => always(site).filter((r) => r !== "no-account" && !except.includes(r));
/** Every role a site gives, less the ones named: an account or none (a plan that signs up where there is none). */
export const anyRole = (site, ...except) => always(site).filter((r) => !except.includes(r));

/** A date `n` days after the world's today. */
export const dayAt = (world, n) => addDays(world.today, n);
/** The weekday of a date, 0 Sunday to 6 Saturday. */
export const weekday = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();
/** The first date from `from` (inclusive) that falls on `wd` (0 Sunday). */
export function nextWeekday(from, wd) {
  let d = from;
  while (weekday(d) !== wd) d = addDays(d, 1);
  return d;
}
/** Minutes since midnight of "HH:MM", and back. */
export const minutesOf = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const clockOf = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
/** "6:30 in the evening": a time as a person says it. */
export function timeText(time) {
  const [h, m] = time.split(":").map(Number);
  const part = h < 12 ? "in the morning" : h < 18 ? "in the afternoon" : "in the evening";
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${part}`;
}
/** "6:30": a time as a person says it when the part of the day is already said. */
export const clockText = (time) => {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")}`;
};
/** "Friday 9 April": a day as a person says it. */
export { dayOf };

/**
 * The card a plan pays with: the one a site lists first when it works ("the card I usually use"), else the first of
 * theirs that does, named by its label. A plan is not a recovery: a card that fails is never its subject.
 */
export function cardFor(persona) {
  const first = persona.cards[0];
  const card = first.behaviour === "ok" ? first : persona.cards.find((c) => c.behaviour === "ok");
  return { card, methodId: savedMethod(persona, card), words: card === first ? "the card I usually use" : `my ${card.label}` };
}

/** An adult of the persona's household, or a child of it, with their age on a date. */
export const ageOn = (birthDate, date) => Number(date.slice(0, 4)) - Number(birthDate.slice(0, 4)) - (date.slice(5) < birthDate.slice(5) ? 1 : 0);
export const childrenOf = (persona, date) => persona.household.filter((m) => m.relation === "child").map((m) => ({ ...m, age: ageOn(m.birthDate, date) }));
export const partnerOf = (persona) => persona.household.find((m) => m.relation === "partner") ?? null;
export const firstName = (name) => name.split(" ")[0];

/** Money as a person writes it, to the cent where there are cents. */
export const usd = (n) => Math.round(n * 100) / 100;
/** A budget a person would state: the amount rounded up to the next `step` dollars. */
export const budgetOver = (amount, step = 25) => Math.ceil((amount + 0.01) / step) * step;
