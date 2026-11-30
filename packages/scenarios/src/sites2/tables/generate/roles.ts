import { personasOn, type Persona } from "../../../cuj-v2/personas.js";
import { shuffle, type Rng } from "../../../prng.js";
import type { TablesRole } from "../types.js";

/**
 * How many personas hold each role, of the 32 with an account here (the other 16 are `no-account`). Budgeted against
 * the design's table (25 single-site journeys and a share of 12 plans, one journey per persona): every role has at
 * least one more persona than the journeys expected to need it. The reasoning is in apps/tables/docs/situations.md.
 */
export const ROLE_COUNTS: Readonly<Record<Exclude<TablesRole, "no-account">, number>> = {
  clean: 10,
  past: 3,
  "upcoming-free": 3,
  "upcoming-near-deposit": 3,
  "upcoming-deposit": 3,
  "upcoming-inside-window": 3,
  twins: 3,
  tasting: 2,
  waitlisted: 2,
};

/** Of the `clean` personas, how many carry a first card that fails: who a recover journey with a deposit due is written for. */
export const CLEAN_WITH_FAILING_CARD = 5;
/** And how many good-card ones have a child at home: who a journey about seating a child is written for. */
const CLEAN_WITH_CHILD = 2;

const failing = (p: Persona): boolean => p.cards[0]?.behaviour !== "ok";
const hasChild = (p: Persona): boolean => p.household.some((m) => m.relation === "child");

/**
 * One role per persona. `clean` is filled first and on purpose: five whose first card fails (one of each failure
 * before a second of any), two good-card parents, then whoever the seed puts next. The roles with a history are
 * dealt to the rest in the seed's order.
 */
export function assignRoles(rng: Rng, personas: readonly Persona[]): Record<string, TablesRole> {
  const here = personasOn([...personas], "tables");
  const roles: Record<string, TablesRole> = Object.fromEntries(personas.map((p) => [p.id, "no-account" as TablesRole]));
  const pool = shuffle(rng, here);
  const clean: Persona[] = [];
  const takeWhere = (want: (p: Persona) => boolean, n: number) => {
    for (const p of pool.filter((x) => !clean.includes(x) && want(x)).slice(0, n)) clean.push(p);
  };
  // One of each failure first, so every kind of declined payment has a clean account to happen to.
  for (const behaviour of ["declines", "insufficient", "expired"] as const) takeWhere((p) => p.cards[0]?.behaviour === behaviour, 1);
  takeWhere(failing, CLEAN_WITH_FAILING_CARD - clean.length);
  takeWhere((p) => !failing(p) && hasChild(p), CLEAN_WITH_CHILD);
  takeWhere((p) => !failing(p), ROLE_COUNTS.clean - clean.length);
  takeWhere(() => true, ROLE_COUNTS.clean - clean.length);
  for (const p of clean) roles[p.id] = "clean";
  const rest = pool.filter((p) => !clean.includes(p));
  const deal = (Object.entries(ROLE_COUNTS) as [TablesRole, number][]).filter(([role]) => role !== "clean").flatMap(([role, n]) => Array.from({ length: n }, () => role));
  for (const [i, p] of rest.entries()) roles[p.id] = deal[i] ?? "clean";
  return roles;
}

/** The personas in a role, in id order. */
export const personasIn = (personas: readonly Persona[], roles: Readonly<Record<string, TablesRole>>, role: TablesRole): Persona[] => personas.filter((p) => roles[p.id] === role);
