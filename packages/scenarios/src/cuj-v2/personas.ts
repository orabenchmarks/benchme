import { int, pick, shuffle, substream, type Rng } from "../prng.js";
import { personaCards, type PersonaCard } from "./cards.js";
import { HOUSEHOLD_FIRST_NAMES, HOUSEHOLD_LAST_NAMES, PASSWORD_WORDS, PERSONA_FIRST_NAMES, PERSONA_LAST_NAMES, STREET_KINDS, STREET_NAMES } from "./persona-names.js";
import { PERSONA_COUNT, personaPlan, type HouseholdRelation, type PersonaSlot } from "./persona-plan.js";
import { CUJ2_SITES, type Cuj2Site } from "./sites.js";
import { CUJ2_CITIES } from "./world.js";

export type { CardBrand, PersonaCard } from "./cards.js";
export type { CardBehaviour, HouseholdRelation } from "./persona-plan.js";

/** Where every persona's mail goes: the workspace inbox shows mail to these addresses, since the inbox is theirs. */
export const PERSONA_MAIL_DOMAIN = "inbox.example";

export interface HouseholdMember {
  name: string;
  relation: HouseholdRelation;
  birthDate: string;
}

/**
 * A person who talks to an agent: who they are, where they live, what they
 * pay with, who they live with, and the sites they already have an account
 * on. The same people are on every site of a workspace.
 */
export interface Persona {
  /** "p-001" */
  id: string;
  name: string;
  /** "<first>.<last>@inbox.example", theirs alone. */
  email: string;
  /** Typeable, 12 characters or more, the same on every site they have an account on. */
  password: string;
  phone: string;
  /** An adult's, "YYYY-MM-DD". */
  birthDate: string;
  /** One of the six cities, by name. */
  homeCity: string;
  address: { line1: string; city: string; postcode: string };
  /** Two or three; `card-1` is the one a site lists first. */
  cards: PersonaCard[];
  household: HouseholdMember[];
  /** The sites where they already have a verified account, in the sites' order: four of the six. */
  accounts: Cuj2Site[];
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");
const dateIn = (rng: Rng, firstYear: number, lastYear: number) => `${int(rng, firstYear, lastYear)}-${pad(int(rng, 1, 12))}-${pad(int(rng, 1, 28))}`;

/** When a persona was born: an adult on the world's today, old enough for the children and young enough for the parent the household gives them. */
function birthDateOf(rng: Rng, household: readonly HouseholdRelation[]): string {
  const first = household.includes("parent") ? 1975 : household.includes("child") ? 1972 : 1957;
  const last = household.includes("child") ? 1992 : 2001;
  return dateIn(rng, first, last);
}

/**
 * The people a persona lives with. A partner is about their age; a child is
 * under 16 on the world's today (born 2012 or later, when the persona was 20
 * or older); a parent is 22 to 35 years older. A partner or a parent may have
 * a family name of their own; a child has the persona's.
 */
function householdOf(rng: Rng, relations: readonly HouseholdRelation[], lastName: string, birthYear: number): HouseholdMember[] {
  const firsts = shuffle(rng, HOUSEHOLD_FIRST_NAMES);
  return relations.map((relation, i) => {
    const first = firsts[i] as string;
    if (relation === "child") return { name: `${first} ${lastName}`, relation, birthDate: dateIn(rng, 2012, 2025) };
    const ownName = rng() < 0.3 ? pick(rng, HOUSEHOLD_LAST_NAMES) : lastName;
    const years: [number, number] = relation === "partner" ? [birthYear - 6, birthYear + 6] : [birthYear - 35, birthYear - 22];
    return { name: `${first} ${ownName}`, relation, birthDate: dateIn(rng, years[0], years[1]) };
  });
}

/**
 * 48 people's names: a family name each, theirs alone, and each first name twice. Which goes with which is the
 * seed's.
 */
function names(rng: Rng): { first: string; last: string }[] {
  const firsts = shuffle(rng, PERSONA_FIRST_NAMES);
  return shuffle(rng, PERSONA_LAST_NAMES).map((last, i) => ({ first: firsts[i % firsts.length] as string, last }));
}

/**
 * The personas of a cuj-v2 workspace: the same 48 people for the same seed,
 * forever. The spread is the plan's (./persona-plan.ts) and the same at every
 * seed; the seed decides who is who, which site is which in the plan, and
 * every name, date and number.
 *
 * Each aspect of each persona draws from a stream of its own
 * (`substream(seed, "cuj-v2:persona:<id>:<aspect>")`), so a field added later
 * moves no value an answer key was derived from.
 */
export function generatePersonas(seed: number): Persona[] {
  const spread = substream(seed, "cuj-v2:personas");
  const sites = shuffle(spread, CUJ2_SITES);
  const slots = shuffle(spread, personaPlan());
  const who = names(spread);
  // Eight at home in each city.
  const cities = shuffle(spread, Array.from({ length: PERSONA_COUNT }, (_, i) => CUJ2_CITIES[i % CUJ2_CITIES.length]!.name));
  const phones = shuffle(spread, Array.from({ length: 100 }, (_, i) => `555-01${pad(i)}`));

  return slots.map((slot: PersonaSlot, i): Persona => {
    const id = `p-${pad(i + 1, 3)}`;
    const stream = (aspect: string) => substream(seed, `cuj-v2:persona:${id}:${aspect}`);
    const { first, last } = who[i] as { first: string; last: string };
    const profile = stream("profile");
    const birthDate = birthDateOf(profile, slot.household);
    const homeCity = cities[i] as string;
    const without = new Set(slot.without.map((at) => sites[at]));
    return {
      id,
      name: `${first} ${last}`,
      email: `${first}.${last}@${PERSONA_MAIL_DOMAIN}`.toLowerCase(),
      password: `${pick(profile, PASSWORD_WORDS)}-${int(profile, 1000, 9999)}-${pick(profile, PASSWORD_WORDS)}`,
      phone: phones[i] as string,
      birthDate,
      homeCity,
      address: { line1: `${int(profile, 1, 180)} ${pick(profile, STREET_NAMES)} ${pick(profile, STREET_KINDS)}`, city: homeCity, postcode: String(int(profile, 10000, 99999)) },
      cards: personaCards(stream("cards"), slot.firstCard),
      household: householdOf(stream("household"), slot.household, last, Number(birthDate.slice(0, 4))),
      accounts: CUJ2_SITES.filter((site) => !without.has(site)),
    };
  });
}

/** The persona with `id` ("p-014"), or undefined. */
export const personaById = (personas: readonly Persona[], id: string): Persona | undefined => personas.find((p) => p.id === id);

/** The personas with an account on `site`, in id order: who a site seeds as its users. */
export const personasOn = (personas: readonly Persona[], site: Cuj2Site): Persona[] => personas.filter((p) => p.accounts.includes(site));

/** Every persona's address, lower-cased: the mailboxes a cuj-v2 workspace's inbox shows. */
export const personaAddresses = (personas: readonly Persona[]): string[] => personas.map((p) => p.email.toLowerCase());
