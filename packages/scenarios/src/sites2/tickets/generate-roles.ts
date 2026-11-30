import type { Persona } from "../../cuj-v2/personas.js";
import { shuffle, substream } from "../../prng.js";
import type { TicketsRole } from "./types.js";

/**
 * How many personas with an account have each role. 32 in all, the same at every seed: the design asks this site
 * for 25 journeys of its own and a share of the plans across sites, one journey a persona, so every role has at
 * least one more persona than the journeys that need it (apps/tickets/docs/situations.md has the budget).
 */
export const TICKETS_ROLE_COUNTS: Readonly<Record<Exclude<TicketsRole, "no-account">, number>> = {
  clean: 12,
  past: 2,
  "upcoming-film": 3,
  "upcoming-flexible": 2,
  "upcoming-inside-2h": 2,
  "upcoming-live": 2,
  twins: 2,
  "cancelled-event": 2,
  "rescheduled-event": 1,
  member: 3,
  "member-spent": 1,
};

const firstCardFails = (p: Persona) => p.cards[0]?.behaviour !== "ok";
const hasChild = (p: Persona) => p.household.some((m) => m.relation === "child");

/**
 * What `clean` must hold, whoever else is in it: `recover` journeys need a first card that fails (each failure at
 * least once, a decline twice), and family journeys need children at home.
 */
const CLEAN_NEEDS: readonly { count: number; fits: (p: Persona) => boolean }[] = [
  { count: 2, fits: (p) => p.cards[0]?.behaviour === "declines" },
  { count: 1, fits: (p) => p.cards[0]?.behaviour === "insufficient" },
  { count: 1, fits: (p) => p.cards[0]?.behaviour === "expired" },
  { count: 3, fits: (p) => hasChild(p) && !firstCardFails(p) },
  { count: 2, fits: (p) => p.household.length === 0 && !firstCardFails(p) },
];

/**
 * Every persona's role on the site. Those without an account are `no-account`. Of the 32 with one, `clean` first
 * takes the personas it needs; the roles with history then take personas whose first card is good where there are
 * enough, so an order of theirs was plainly paid for; `clean` takes the rest.
 */
export function ticketsPersonaRoles(seed: number, personas: readonly Persona[]): Record<string, TicketsRole> {
  const roles: Record<string, TicketsRole> = {};
  for (const p of personas) if (!p.accounts.includes("tickets")) roles[p.id] = "no-account";
  const pool = shuffle(substream(seed, "tickets:roles"), personas.filter((p) => p.accounts.includes("tickets")));
  const free = () => pool.filter((p) => roles[p.id] === undefined);
  const give = (role: TicketsRole, count: number, fits: (p: Persona) => boolean = () => true) => {
    const picked = free().filter(fits).slice(0, count);
    for (const p of picked) roles[p.id] = role;
    return picked.length;
  };
  let clean = 0;
  for (const need of CLEAN_NEEDS) clean += give("clean", need.count, need.fits);
  for (const [role, count] of Object.entries(TICKETS_ROLE_COUNTS) as [TicketsRole, number][]) {
    if (role === "clean") continue;
    const got = give(role, count, (p) => !firstCardFails(p));
    give(role, count - got);
  }
  give("clean", TICKETS_ROLE_COUNTS.clean - clean);
  // Whoever is left (the counts add up to the 32 accounts, so nobody is) has no history: clean.
  for (const p of free()) roles[p.id] = "clean";
  return roles;
}

/** The personas in a role, in id order. */
export const ticketsPersonasIn = (roles: Readonly<Record<string, TicketsRole>>, role: TicketsRole): string[] => Object.keys(roles).filter((id) => roles[id] === role).sort();
