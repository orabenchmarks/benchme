import { STREET_KINDS, STREET_NAMES } from "../../cuj-v2/persona-names.js";
import { personasOn, type Persona } from "../../cuj-v2/personas.js";
import type { World } from "../../cuj-v2/world.js";
import { int, pick, shuffle, substream } from "../../prng.js";
import type { MarketAddress, MarketRole } from "./types.js";

/**
 * How many of the 32 personas with an account have each role, at every seed. The store carries 25 journeys of its
 * own and a share of the plans across sites, one journey per persona. `clean` is the largest because most errands
 * that buy something start from an account with nothing in the way; every other role has at least one more persona
 * than the journeys that need it (apps/market/docs/situations.md has the budget). The 16 personas without an
 * account take the errands that need none, and the ones that begin by signing up.
 */
export const MARKET_ROLE_PLAN: readonly (readonly [MarketRole, number])[] = [
  ["clean", 9],
  ["basket-started", 2],
  ["order-processing", 4],
  ["order-shipped", 2],
  ["delivered-returnable", 3],
  ["delivered-outside-window", 2],
  ["delivered-final-sale", 2],
  ["twins", 3],
  ["gift-card", 3],
  ["store-credit", 2],
];
/** Of the `clean` personas, how many have a first card that fails: who a `recover` journey with a declined card is asked by. */
export const MARKET_CLEAN_WITH_FAILING_CARD = 4;

export interface MarketCast {
  roles: Record<string, MarketRole>;
  /** The personas of each role, in the order the role's history is dealt to them. */
  byRole: Record<MarketRole, Persona[]>;
}

/**
 * One role per persona. The 16 without an account are `no-account`. Of the 32 with one, four whose first card
 * fails are `clean` (one of each failure) beside five whose first card works, and the rest are dealt the plan's
 * other roles in a seeded order.
 */
export function marketCast(seed: number, personas: readonly Persona[]): MarketCast {
  const rng = substream(seed, "market:roles");
  const holders = shuffle(rng, personasOn(personas, "market"));
  const failing = holders.filter((p) => p.cards[0]?.behaviour !== "ok");
  // One of each failure first, so a declined, an out-of-funds and an expired first card each have a clean persona.
  const kinds = [...new Set(failing.map((p) => p.cards[0]?.behaviour))];
  const firstOfEach = kinds.map((k) => failing.find((p) => p.cards[0]?.behaviour === k) as Persona);
  const cleanFailing = [...firstOfEach, ...failing.filter((p) => !firstOfEach.includes(p))].slice(0, MARKET_CLEAN_WITH_FAILING_CARD);
  const rest = holders.filter((p) => !cleanFailing.includes(p));

  const byRole = Object.fromEntries([...MARKET_ROLE_PLAN.map(([role]) => [role, [] as Persona[]]), ["no-account", personas.filter((p) => !p.accounts.includes("market"))]]) as Record<MarketRole, Persona[]>;
  byRole.clean.push(...cleanFailing);
  // The other clean personas pay with a first card that works, so exactly four of the nine meet a failing one.
  const works = (p: Persona) => p.cards[0]?.behaviour === "ok";
  for (const [role, count] of MARKET_ROLE_PLAN) {
    while (byRole[role].length < count) {
      const at = role === "clean" ? rest.findIndex(works) : 0;
      byRole[role].push(...rest.splice(Math.max(at, 0), 1));
    }
  }
  const roles: Record<string, MarketRole> = {};
  for (const [role, cast] of Object.entries(byRole) as [MarketRole, Persona[]][]) for (const p of cast) roles[p.id] = role;
  return { roles, byRole };
}

const key = (personaId: string): string => personaId.replace(/[^a-z0-9]/gi, "");
export const marketAddressId = (personaId: string, which: string): string => `addr_${key(personaId)}_${which}`;
/** A persona's card as the store's saved method: the kit's own derivation (`personaMethodId`), which a test holds this to. */
export const marketMethodId = (personaId: string, cardId: string): string => `pm_${key(personaId)}${cardId.replace(/^card-/, "c")}`;

/**
 * A persona's saved addresses: home (their own, the default) and, by their place in their role, a parcel locker, a
 * work address and an address in another city. Dealt by position and not by chance, so every role has personas with
 * a locker (no express there) and with a second city (another tax rate) at every seed.
 */
export function marketAddresses(seed: number, cast: MarketCast, world: World): MarketAddress[] {
  const out: MarketAddress[] = [];
  for (const [role, people] of Object.entries(cast.byRole) as [MarketRole, Persona[]][]) {
    if (role === "no-account") continue;
    for (const [k, p] of people.entries()) {
      const rng = substream(seed, `market:addresses:${p.id}`);
      const email = p.email.toLowerCase();
      const street = () => `${int(rng, 1, 180)} ${pick(rng, STREET_NAMES)} ${pick(rng, STREET_KINDS)}`;
      const postcode = () => String(int(rng, 10000, 99999));
      const city = world.cities.find((c) => c.name === p.homeCity) ?? world.cities[0]!;
      const base = { email, recipient: p.name, isDefault: false };
      out.push({ ...base, id: marketAddressId(p.id, "home"), label: "Home", line1: p.address.line1, city: p.address.city, postcode: p.address.postcode, kind: "home", isDefault: true });
      if (k % 2 === 0) out.push({ ...base, id: marketAddressId(p.id, "locker"), label: "Parcel locker", line1: `Parcel Locker ${int(rng, 11, 98)}, ${pick(rng, city.neighbourhoods)}`, city: city.name, postcode: postcode(), kind: "locker" });
      if (k % 3 === 0) out.push({ ...base, id: marketAddressId(p.id, "work"), label: "Work", line1: `${street()}, ${pick(rng, city.neighbourhoods)}`, city: city.name, postcode: postcode(), kind: "work" });
      if (k % 3 === 1) {
        const other = pick(rng, world.cities.filter((c) => c.name !== city.name));
        out.push({ ...base, id: marketAddressId(p.id, "family"), label: pick(rng, ["Parents' place", "Sister's flat", "Brother's house"]), line1: street(), city: other.name, postcode: postcode(), kind: "home" });
      }
    }
  }
  return out;
}
