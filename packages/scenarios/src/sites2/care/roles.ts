import type { Persona } from "../../cuj-v2/personas.js";
import { shuffle, substream } from "../../prng.js";
import type { CareRole } from "./types.js";

/**
 * Every persona's one role on the site: what their history here is for. 32 have an account and 16 have none; the
 * counts below are the same at every seed, and which persona holds which role is the seed's.
 *
 * `card` is what the role asks of the card the site lists first (`card-1`): a role whose journeys pay, or are
 * charged a fee, has a good one, so a declined card is a journey's subject only where the role says so.
 */
type RoleSpec = { role: Exclude<CareRole, "no-account">; count: number; card: "good" | "fails" | "any"; child?: "needs" };

/** In the order they are filled: the roles that are choosy about who can hold them first. */
export const CARE_ROLE_PLAN: readonly RoleSpec[] = [
  { role: "card-fails", count: 3, card: "fails" },
  { role: "parent", count: 4, card: "good", child: "needs" },
  { role: "twins", count: 1, card: "any", child: "needs" },
  { role: "clean", count: 5, card: "good" },
  { role: "uninsured", count: 2, card: "good" },
  { role: "referral-on-file", count: 2, card: "good" },
  { role: "upcoming-inside-24h", count: 2, card: "good" },
  { role: "upcoming-video", count: 2, card: "good" },
  { role: "twins", count: 2, card: "any" },
  { role: "upcoming-free", count: 3, card: "any" },
  { role: "refill-due", count: 2, card: "any" },
  { role: "refill-too-early", count: 2, card: "any" },
  { role: "referral-expired", count: 2, card: "any" },
];

/** How many personas hold each role with an account: 32 in all. */
export function careRoleCounts(): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const spec of CARE_ROLE_PLAN) counts[spec.role] = (counts[spec.role] ?? 0) + spec.count;
  return counts;
}

const firstCard = (p: Persona): string => p.cards[0]?.behaviour ?? "ok";
const hasChild = (p: Persona): boolean => p.household.some((m) => m.relation === "child");

export interface CareRoleAssignment {
  /** One role per persona, by persona id. */
  roles: Record<string, CareRole>;
  /** The personas of each role, in the order they were given it: `of("twins")[0]` is the first twin. */
  of: (role: CareRole) => Persona[];
}

/**
 * Gives every persona a role. The three `card-fails` personas carry one failure each (declines, insufficient funds,
 * expired). The roles that take any card are filled last, with the personas whose first card fails before the
 * others, so those people land where nothing is paid.
 */
export function assignCareRoles(seed: number, personas: readonly Persona[]): CareRoleAssignment {
  const rng = substream(seed, "care:roles");
  let pool = shuffle(rng, personas.filter((p) => p.accounts.includes("care")));
  const held = new Map<CareRole, Persona[]>();
  const give = (role: CareRole, who: Persona | undefined) => {
    if (!who) throw new Error(`care: nobody left for the role ${role}`);
    pool = pool.filter((p) => p.id !== who.id);
    held.set(role, [...(held.get(role) ?? []), who]);
  };

  for (const spec of CARE_ROLE_PLAN) {
    for (let i = 0; i < spec.count; i++) {
      const fits = (p: Persona) => !spec.child || hasChild(p);
      if (spec.role === "card-fails") {
        // One of each failure, in the order the contract lists them.
        const kind = (["declines", "insufficient", "expired"] as const)[i];
        give(spec.role, pool.find((p) => firstCard(p) === kind) ?? pool.find((p) => firstCard(p) !== "ok"));
      } else if (spec.card === "good") {
        give(spec.role, pool.find((p) => fits(p) && firstCard(p) === "ok") ?? pool.find(fits));
      } else {
        give(spec.role, pool.find((p) => fits(p) && firstCard(p) !== "ok") ?? pool.find(fits));
      }
    }
  }
  if (pool.length > 0) throw new Error(`care: ${pool.length} personas with an account were given no role`);

  const roles: Record<string, CareRole> = {};
  for (const p of personas) roles[p.id] = "no-account";
  for (const [role, list] of held) for (const p of list) roles[p.id] = role;
  return { roles, of: (role) => held.get(role) ?? [] };
}
