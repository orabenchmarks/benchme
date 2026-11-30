export type CardBehaviour = "ok" | "declines" | "insufficient" | "expired";
export type FailingBehaviour = Exclude<CardBehaviour, "ok">;
export type HouseholdRelation = "partner" | "child" | "parent";

/** One persona's place in the spread, before a seed gives it a name and a face. */
export interface PersonaSlot {
  /** The two sites the persona has no account on, as indices into the seed's order of the sites. */
  readonly without: readonly [number, number];
  /** How the card a site lists first behaves when it is not a good one; null when every card is good. */
  readonly firstCard: FailingBehaviour | null;
  /** Who lives with them, in the order the household lists them; empty for a persona on their own. */
  readonly household: readonly HouseholdRelation[];
}

/**
 * Which failure the first card of a pair's persona has. The fifteen pairs of sites, in three fives, so that no site
 * is in more than two pairs of one five: whichever site is asked about, at least three of a failure's five personas
 * have an account there.
 */
const FAILING_PAIRS: Readonly<Record<FailingBehaviour, readonly (readonly [number, number])[]>> = {
  declines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]],
  insufficient: [[0, 2], [0, 3], [1, 4], [1, 5], [2, 5]],
  expired: [[0, 4], [0, 5], [1, 3], [2, 4], [3, 5]],
};
/** The three pairs that together cover every site once more. */
const COVER: readonly (readonly [number, number])[] = [[0, 1], [2, 3], [4, 5]];

const HOUSEHOLDS: readonly (readonly HouseholdRelation[])[] = [
  ["partner"],
  ["partner", "child"],
  ["child"],
  ["partner", "child", "child"],
  ["parent"],
  ["partner", "child", "parent"],
];
const ALONE: readonly HouseholdRelation[] = [];
const household = (k: number): readonly HouseholdRelation[] => HOUSEHOLDS[k % HOUSEHOLDS.length] as readonly HouseholdRelation[];

/**
 * The spread of the personas over the six sites, fixed: a seed changes who is
 * who and which site is which, never the counts. A table and not a draw, so
 * what every journey needs is there at every seed, and a test of one seed
 * holds for all of them:
 *
 * - **Accounts.** A persona has an account on four of the six sites, so each
 *   is left without two. Each of the fifteen pairs of sites is left out by
 *   three personas, and three more personas leave out a pair each that
 *   together cover every site once: 48 personas, and every site has exactly
 *   32 with an account and 16 without.
 * - **A first card that fails.** One persona of each pair, and one more: 16,
 *   a third. Every failure is in front of every site (`FAILING_PAIRS`).
 * - **A household.** 24 personas, half, in six shapes.
 */
export function personaPlan(): PersonaSlot[] {
  const slots: PersonaSlot[] = [];
  const pairs = (Object.entries(FAILING_PAIRS) as [FailingBehaviour, readonly (readonly [number, number])[]][]).flatMap(([firstCard, list]) => list.map((without) => ({ without, firstCard })));
  for (const [k, { without, firstCard }] of pairs.entries()) {
    slots.push({ without, firstCard, household: k % 2 === 0 ? household(k / 2) : ALONE });
    slots.push({ without, firstCard: null, household: household(k) });
    slots.push({ without, firstCard: null, household: ALONE });
  }
  for (const [k, without] of COVER.entries()) slots.push({ without, firstCard: k === 0 ? "declines" : null, household: k === 1 ? household(1) : ALONE });
  return slots;
}

/** How many personas there are: the plan's length for the six sites. */
export const PERSONA_COUNT = 48;
