import { acmeV1 } from "../acme-v1/index.js";
import type { Scenario, ScenarioRows } from "../scenario.js";
import { noSiteRows } from "../sites/rows.js";
import { SITE_GENERATORS, SiteGenerators, type Sites2Rows } from "../sites2/index.js";
import { CUJ2_CORPUS_SIZE } from "./corpus-size.js";
import { generatePersonas, personaAddresses, type Persona } from "./personas.js";
import { CUJ2_SITES } from "./sites.js";
import { CUJ2_WORLD, type World } from "./world.js";

/** What cuj-v2 generates: the rows every scenario has (empty for the apps it does not use), its world, its people, and each registered site's rows under the site's id. */
export type CujV2Rows = ScenarioRows & { world: World; personas: Persona[] } & Sites2Rows;

/** The scenario, with what it generates said in full: `cujV2.generate(seed).stays` is the stays site's rows, not maybe them. */
export type CujV2Scenario = Omit<Scenario, "generate"> & { generate(seed: number): CujV2Rows };

const sites = new SiteGenerators(SITE_GENERATORS, CUJ2_SITES);

/**
 * cuj-v2: critical user journeys on six sites a person would take for a
 * business's own, in one world (docs/scenarios/cuj-v2-design.md; how it is
 * built: docs/scenarios/cuj-v2-build.md). The same six cities, the same
 * calendar and the same 48 people are on every site, and each person already
 * has an account on four of them.
 *
 * Its rows are the world, the personas, and each site's own rows under the
 * site's id, from the generators registered in ../sites2/index.ts: a site
 * that has none yet has no rows, and the scenario generates all the same.
 * The acme apps and the older sites are empty, as in every scenario that
 * does not use them.
 *
 * Its mailboxes are private, as cuj-v1's are, with one exception it
 * declares: the inbox shows mail to the personas' own addresses (`inboxOwners`),
 * because the inbox is theirs. Mail to anyone else its rows hold stays in
 * that person's own mailbox.
 */
export const cujV2: CujV2Scenario = {
  key: "cuj-v2",
  description: "Critical user journeys on six sites in one world (a store, an airline, hotels, restaurants, tickets, a health provider), with 48 people who have accounts, cards and households",
  title: "Critical user journeys, by vertical",
  about:
    "Six sites a person would take for a business's own, in commerce, travel, dining, entertainment and health, sharing six cities, one calendar and 48 people with accounts, saved cards and households. Its tasks are errands in thirteen focus areas, from looking a policy up to planning a trip over several sites, at four levels and often over several prompts. Money moves in two steps, a quote and then a commit with a payment method; some requests must be refused, and some flows fail midway and have to be recovered. Each step is checked by its reply or by the sites' rows and change ledger, whichever door the agent used.",
  // The corpus grows as the sites' template modules land, so its size is the corpus tool's to keep (./corpus-size.ts),
  // written with the files it counts.
  docs: {
    page: "docs/scenarios/cuj-v2-design.md",
    corpus: { tasks: CUJ2_CORPUS_SIZE, seed: 4242, public: "compose/specs/cuj2-tasks.json", keyed: "compose/specs/cuj2-corpus.json", derivations: "compose/specs/cuj2-tasks.md" },
    caption: "Real errands on six lifelike sites",
    summary:
      "Tests whether an agent can run people's errands at an audio store, an airline, hotels, restaurants, a ticket seller and a health group. Everyone has their own accounts and cards, and some plans span several sites.",
    checked: "Checked by the answer and the final state",
  },
  apps: [...CUJ2_SITES, "mail"],
  mailboxes: "private",
  inboxOwners: (rows) => personaAddresses(rows.personas ?? []),
  generate(seed: number): CujV2Rows {
    const world = CUJ2_WORLD;
    const personas = generatePersonas(seed);
    return {
      company: acmeV1.generate(1).company,
      warehouse: { products: [], locations: [], stock: [], customers: [], orders: [], orderLines: [], transfers: [] },
      helpdesk: { agents: [], tickets: [], comments: [], slaPolicies: [] },
      vault: { documents: [] },
      ...noSiteRows(),
      world,
      personas,
      ...sites.generate(seed, { world, personas }),
    };
  },
};

export { CUJ2_SITES, CUJ2_SITE_VERTICAL, CUJ2_VERTICALS, isCuj2Site, type Cuj2Site, type Cuj2Vertical } from "./sites.js";
export { CUJ2_CITIES, CUJ2_CURRENCY, CUJ2_NOW, CUJ2_TODAY, CUJ2_WORLD, cityOf, usd, type City, type CityCode, type CityName, type World } from "./world.js";
export { PERSONA_MAIL_DOMAIN, generatePersonas, personaAddresses, personaById, personasOn, type HouseholdMember, type Persona } from "./personas.js";
export { TEST_CARD_NUMBERS, cardLabel, luhnCheckDigit, luhnValid, type CardBrand, type PersonaCard } from "./cards.js";
export { PERSONA_COUNT, personaPlan, type CardBehaviour, type FailingBehaviour, type HouseholdRelation, type PersonaSlot } from "./persona-plan.js";
export { FAULT_KINDS, type DeclaredFault, type FaultKind } from "./faults.js";
