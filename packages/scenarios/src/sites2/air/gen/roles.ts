import type { Persona } from "../../../cuj-v2/personas.js";
import { shuffle, type Rng } from "../../../prng.js";
import { AIR_ROLES, type AirRole } from "../types.js";

/**
 * How many personas hold each role, of the 32 with an account. Budgeted against the design's table: the site
 * carries 25 journeys of its own and a share of the 12 plans, one journey per persona, with spares in every role.
 * `failing` of a role's personas are ones whose first saved card fails (a declined, short or expired card): a
 * recover journey needs them among the clean, and a change paid with the wrong card needs them among the changeable.
 * `families` are ones who live with a child, for the bookings a family makes.
 */
export const ROLE_PLAN: readonly { role: AirRole; count: number; failing?: number; families?: number }[] = [
  { role: "clean", count: 12, failing: 5, families: 3 },
  { role: "upcoming-standard", count: 3, failing: 1, families: 1 },
  { role: "upcoming-flex", count: 2, failing: 1 },
  { role: "tier", count: 3, families: 1 },
  { role: "twins", count: 3 },
  { role: "disrupted", count: 3 },
  { role: "upcoming-fresh", count: 2 },
  { role: "upcoming-basic", count: 2 },
  { role: "imminent", count: 1 },
  { role: "past", count: 1 },
];

export const firstCardFails = (p: Persona): boolean => p.cards[0]?.behaviour !== "ok";
export const hasChild = (p: Persona): boolean => p.household.some((m) => m.relation === "child");

/**
 * Every persona's role on the site: `no-account` for the sixteen without one, and the plan's roles dealt to the
 * thirty-two with one, in the seed's order. The quotas are met first (failing first cards, then families), so what
 * a journey needs of a role is there at every seed.
 */
export function rolesOf(rng: Rng, personas: readonly Persona[]): Record<string, AirRole> {
  const roles: Record<string, AirRole> = Object.fromEntries(personas.map((p) => [p.id, "no-account" as AirRole]));
  const pool = shuffle(rng, personas.filter((p) => p.accounts.includes("air")));
  const take = (wanted: (p: Persona) => boolean): Persona | undefined => {
    const at = pool.findIndex(wanted);
    return at < 0 ? undefined : pool.splice(at, 1)[0];
  };
  const dealt = new Map<AirRole, Persona[]>(ROLE_PLAN.map((r) => [r.role, []]));
  const deal = (role: AirRole, wanted: (p: Persona) => boolean) => {
    const persona = take(wanted);
    if (persona) dealt.get(role)!.push(persona);
  };
  // The scarce ones first: a first card that fails, then a child at home (with a card that works, so a family's booking is about the family).
  for (const plan of ROLE_PLAN) for (let n = plan.failing ?? 0; n > 0; n--) deal(plan.role, firstCardFails);
  for (const plan of ROLE_PLAN) for (let n = plan.families ?? 0; n > 0; n--) deal(plan.role, (p) => hasChild(p) && !firstCardFails(p));
  for (const plan of ROLE_PLAN) while (dealt.get(plan.role)!.length < plan.count && pool.length > 0) deal(plan.role, () => true);
  for (const [role, held] of dealt) for (const p of held) roles[p.id] = role;
  return roles;
}

/** The personas in a role, in id order. */
export const personasIn = (personas: readonly Persona[], roles: Readonly<Record<string, AirRole>>, role: AirRole): Persona[] => personas.filter((p) => roles[p.id] === role);

export { AIR_ROLES };
